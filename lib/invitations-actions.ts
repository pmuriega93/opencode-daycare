"use server";

import { revalidatePath } from "next/cache";
import { sendParentInvitationEmail } from "@/lib/email/resend";
import {
  generateInvitationCode,
  normalizeEmail,
  relationshipFromLabel,
  toPendingParent,
  validateLinkParent,
} from "@/lib/parents";
import type {
  LinkParentFieldErrors,
  LinkParentFormValues,
  ParentRole,
  PendingInvitationRow,
} from "@/lib/types/kids";
import { createClient } from "@/utils/supabase/server";

const INVITATION_TTL_DAYS = 7;
const CODE_RETRIES = 5;

export type InviteParentState =
  | { status: "idle" }
  | { status: "success"; code: string; email: string; expiresAt: string }
  | { status: "error"; errors: LinkParentFieldErrors; formError?: string };

type ChildContextRow = {
  id: string;
  full_name: string;
  rooms:
    | { name: string; daycare_id: string }
    | { name: string; daycare_id: string }[]
    | null;
};

function firstRoom(
  rooms: ChildContextRow["rooms"],
): { name: string; daycare_id: string } | null {
  if (!rooms) return null;
  return Array.isArray(rooms) ? rooms[0] ?? null : rooms;
}

function isUniqueViolation(
  error: { code?: string; message?: string } | null,
  constraint: string,
): boolean {
  return error?.code === "23505" && (error.message ?? "").includes(constraint);
}

export async function inviteParent(
  prev: InviteParentState,
  formData: FormData,
): Promise<InviteParentState> {
  const childId = String(formData.get("childId") ?? "").trim();
  const values: LinkParentFormValues = {
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
    role: String(formData.get("role") ?? "") as ParentRole,
  };

  if (!childId) {
    return {
      status: "error",
      errors: {},
      formError: "No pudimos encontrar al niño. Recargá la página.",
    };
  }

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();
  const userId = claimsData?.claims.sub;

  if (claimsError || !userId) {
    return {
      status: "error",
      errors: {},
      formError: "Tu sesión venció. Volvé a iniciar sesión.",
    };
  }

  const { data: pendingInvitations } = await supabase
    .from("invitations")
    .select("id, full_name, email, relationship")
    .eq("child_id", childId)
    .eq("status", "pending")
    .order("created_at")
    .returns<PendingInvitationRow[]>();

  const existingParents = (pendingInvitations ?? []).map(toPendingParent);
  const errors = validateLinkParent(values, existingParents);
  const duplicatePending =
    errors.email === "Este email ya está vinculado" &&
    existingParents.some(
      (parent) =>
        normalizeEmail(parent.email ?? "") === normalizeEmail(values.email),
    );

  if (duplicatePending) {
    // El único email conocido hoy es el de una invitación pendiente (los
    // perfiles activos no exponen email): mensaje específico del server.
    errors.email = "Ya hay una invitación pendiente para ese email";
  }

  if (errors.name || errors.email || errors.role) {
    return { status: "error", errors };
  }

  const { data: child, error: childError } = await supabase
    .from("children")
    .select("id, full_name, rooms(name, daycare_id)")
    .eq("id", childId)
    .maybeSingle<ChildContextRow>();

  const room = child ? firstRoom(child.rooms) : null;
  if (childError || !child || !room) {
    return {
      status: "error",
      errors: {},
      formError: "No pudimos encontrar al niño. Recargá la página.",
    };
  }

  const email = normalizeEmail(values.email);
  const name = values.name.trim();
  const relationship = relationshipFromLabel(values.role);
  const now = new Date();

  // Una invitación vencida se marca antes de reintentar; así el índice
  // único parcial deja pasar la nueva.
  await supabase
    .from("invitations")
    .update({ status: "expired" })
    .eq("child_id", childId)
    .eq("email", email)
    .eq("status", "pending")
    .lte("expires_at", now.toISOString());

  const { data: stillPending } = await supabase
    .from("invitations")
    .select("id")
    .eq("child_id", childId)
    .eq("email", email)
    .eq("status", "pending")
    .maybeSingle<{ id: string }>();

  if (stillPending) {
    return {
      status: "error",
      errors: { email: "Ya hay una invitación pendiente para ese email" },
    };
  }

  const expiresAt = new Date(
    now.getTime() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000,
  );

  let invitationId: string | null = null;
  let code = "";

  for (let attempt = 0; attempt < CODE_RETRIES; attempt++) {
    code = generateInvitationCode();
    const { data, error } = await supabase
      .from("invitations")
      .insert({
        child_id: childId,
        invited_by: userId,
        full_name: name,
        email,
        relationship,
        code,
        status: "pending",
        expires_at: expiresAt.toISOString(),
      })
      .select("id")
      .single<{ id: string }>();

    if (!error && data) {
      invitationId = data.id;
      break;
    }

    if (isUniqueViolation(error, "invitations_pending_email_key")) {
      return {
        status: "error",
        errors: { email: "Ya hay una invitación pendiente para ese email" },
      };
    }

    if (!isUniqueViolation(error, "invitations_code_key")) {
      return {
        status: "error",
        errors: {},
        formError: "No pudimos crear la invitación. Intentá de nuevo.",
      };
    }
  }

  if (!invitationId) {
    return {
      status: "error",
      errors: {},
      formError: "No pudimos crear la invitación. Intentá de nuevo.",
    };
  }

  const [staffResult, daycareResult] = await Promise.all([
    supabase
      .from("users")
      .select("full_name")
      .eq("id", userId)
      .maybeSingle<{ full_name: string }>(),
    supabase
      .from("daycares")
      .select("name")
      .eq("id", room.daycare_id)
      .maybeSingle<{ name: string }>(),
  ]);

  const sendResult = await sendParentInvitationEmail({
    to: email,
    parentName: name,
    kidName: child.full_name.trim(),
    roomName: room.name,
    daycareName: daycareResult.data?.name?.trim() || "OpenDayCare",
    staffName: staffResult.data?.full_name?.trim() || "La guardería",
    code,
    expiresAt,
  });

  if (!sendResult.ok) {
    // Rollback: un código que nadie recibió no debe quedar vivo.
    await supabase
      .from("invitations")
      .delete()
      .eq("id", invitationId)
      .eq("status", "pending");

    return {
      status: "error",
      errors: {},
      formError: "No pudimos enviar el correo. Intentá de nuevo.",
    };
  }

  revalidatePath("/kids");
  revalidatePath(`/kids/${childId}`);

  return {
    status: "success",
    code,
    email,
    expiresAt: expiresAt.toISOString(),
  };
}
