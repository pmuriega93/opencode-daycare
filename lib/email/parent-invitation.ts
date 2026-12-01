export type ParentInvitationEmailInput = {
  to: string;
  parentName: string;
  kidName: string;
  roomName: string;
  daycareName: string;
  staffName: string;
  code: string;
  expiresAt: Date;
};

export type ParentInvitationEmail = {
  subject: string;
  html: string;
  text: string;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(
    /\/+$/,
    "",
  );
}

function formatExpiration(date: Date): string {
  return new Intl.DateTimeFormat("es-AR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function activationUrl(code: string): string {
  return `${appUrl()}/activate-account?code=${encodeURIComponent(code)}`;
}

/**
 * Correo de invitación: asunto, HTML con estilos inline (sin imágenes
 * externas) y versión de texto plano. Puro: no toca red ni env salvo el
 * `NEXT_PUBLIC_APP_URL` del link.
 */
export function buildParentInvitationEmail(
  input: ParentInvitationEmailInput,
): ParentInvitationEmail {
  const parentName = input.parentName.trim();
  const kidName = input.kidName.trim();
  const roomName = input.roomName.trim();
  const daycareName = input.daycareName.trim();
  const staffName = input.staffName.trim();
  const code = input.code.trim();
  const expires = formatExpiration(input.expiresAt);
  const link = activationUrl(code);

  const subject = `Invitación para seguir el día de ${kidName}`;

  const text = [
    `Hola ${parentName},`,
    "",
    `${staffName} de ${daycareName} te invitó a seguir el día de ${kidName} (Sala ${roomName}) en OpenDayCare. Creá tu cuenta con este código:`,
    "",
    code,
    "",
    `Activá tu cuenta: ${link}`,
    "",
    `El código vence el ${expires}.`,
    "",
    "Si no esperabas esta invitación, podés ignorar este correo.",
  ].join("\n");

  const html = `<!doctype html>
<html lang="es">
  <body style="margin:0;padding:0;background-color:#F6ECDF;font-family:'Nunito',Helvetica,Arial,sans-serif;color:#3F362E;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F6ECDF;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background-color:#FFFDF9;border:1px solid #ECE0D0;border-radius:20px;padding:32px;">
            <tr>
              <td style="font-size:14px;font-weight:700;color:#D9583C;letter-spacing:0.5px;">OpenDayCare</td>
            </tr>
            <tr>
              <td style="padding-top:14px;font-size:18px;line-height:1.5;">
                <p style="margin:0 0 12px;">Hola ${escapeHtml(parentName)},</p>
                <p style="margin:0 0 12px;">
                  ${escapeHtml(staffName)} de ${escapeHtml(daycareName)} te invitó a seguir el día de
                  <strong>${escapeHtml(kidName)}</strong> (Sala ${escapeHtml(roomName)}) en OpenDayCare.
                  Creá tu cuenta con este código:
                </p>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:8px 0 20px;">
                <div style="display:inline-block;background-color:#FBF1D6;border:1px dashed #E6D08A;border-radius:16px;padding:18px 28px;">
                  <div style="font-size:12px;font-weight:800;letter-spacing:0.7px;color:#A88526;">CÓDIGO DE INVITACIÓN</div>
                  <div style="font-size:34px;font-weight:700;letter-spacing:7px;color:#8A7234;padding-top:6px;">${escapeHtml(code)}</div>
                </div>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding-bottom:20px;">
                <a href="${escapeHtml(link)}" style="display:inline-block;background-color:#EE8164;background-image:linear-gradient(180deg,#F4977E,#EE8164);color:#ffffff;font-size:15px;font-weight:800;text-decoration:none;border-radius:14px;padding:14px 26px;">
                  Activar mi cuenta
                </a>
              </td>
            </tr>
            <tr>
              <td style="font-size:14px;line-height:1.55;color:#6E6359;">
                <p style="margin:0 0 10px;">El código vence el ${escapeHtml(expires)}.</p>
                <p style="margin:0;color:#94887B;">Si no esperabas esta invitación, podés ignorar este correo.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, html, text };
}
