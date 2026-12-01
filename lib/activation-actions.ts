"use server";

import { revalidatePath } from "next/cache";
import { isValidEmail, normalizeEmail } from "@/lib/parents";
import type { RelationshipType } from "@/lib/types/kids";
import { createAdminClient } from "@/utils/supabase/admin";

const CODE_PATTERN = /^[A-Z0-9]{5}$/;
const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;

const GENERIC_ERROR = "No pudimos activar la cuenta. Intentá de nuevo.";
const EXISTING_ACCOUNT =
  "Ese email ya tiene una cuenta. Iniciá sesión con tu contraseña.";

export type ActivationState =
  | { status: "idle" }
  | { status: "success"; email: string; kidName: string; roomName: string }
  | {
      status: "error";
      errors: Partial<Record<"code" | "email" | "password", string>>;
      formError?: string;
    };

type ActivationChildRow = {
  full_name: string;
  rooms:
    | { name: string; daycare_id: string }
    | { name: string; daycare_id: string }[]
    | null;
};

type InvitationRow = {
  id: string;
  child_id: string;
  full_name: string;
  relationship: RelationshipType;
  status: "pending" | "accepted" | "expired" | "cancelled";
  expires_at: string;
  children: ActivationChildRow | ActivationChildRow[] | null;
};

function firstChild(
  value: InvitationRow["children"],
): ActivationChildRow | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

function firstRoom(
  rooms: ActivationChildRow["rooms"],
): { name: string; daycare_id: string } | null {
  if (!rooms) return null;
  return Array.isArray(rooms) ? rooms[0] ?? null : rooms;
}

function isExistingEmail(error: { code?: string; message?: string }): boolean {
  const message = (error.message ?? "").toLowerCase();
  return (
    error.code === "email_exists" ||
    error.code === "user_already_exists" ||
    message.includes("already been registered") ||
    message.includes("already exists")
  );
}

export async function activateAccount(
  prev: ActivationState,
  formData: FormData,
): Promise<ActivationState> {
  const code = String(formData.get("code") ?? "").trim().toUpperCase();
  const email = normalizeEmail(String(formData.get("email") ?? ""));
  const password = String(formData.get("password") ?? "");

  const errors: Partial<Record<"code" | "email" | "password", string>> = {};

  if (!code) {
    errors.code = "Ingresá el código";
  } else if (!CODE_PATTERN.test(code)) {
    errors.code = "El código no es válido";
  }

  if (!email) {
    errors.email = "Ingresá el email";
  } else if (!isValidEmail(email)) {
    errors.email = "El email no es válido";
  }

  if (!password) {
    errors.password = "Creá una contraseña";
  } else if (!PASSWORD_PATTERN.test(password)) {
    errors.password =
      "La contraseña debe tener al menos 8 caracteres, con una letra y un número.";
  }

  if (errors.code || errors.email || errors.password) {
    return { status: "error", errors };
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch (error) {
    console.error("[activation] cliente admin no disponible", error);
    return {
      status: "error",
      errors: {},
      formError: "La activación no está disponible. Avisale a la guardería.",
    };
  }

  const { data: invitation } = await admin
    .from("invitations")
    .select(
      "id, child_id, full_name, relationship, status, expires_at, children(full_name, rooms(name, daycare_id))",
    )
    .eq("code", code)
    .eq("email", email)
    .maybeSingle<InvitationRow>();

  if (!invitation) {
    return {
      status: "error",
      errors: {},
      formError: "Código o email incorrectos.",
    };
  }

  if (invitation.status === "accepted") {
    return {
      status: "error",
      errors: {},
      formError: "Esta invitación ya fue usada.",
    };
  }

  if (invitation.status === "expired" || invitation.status === "cancelled") {
    return {
      status: "error",
      errors: {},
      formError: "Esta invitación ya no está disponible.",
    };
  }

  if (new Date(invitation.expires_at).getTime() <= Date.now()) {
    await admin
      .from("invitations")
      .update({ status: "expired" })
      .eq("id", invitation.id)
      .eq("status", "pending");

    return {
      status: "error",
      errors: {},
      formError: "El código venció. Pedile a la guardería uno nuevo.",
    };
  }

  const child = firstChild(invitation.children);
  const room = child ? firstRoom(child.rooms) : null;

  if (!child || !room) {
    return { status: "error", errors: {}, formError: GENERIC_ERROR };
  }

  const parentName = invitation.full_name.trim() || email;
  const kidName = child.full_name.trim() || "tu hijo";

  const { data: created, error: createError } =
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: {
        role: "parent",
        daycare_id: room.daycare_id,
        full_name: parentName,
      },
      user_metadata: { full_name: parentName },
    });

  if (createError || !created.user) {
    return {
      status: "error",
      errors: {},
      formError: isExistingEmail(createError ?? {})
        ? EXISTING_ACCOUNT
        : GENERIC_ERROR,
    };
  }

  const newUserId = created.user.id;

  // GoTrue aplica el app_metadata después del INSERT, así que el trigger
  // `handle_new_user` creó el perfil sin daycare (pending). Se sincroniza con
  // la service key, que no tiene `auth.uid()` y no la revierte el guard.
  const { error: profileError } = await admin
    .from("users")
    .update({
      full_name: parentName,
      role: "parent",
      status: "active",
      daycare_id: room.daycare_id,
    })
    .eq("id", newUserId);

  if (profileError) {
    await admin.auth.admin.deleteUser(newUserId);
    return { status: "error", errors: {}, formError: GENERIC_ERROR };
  }

  const { error: linkError } = await admin.from("parent_children").insert({
    parent_id: newUserId,
    child_id: invitation.child_id,
    relationship: invitation.relationship,
  });

  if (linkError) {
    await admin.auth.admin.deleteUser(newUserId);
    return { status: "error", errors: {}, formError: GENERIC_ERROR };
  }

  const { data: accepted, error: acceptError } = await admin
    .from("invitations")
    .update({ status: "accepted", accepted_at: new Date().toISOString() })
    .eq("id", invitation.id)
    .eq("status", "pending")
    .select("id");

  if (acceptError || !accepted || accepted.length === 0) {
    // No hay transacción entre GoTrue y Postgres: se deshace el alta.
    await admin.auth.admin.deleteUser(newUserId);
    return { status: "error", errors: {}, formError: GENERIC_ERROR };
  }

  revalidatePath("/kids");
  revalidatePath(`/kids/${invitation.child_id}`);

  return {
    status: "success",
    email,
    kidName,
    roomName: room.name,
  };
}
