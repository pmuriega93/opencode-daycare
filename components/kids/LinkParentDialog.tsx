"use client";

import { useActionState, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { FormField } from "@/components/ui/FormField";
import { Modal } from "@/components/ui/Modal";
import { IconClose } from "@/components/ui/Icons";
import { inviteParent, type InviteParentState } from "@/lib/invitations-actions";
import { PARENT_ROLES, validateLinkParent } from "@/lib/parents";
import type {
  LinkParentFieldErrors,
  LinkParentFormValues,
  Parent,
  ParentRole,
} from "@/lib/types/kids";

type LinkParentDialogProps = {
  open: boolean;
  childId: string;
  kidName: string;
  parents: Parent[];
  onClose: () => void;
};

const initialState: InviteParentState = { status: "idle" };

export function LinkParentDialog({
  open,
  childId,
  kidName,
  parents,
  onClose,
}: LinkParentDialogProps) {
  // Montar/desmontar el flujo en cada apertura resetea values, errores y el paso.
  if (!open) return null;

  return (
    <LinkParentFlow
      childId={childId}
      kidName={kidName}
      parents={parents}
      onClose={onClose}
    />
  );
}

type LinkParentFlowProps = {
  childId: string;
  kidName: string;
  parents: Parent[];
  onClose: () => void;
};

function LinkParentFlow({
  childId,
  kidName,
  parents,
  onClose,
}: LinkParentFlowProps) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(
    inviteParent,
    initialState,
  );
  const [values, setValues] = useState<LinkParentFormValues>({
    name: "",
    email: "",
    role: "Mamá",
  });
  const [errors, setErrors] = useState<LinkParentFieldErrors>({});
  const [edited, setEdited] = useState<Set<keyof LinkParentFormValues>>(
    new Set(),
  );

  const success = state.status === "success";
  const serverErrors = state.status === "error" ? state.errors : {};
  const formError = state.status === "error" ? state.formError : undefined;

  const handleClose = () => {
    if (pending) return;
    onClose();
    if (success) router.refresh();
  };

  const fieldError = (field: keyof LinkParentFormValues) =>
    errors[field] ?? (edited.has(field) ? undefined : serverErrors[field]);

  const markEdited = (field: keyof LinkParentFormValues) => {
    setEdited((prev) => new Set(prev).add(field));
    setErrors((prev) => {
      if (prev[field] === undefined) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const setField = (field: keyof LinkParentFormValues, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    markEdited(field);
  };

  const setRole = (role: ParentRole) => {
    setValues((prev) => ({ ...prev, role }));
    markEdited("role");
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    // Los perfiles activos no exponen email; el duplicado de una invitación
    // pendiente lo resuelve el server con un mensaje específico.
    const nextErrors = validateLinkParent(
      values,
      parents.filter((parent) => parent.status === "active"),
    );
    if (nextErrors.name || nextErrors.email || nextErrors.role) {
      event.preventDefault();
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    setEdited(new Set());
  };

  return (
    <Modal
      open
      onClose={handleClose}
      title="Vincular padre"
      size="sm"
      dismissible={!pending}
    >
      <div className="flex items-center justify-between gap-3 border-b border-line px-[26px] py-5">
        <div>
          <div className="font-fredoka text-[18px] font-semibold text-text">
            Vincular padre
          </div>
          <div className="text-[13px] text-muted-2">a {kidName}</div>
        </div>
        <button
          type="button"
          onClick={handleClose}
          disabled={pending}
          aria-label="Cerrar"
          className="flex h-[34px] w-[34px] flex-none items-center justify-center rounded-[10px] bg-[#F0E6D8] text-[#94887B] disabled:pointer-events-none disabled:opacity-50"
        >
          <IconClose size={18} strokeWidth={2.2} />
        </button>
      </div>

      {success ? (
        <div className="px-[26px] py-[22px]">
          <div className="mb-5 flex gap-[11px] rounded-[14px] bg-[#CFEBD8] px-4 py-[13px]">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#3E9B6C"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="mt-px flex-none"
            >
              <path d="M20 6 9 17l-5-5" />
            </svg>
            <span className="text-[13.5px] font-bold leading-[1.45] text-[#2F7A54]">
              Invitación enviada
            </span>
          </div>

          <p className="mb-5 text-[14.5px] leading-[1.5] text-text-3">
            Le enviamos el código a{" "}
            <span className="font-extrabold text-text">{state.email}</span>. Si
            no le llega, compartíselo:
          </p>

          <div className="mb-5 rounded-[16px] border-[1.5px] border-dashed border-[#E6D08A] bg-[#FBF1D6] p-[18px] text-center">
            <div className="mb-2 text-[12px] font-extrabold tracking-[0.7px] text-[#A88526]">
              CÓDIGO DE INVITACIÓN
            </div>
            <div className="font-fredoka text-[34px] font-semibold tracking-[7px] text-[#8A7234]">
              {state.code}
            </div>
            <div className="mt-1.5 text-[13px] text-[#A88526]">
              Vence en 7 días
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="flex w-full items-center justify-center gap-[9px] rounded-[14px] bg-gradient-to-b from-button-from to-button-to p-[14px] text-[15.5px] font-extrabold text-white shadow-[0_10px_22px_-8px_rgba(238,129,100,.7)]"
          >
            Listo
          </button>
        </div>
      ) : (
        <form noValidate action={formAction} onSubmit={handleSubmit}>
          <div className="px-[26px] py-[22px]">
            <div className="mb-5 flex gap-[11px] rounded-[14px] bg-[#E3ECFB] px-4 py-[13px]">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#4E72C8"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="mt-px flex-none"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M12 16v-4M12 8h.01" />
              </svg>
              <span className="text-[13.5px] leading-[1.45] text-[#3F5694]">
                Le enviaremos un correo con un código para que active su cuenta.
                Solo verá el feed de {kidName}.
              </span>
            </div>

            <input type="hidden" name="childId" value={childId} />
            <input type="hidden" name="role" value={values.role} />

            <FormField
              label="NOMBRE DEL PADRE/MADRE"
              name="name"
              placeholder="Ej. Diego Fernández"
              value={values.name}
              onChange={(value) => setField("name", value)}
              error={fieldError("name")}
              autoFocus
              className="mb-[18px]"
            />
            <FormField
              label="EMAIL"
              name="email"
              type="email"
              placeholder="correo@ejemplo.com"
              value={values.email}
              onChange={(value) => setField("email", value)}
              error={fieldError("email")}
              className="mb-[18px]"
            />

            <div className="mb-5">
              <div className="mb-[10px] text-[12px] font-extrabold tracking-[0.7px] text-muted">
                PARENTESCO
              </div>
              <div className="flex gap-[9px]">
                {PARENT_ROLES.map((role) => {
                  const selected = values.role === role;
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => setRole(role)}
                      aria-pressed={selected}
                      disabled={pending}
                      className={`flex-1 rounded-full border-[1.5px] px-2 py-[11px] text-[14px] font-extrabold disabled:pointer-events-none disabled:opacity-60 ${
                        selected
                          ? "border-[#9FB8EC] bg-[#CCD8F4] text-[#4E72C8]"
                          : "border-line bg-surface text-text-3"
                      }`}
                    >
                      {role}
                    </button>
                  );
                })}
              </div>
              {fieldError("role") && (
                <span className="mt-1.5 block text-[12.5px] font-bold text-accent">
                  {fieldError("role")}
                </span>
              )}
            </div>

            {formError && (
              <div
                role="alert"
                className="mb-4 rounded-[12px] bg-[#FBDAD6] px-4 py-3 text-[13.5px] font-bold text-[#B25249]"
              >
                {formError}
              </div>
            )}

            <button
              type="submit"
              disabled={pending}
              className="flex w-full items-center justify-center gap-[9px] rounded-[14px] bg-gradient-to-b from-button-from to-button-to p-[14px] text-[15.5px] font-extrabold text-white shadow-[0_10px_22px_-8px_rgba(238,129,100,.7)] disabled:pointer-events-none disabled:opacity-60"
            >
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#fff"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m22 2-7 20-4-9-9-4z" />
                <path d="M22 2 11 13" />
              </svg>
              {pending ? "Enviando…" : "Enviar invitación"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
