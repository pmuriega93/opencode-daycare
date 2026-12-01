"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { signIn } from "@/lib/auth-actions";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { IconBox } from "@/components/ui/IconBox";
import { IconSun } from "@/components/ui/Icons";
import type { LoginState } from "@/lib/types/auth";

type LoginFormProps = {
  defaultEmail: string;
  nextPath: string | null;
};

const initialState: LoginState = { error: null };

export function LoginForm({ defaultEmail, nextPath }: LoginFormProps) {
  const [state, formAction, pending] = useActionState(signIn, initialState);
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState("");
  const [attempt, setAttempt] = useState(0);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.error) {
      errorRef.current?.focus();
    }
  }, [state.error, attempt]);

  return (
    <form
      action={formAction}
      aria-busy={pending}
      onSubmit={() => setAttempt((value) => value + 1)}
      className="w-full max-w-[392px]"
    >
      <div className="mb-8 flex items-center justify-center gap-[11px] lg:hidden">
        <IconBox bg="linear-gradient(135deg,#F8C3A8,#F2937A)" color="#fff" size={38}>
          <IconSun size={21} aria-hidden="true" />
        </IconBox>
        <span className="font-fredoka text-[18px] font-semibold text-text">
          OpenDayCare
        </span>
      </div>

      <h1 className="mb-[6px] font-fredoka text-[30px] font-semibold text-text">
        Iniciar sesión
      </h1>
      <p className="mb-7 text-[15px] text-text-3">Ingresá para ver el día de hoy.</p>

      <FormField
        label="EMAIL"
        name="email"
        type="email"
        autoComplete="email"
        required
        value={email}
        onChange={setEmail}
        invalid={Boolean(state.error)}
        describedBy={state.error ? "login-error" : undefined}
        inputClassName="mb-[18px]"
      />
      <FormField
        label="CONTRASEÑA"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        placeholder="••••••••"
        value={password}
        onChange={setPassword}
        invalid={Boolean(state.error)}
        describedBy={state.error ? "login-error" : undefined}
        inputClassName="mb-[10px]"
      />
      <input type="hidden" name="next" value={nextPath ?? ""} />

      {state.error ? (
        <div
          key={attempt}
          ref={errorRef}
          id="login-error"
          role="alert"
          tabIndex={-1}
          className="mb-4 rounded-[12px] bg-peach px-4 py-3 text-[13.5px] font-bold text-text"
        >
          {state.error}
        </div>
      ) : null}

      <div className="mb-5 text-right">
        <button
          type="button"
          className="inline-flex min-h-6 items-center text-[13.5px] font-bold text-text-3 underline"
        >
          ¿Olvidaste tu contraseña?
        </button>
      </div>

      <Button
        type="submit"
        disabled={pending}
        className="w-full p-[15px]! rounded-[15px]! text-[16px]! text-[#2E2721]! shadow-[0_10px_22px_-8px_rgba(238,129,100,.7)]!"
      >
        {pending ? "Ingresando…" : "Iniciar sesión"}
      </Button>
      <span role="status" className="sr-only">
        {pending ? "Ingresando…" : ""}
      </span>

      <p className="mt-6 text-center text-[14.5px] text-text-3">
        ¿Te invitó la guardería?{" "}
        <Link
          href="/activate-account"
          className="font-extrabold text-text-3 underline"
        >
          Activá tu cuenta
        </Link>
      </p>
    </form>
  );
}
