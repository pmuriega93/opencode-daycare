import { Resend } from "resend";
import {
  activationUrl,
  buildParentInvitationEmail,
  type ParentInvitationEmailInput,
} from "@/lib/email/parent-invitation";

const DEFAULT_FROM = "OpenDayCare <onboarding@resend.dev>";

export type SendEmailResult =
  | { ok: true }
  | { ok: false; error: string };

/**
 * Envía la invitación de un padre con Resend. Sin `RESEND_API_KEY` en
 * desarrollo imprime el correo en el log y simula el envío; en producción
 * falla para que la acción revierta la invitación.
 */
export async function sendParentInvitationEmail(
  input: ParentInvitationEmailInput,
): Promise<SendEmailResult> {
  const email = buildParentInvitationEmail(input);
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    if (process.env.NODE_ENV !== "production") {
      console.info("[email] RESEND_API_KEY no configurada; invitación simulada", {
        to: input.to,
        subject: email.subject,
        code: input.code,
        link: activationUrl(input.code),
      });
      return { ok: true };
    }

    return { ok: false, error: "RESEND_API_KEY no está configurada." };
  }

  try {
    const resend = new Resend(apiKey);
    const { data, error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL ?? DEFAULT_FROM,
      to: input.to,
      subject: email.subject,
      html: email.html,
      text: email.text,
    });

    if (error || !data) {
      return {
        ok: false,
        error: error?.message ?? "Resend no devolvió datos del envío.",
      };
    }

    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Error de red enviando el correo.",
    };
  }
}
