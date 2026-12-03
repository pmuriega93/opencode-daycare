"use server";

import { revalidatePath } from "next/cache";
import { getCurrentProfile } from "@/lib/auth-server";
import { getComposerData } from "@/lib/posts-server";
import {
  joinFirstNames,
  MAX_POST_PHOTOS,
  POST_PHOTOS_BUCKET,
  POST_TYPES,
} from "@/lib/posts";
import { createClient } from "@/utils/supabase/server";
import type {
  NewPostFieldErrors,
  PostType,
} from "@/lib/types/feed";

export type CreatePostInput = {
  postId: string; // uuid generado en el browser
  roomId: string;
  type: PostType;
  body: string;
  childIds: string[];
  photos: { path: string; width: number | null; height: number | null }[];
};

export type CreatePostResult =
  | { status: "success" }
  | { status: "error"; errors: NewPostFieldErrors; formError?: string };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const GENERIC_ERROR = "No pudimos publicar. Intentá de nuevo.";

/**
 * Publica un post ya subido a Storage. Repite todas las validaciones del
 * cliente (sala, niños, consentimiento y prefijo de las fotos) y llama a la
 * RPC atómica. Si algo falla después del upload, borra los objetos propios.
 */
export async function createPost(
  input: CreatePostInput,
): Promise<CreatePostResult> {
  const supabase = await createClient();

  const photos = Array.isArray(input.photos) ? input.photos : [];
  const paths = photos
    .map((photo) => photo?.path)
    .filter((path): path is string => typeof path === "string" && path.length > 0);

  const profile = await getCurrentProfile();

  if (profile.role !== "staff" && profile.role !== "admin") {
    return {
      status: "error",
      errors: {},
      formError: "No tenés permisos para publicar.",
    };
  }

  if (!profile.daycareId) {
    return {
      status: "error",
      errors: {},
      formError: "No pudimos identificar tu guardería. Recargá la página.",
    };
  }

  if (!input.postId || !UUID_PATTERN.test(input.postId)) {
    return { status: "error", errors: {}, formError: GENERIC_ERROR };
  }

  const prefix = `${profile.daycareId}/${input.postId}/`;

  // Solo se borran objetos que pertenecen a este post: nunca un path ajeno
  // que un cliente malicioso pudiera colar en el payload.
  const ownPaths = paths.filter((path) => path.startsWith(prefix));

  const fail = async (
    errors: NewPostFieldErrors,
    formError?: string,
  ): Promise<CreatePostResult> => {
    if (ownPaths.length > 0) {
      const { error } = await supabase.storage
        .from(POST_PHOTOS_BUCKET)
        .remove(ownPaths);

      if (error) {
        console.error("No pudimos limpiar las fotos huérfanas", error);
      }
    }

    return { status: "error", errors, formError };
  };

  const childIds = Array.isArray(input.childIds) ? input.childIds : [];

  if (!input.roomId) {
    return fail({ room: "Elegí una sala" });
  }

  if (!input.body?.trim()) {
    return fail({ text: "Escribí una descripción" });
  }

  if (!POST_TYPES.some((meta) => meta.value === input.type)) {
    return fail({}, GENERIC_ERROR);
  }

  if (photos.length > MAX_POST_PHOTOS) {
    return fail({ photos: "Podés adjuntar hasta 4 fotos" });
  }

  if (
    photos.some(
      (photo) =>
        typeof photo?.path !== "string" || !photo.path.startsWith(prefix),
    )
  ) {
    return fail({}, GENERIC_ERROR);
  }

  if (new Set(paths).size !== paths.length) {
    return fail({}, GENERIC_ERROR);
  }

  if (new Set(childIds).size !== childIds.length) {
    return fail({}, GENERIC_ERROR);
  }

  const composer = await getComposerData();

  if (!composer.rooms.some((room) => room.id === input.roomId)) {
    return fail({ room: "Elegí una sala" });
  }

  const roomKids = composer.kids.filter((kid) => kid.roomId === input.roomId);

  if (childIds.some((id) => !roomKids.some((kid) => kid.id === id))) {
    return fail({}, GENERIC_ERROR);
  }

  if (photos.length > 0) {
    const blocked = roomKids.filter(
      (kid) => childIds.includes(kid.id) && !kid.photoConsent,
    );

    if (blocked.length > 0) {
      const names = joinFirstNames(blocked);
      const verb = blocked.length > 1 ? "no tienen" : "no tiene";

      return fail({
        photos: `${names} ${verb} consentimiento de fotos. Quitá las fotos o cambiá los destinatarios.`,
      });
    }
  }

  const { error } = await supabase.rpc("create_post", {
    p_id: input.postId,
    p_room_id: input.roomId,
    p_type: input.type,
    p_body: input.body.trim(),
    p_child_ids: childIds,
    p_photos: photos.map((photo) => ({
      path: photo.path,
      width: photo.width ?? null,
      height: photo.height ?? null,
    })),
  });

  if (error) {
    return fail({}, GENERIC_ERROR);
  }

  revalidatePath("/");

  return { status: "success" };
}
