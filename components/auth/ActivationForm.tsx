"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  activateAccount,
  type ActivationState,
} from "@/lib/activation-actions";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { IconBox } from "@/components/ui/IconBox";
import { IconSun } from "@/components/ui/Icons";

type ActivationFormProps = {
  initialCode: string;
};

const initialState: ActivationState = { status: "idle" };

const CONSENT_TEXT =
  "Autorizo a la guardería a tomar y compartir fotos de mi hijo dentro de la app.";

export function ActivationForm({ initialCode }: ActivationFormProps) {
  const [state, formAction, pending] = useActionState(
    activateAccount,
    initialState,
  );

  if (state.status === "success") {
    return (
      <div className="w-full max-w-[440px]">
        <IconBox
          bg="linear-gradient(155deg,#9FD8B4,#5FB97E)"
          color="#fff"
          size={58}
          radius={18}
          className="mb-[22px] shadow-[0_12px_26px_-10px_rgba(95,185,126,.65)]"
        >
          <svg
            width="30"
            height="30"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </IconBox>

        <h1 className="mb-2 font-fredoka text-[32px] leading-[1.15] font-semibold text-text">
          Tu cuenta está lista
        </h1>
        <p className="mb-[26px] text-[15.5px] leading-[1.55] text-muted">
          Vinculamos tu cuenta con{" "}
          <span className="font-extrabold text-text">{state.kidName}</span> ·
          Sala {state.roomName}. Ya podés iniciar sesión con{" "}
          <span className="font-extrabold text-text">{state.email}</span>.
        </p>

        <Button
          href="/login"
          className="w-full p-[15px]! rounded-[15px]! text-[16px]! shadow-[0_10px_22px_-8px_rgba(238,129,100,.7)]!"
        >
          Iniciar sesión
        </Button>
      </div>
    );
  }

  const errors = state.status === "error" ? state.errors : {};
  const formError = state.status === "error" ? state.formError : undefined;

  return (
    <form action={formAction} className="w-full max-w-[440px]">
      <IconBox
        bg="linear-gradient(155deg,#F8C3A8,#F2937A)"
        color="#fff"
        size={58}
        radius={18}
        className="mb-[22px] shadow-[0_12px_26px_-10px_rgba(238,129,100,.65)]"
      >
        <IconSun size={30} strokeWidth={2.2} />
      </IconBox>

      <h1 className="mb-2 font-fredoka text-[32px] leading-[1.15] font-semibold text-text">
        Bienvenida a OpenDayCare
      </h1>
      <p className="mb-[26px] text-[15.5px] leading-[1.55] text-muted">
        Te invitaron a seguir el día de tu hijo. Creá tu contraseña para activar
        la cuenta.
      </p>

      <FormField
        label="CÓDIGO DE INVITACIÓN"
        name="code"
        defaultValue={initialCode}
        placeholder="7K4P9"
        autoComplete="one-time-code"
        error={errors.code}
        inputClassName="mb-[18px] font-fredoka text-[18px]! font-bold tracking-[3px]"
      />
      <FormField
        label="EMAIL"
        name="email"
        type="email"
        autoComplete="email"
        placeholder="correo@ejemplo.com"
        error={errors.email}
        inputClassName="mb-[18px]"
      />
      <FormField
        label="CREAR CONTRASEÑA"
        name="password"
        type="password"
        autoComplete="new-password"
        placeholder="Mínimo 8 caracteres"
        error={errors.password}
        inputClassName="mb-[18px]"
      />

      <label className="relative mb-6 flex cursor-pointer items-start gap-3 rounded-[14px] bg-[#FBF1D6] px-4 py-[14px]">
        <input type="checkbox" defaultChecked className="peer sr-only" />
        <span className="mt-px h-6 w-6 flex-none rounded-[8px] bg-[#5FB97E]" />
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#fff"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="absolute left-[20.5px] top-[19.5px] opacity-0 peer-checked:opacity-100"
        >
          <polyline points="20 6 9 17 4 12" />
        </svg>
        <span className="text-[14px] leading-[1.45] text-[#8A7234]">
          {CONSENT_TEXT}
        </span>
      </label>

      {formError && (
        <div
          role="alert"
          className="mb-4 rounded-[12px] bg-[#FBDAD6] px-4 py-3 text-[13.5px] font-bold text-[#B25249]"
        >
          {formError}
        </div>
      )}

      <Button
        type="submit"
        disabled={pending}
        className="w-full p-[15px]! rounded-[15px]! text-[16px]! shadow-[0_10px_22px_-8px_rgba(238,129,100,.7)]!"
      >
        {pending ? "Activando…" : "Activar mi cuenta"}
      </Button>

      <p className="mt-[22px] text-center text-[14.5px] text-muted">
        ¿Ya tenés cuenta?{" "}
        <Link href="/login" className="font-extrabold text-accent-2">
          Iniciar sesión
        </Link>
      </p>
    </form>
  );
}
