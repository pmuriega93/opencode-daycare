"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { FormField } from "@/components/ui/FormField";
import { SelectField } from "@/components/ui/SelectField";
import { IconClose, IconPlus } from "@/components/ui/Icons";
import { useFeed } from "@/components/feed/FeedProvider";
import { createClient } from "@/utils/supabase/client";
import { preparePostPhoto, uploadPostPhoto } from "@/lib/post-images";
import { createPost } from "@/lib/posts-actions";
import {
  MAX_POST_PHOTOS,
  POST_PHOTOS_BUCKET,
  POST_TYPES,
  validateNewPost,
} from "@/lib/posts";
import type {
  ComposerData,
  ComposerKid,
  NewPostFieldErrors,
  NewPostFormValues,
  NewPostRecipient,
} from "@/lib/types/feed";

type CreatePostDialogProps = {
  composer: ComposerData | null;
  daycareId: string | null;
};

function roomKids(composer: ComposerData, roomId: string): ComposerKid[] {
  return composer.kids.filter((kid) => kid.roomId === roomId);
}

function initialValues(composer: ComposerData): NewPostFormValues {
  const room =
    composer.rooms.find((item) => item.name === "Soles") ??
    composer.rooms[0] ??
    null;
  const kids = room ? roomKids(composer, room.id) : [];

  return {
    roomId: room?.id ?? "",
    recipients: kids.length ? [`kid:${kids[0].id}`] : ["room"],
    type: "meal",
    text: "",
    photos: [],
  };
}

export function CreatePostDialog({
  composer,
  daycareId,
}: CreatePostDialogProps) {
  const { isComposerOpen, closeComposer } = useFeed();
  const [isPublishing, setIsPublishing] = useState(false);

  const handleClose = () => {
    setIsPublishing(false);
    closeComposer();
  };

  return (
    <Modal
      open={isComposerOpen}
      onClose={handleClose}
      title="Nueva publicación"
      size="lg"
      dismissible={!isPublishing}
    >
      {composer === null ? (
        <div className="px-4 py-10 text-center text-[15px] font-bold text-muted sm:px-[26px]">
          Cargando…
        </div>
      ) : (
        isComposerOpen && (
          <CreatePostForm
            composer={composer}
            daycareId={daycareId}
            isPublishing={isPublishing}
            setIsPublishing={setIsPublishing}
          />
        )
      )}
    </Modal>
  );
}

type CreatePostFormProps = {
  composer: ComposerData;
  daycareId: string | null;
  isPublishing: boolean;
  setIsPublishing: (value: boolean) => void;
};

function CreatePostForm({
  composer,
  daycareId,
  isPublishing,
  setIsPublishing,
}: CreatePostFormProps) {
  const { closeComposer, notify } = useFeed();
  const router = useRouter();
  const [values, setValues] = useState<NewPostFormValues>(() =>
    initialValues(composer),
  );
  const [errors, setErrors] = useState<NewPostFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const photosRef = useRef(values.photos);

  useEffect(() => {
    photosRef.current = values.photos;
  }, [values.photos]);

  useEffect(() => {
    return () => {
      for (const photo of photosRef.current) {
        URL.revokeObjectURL(photo.previewUrl);
      }
    };
  }, []);

  const selectedRoom =
    composer.rooms.find((room) => room.id === values.roomId) ?? null;
  const kids = selectedRoom ? roomKids(composer, selectedRoom.id) : [];
  const livePhotosError = validateNewPost(values, composer.kids).photos;
  const consentBlocked = Boolean(livePhotosError) && values.photos.length > 0;

  const clearError = (field: keyof NewPostFieldErrors) => {
    setErrors((prev) => {
      if (prev[field] === undefined) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const setText = (text: string) => {
    setValues((prev) => ({ ...prev, text }));
    clearError("text");
    setFormError(null);
  };

  const handleRoomChange = (roomId: string) => {
    const nextKids = roomKids(composer, roomId);
    setValues((prev) => ({
      ...prev,
      roomId,
      recipients: nextKids.length ? [`kid:${nextKids[0].id}`] : ["room"],
    }));
    clearError("room");
    clearError("photos");
    setFormError(null);
  };

  const toggleRecipient = (recipient: NewPostRecipient) => {
    setValues((prev) => {
      const isSelected = prev.recipients.includes(recipient);

      // "Toda la sala" es exclusivo y no se puede deseleccionar si es el único.
      if (recipient === "room") {
        if (isSelected) return prev;
        return { ...prev, recipients: ["room"] };
      }

      if (isSelected) {
        if (prev.recipients.length === 1) return prev;
        return {
          ...prev,
          recipients: prev.recipients.filter((item) => item !== recipient),
        };
      }

      return {
        ...prev,
        recipients: [
          ...prev.recipients.filter((item) => item !== "room"),
          recipient,
        ],
      };
    });
    clearError("photos");
    setFormError(null);
  };

  const removePhoto = (previewUrl: string) => {
    URL.revokeObjectURL(previewUrl);
    setValues((prev) => ({
      ...prev,
      photos: prev.photos.filter((photo) => photo.previewUrl !== previewUrl),
    }));
    clearError("photos");
    setFormError(null);
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (values.photos.length >= MAX_POST_PHOTOS) {
      setErrors((prev) => ({
        ...prev,
        photos: "Podés adjuntar hasta 4 fotos",
      }));
      return;
    }

    setIsPreparing(true);
    setFormError(null);

    try {
      const prepared = await preparePostPhoto(file);
      setValues((prev) => ({
        ...prev,
        photos: [...prev.photos, prepared],
      }));
      clearError("photos");
    } catch (error) {
      setErrors((prev) => ({
        ...prev,
        photos:
          error instanceof Error
            ? error.message
            : "La imagen no es válida o supera los 8 MB.",
      }));
    } finally {
      setIsPreparing(false);
    }
  };

  const handleCancel = () => {
    if (isPublishing) return;
    for (const photo of values.photos) {
      URL.revokeObjectURL(photo.previewUrl);
    }
    closeComposer();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isPublishing || isPreparing) return;

    const nextErrors = validateNewPost(values, composer.kids);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    if (!daycareId) {
      setFormError("No pudimos identificar tu guardería. Recargá la página.");
      return;
    }

    const childIds = values.recipients
      .filter((recipient) => recipient !== "room")
      .map((recipient) => recipient.slice("kid:".length));

    setIsPublishing(true);
    setFormError(null);

    const supabase = createClient();
    const postId = crypto.randomUUID();
    const results = await Promise.allSettled(
      values.photos.map((photo) =>
        uploadPostPhoto(supabase, daycareId, postId, photo),
      ),
    );
    const uploaded = results.flatMap((result) =>
      result.status === "fulfilled" ? [result.value] : [],
    );

    if (results.some((result) => result.status === "rejected")) {
      if (uploaded.length > 0) {
        await supabase.storage
          .from(POST_PHOTOS_BUCKET)
          .remove(uploaded.map((photo) => photo.path));
      }

      setFormError("No pudimos subir las fotos. Intentá de nuevo.");
      setIsPublishing(false);
      return;
    }

    try {
      const result = await createPost({
        postId,
        roomId: values.roomId,
        type: values.type,
        body: values.text,
        childIds,
        photos: uploaded,
      });

      if (result.status === "error") {
        setErrors(result.errors);
        setFormError(result.formError ?? null);
        setIsPublishing(false);
        return;
      }

      setIsPublishing(false);
      closeComposer();
      notify("Publicación creada");
      router.refresh();
    } catch {
      setFormError("No pudimos publicar. Intentá de nuevo.");
      setIsPublishing(false);
    }
  };

  return (
    <form noValidate onSubmit={handleSubmit}>
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-canvas-soft px-4 py-5 sm:px-[26px]">
        <button
          type="button"
          onClick={handleCancel}
          disabled={isPublishing}
          className="text-[15px] font-bold text-muted disabled:opacity-50"
        >
          Cancelar
        </button>
        <span className="whitespace-nowrap font-fredoka text-[18px] font-semibold text-text">
          Nueva publicación
        </span>
        <button
          type="submit"
          disabled={
            isPublishing || isPreparing || consentBlocked
          }
          className="text-[15px] font-extrabold text-accent disabled:opacity-50"
        >
          {isPublishing ? "Publicando…" : "Publicar"}
        </button>
      </div>

      <div className="px-4 py-6 sm:px-[26px]">
        <SelectField
          label="SALA"
          value={values.roomId}
          onChange={handleRoomChange}
          options={composer.rooms.map((room) => ({
            value: room.id,
            label: room.name,
          }))}
          placeholder="Elegí una sala"
          error={errors.room}
          className="mb-[18px]"
        />

        <div className="mb-[10px] text-[12px] font-extrabold tracking-[0.7px] text-muted">
          PARA
        </div>
        <div className="mb-[22px] flex flex-wrap gap-[9px]">
          {kids.map((kid) => {
            const recipient = `kid:${kid.id}` as const;
            const selected = values.recipients.includes(recipient);
            return (
              <button
                key={kid.id}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleRecipient(recipient)}
                className={`flex items-center gap-2 rounded-full border-[1.5px] py-[6px] pl-[6px] pr-[14px] text-[14px] font-bold ${
                  selected
                    ? "border-text bg-text text-white"
                    : "border-line bg-surface text-text-3"
                }`}
              >
                <span
                  className="flex h-[26px] w-[26px] flex-none items-center justify-center rounded-full font-fredoka text-[13px] font-semibold"
                  style={{
                    background: kid.avatarBg,
                    color: kid.avatarText,
                  }}
                >
                  {kid.initial}
                </span>
                {kid.name.split(" ")[0]}
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={values.recipients.includes("room")}
            onClick={() => toggleRecipient("room")}
            className={`rounded-full border-[1.5px] px-4 py-[6px] text-[14px] font-bold ${
              values.recipients.includes("room")
                ? "border-text bg-text text-white"
                : "border-line bg-surface text-text-3"
            }`}
          >
            Toda la sala {selectedRoom?.name ?? ""}
          </button>
        </div>

        <div className="mb-[10px] text-[12px] font-extrabold tracking-[0.7px] text-muted">
          TIPO
        </div>
        <div className="mb-[22px] flex flex-wrap gap-[9px]">
          {POST_TYPES.map((type) => {
            const selected = values.type === type.value;
            return (
              <button
                key={type.value}
                type="button"
                aria-pressed={selected}
                onClick={() =>
                  setValues((prev) => ({ ...prev, type: type.value }))
                }
                style={{
                  background: type.solidBg,
                  color: type.solidText,
                  outline: selected ? `2px solid ${type.dot}` : undefined,
                  outlineOffset: selected ? "2px" : undefined,
                }}
                className="rounded-full px-4 py-2 text-[13.5px] font-extrabold"
              >
                {type.label}
              </button>
            );
          })}
        </div>

        <FormField
          label="DESCRIPCIÓN"
          labelClassName="font-extrabold"
          placeholder="Contá cómo le fue hoy…"
          textarea
          value={values.text}
          onChange={setText}
          error={errors.text}
          autoFocus
          className="mb-[22px]"
          inputClassName="min-h-[120px]! resize-y"
        />

        <div className="mb-[10px] text-[12px] font-extrabold tracking-[0.7px] text-muted">
          FOTOS
        </div>
        <div className="flex flex-wrap gap-3">
          {values.photos.map((photo) => (
            <div
              key={photo.previewUrl}
              className="relative h-24 w-24 overflow-hidden rounded-[14px] border border-line bg-[#F4ECE1]"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.previewUrl}
                alt="Foto de la publicación"
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                aria-label="Quitar foto"
                disabled={isPublishing}
                onClick={() => removePhoto(photo.previewUrl)}
                className="absolute right-1 top-1 flex h-[22px] w-[22px] items-center justify-center rounded-full bg-white/90 text-text shadow-[0_2px_6px_-2px_rgba(63,54,46,.5)] disabled:opacity-50"
              >
                <IconClose size={13} strokeWidth={2.4} />
              </button>
            </div>
          ))}
          {isPreparing ? (
            <div className="flex h-24 w-24 flex-col items-center justify-center gap-[6px] rounded-[14px] border-[1.5px] border-dashed border-[#DBCDBA] bg-[#F4ECE1] text-[#B0A290]">
              <span className="text-[12px]">Preparando…</span>
            </div>
          ) : values.photos.length < MAX_POST_PHOTOS ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isPublishing}
              className="flex h-24 w-24 flex-col items-center justify-center gap-[6px] rounded-[14px] border-[1.5px] border-dashed border-[#DBCDBA] bg-[#F4ECE1] text-[#B0A290] disabled:opacity-50"
            >
              <IconPlus size={22} className="text-accent-2" />
              <span className="text-[12px]">Agregar</span>
            </button>
          ) : null}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>

        {(errors.photos ?? livePhotosError) && (
          <p className="mt-2 text-[12.5px] font-bold text-accent" role="alert">
            {errors.photos ?? livePhotosError}
          </p>
        )}

        {formError && (
          <p className="mt-4 text-[13px] font-bold text-accent" role="alert">
            {formError}
          </p>
        )}
      </div>
    </form>
  );
}
