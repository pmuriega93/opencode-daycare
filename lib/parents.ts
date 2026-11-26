import {
  type LinkParentFieldErrors,
  type LinkParentFormValues,
  type LinkedParentRow,
  type Parent,
  type ParentRole,
  type PendingInvitationRow,
  type RelationshipType,
} from "./types/kids";

export const PARENT_ROLES: readonly ParentRole[] = ["Mamá", "Papá", "Tutor/a"];

export const RELATIONSHIP_LABELS: Record<RelationshipType, ParentRole> = {
  mother: "Mamá",
  father: "Papá",
  guardian: "Tutor/a",
};

// 5 caracteres sin ambigüedades (sin 0/O, 1/I/L).
const INVITATION_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const INVITATION_LENGTH = 5;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Rotación de la paleta de padres de los mocks.
const PARENT_AVATAR_ROTATION = [
  "#C9B6E8",
  "#A9C7E8",
  "#B9DEC4",
  "#F4DC8E",
  "#F4B8CC",
] as const;

/**
 * Código de invitación de 5 caracteres alfanuméricos. Se persiste en
 * `public.invitations` y viaja por correo; lo genera la Server Action.
 */
export function generateInvitationCode(): string {
  let code = "";
  for (let index = 0; index < INVITATION_LENGTH; index++) {
    code += INVITATION_ALPHABET.charAt(
      Math.floor(Math.random() * INVITATION_ALPHABET.length),
    );
  }
  return code;
}

/** Trim + minúsculas: el formato que exige `invitations_email_normalized`. */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** Mismo regex que usa la validación del modal y la activación. */
export function isValidEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim());
}

export function relationshipLabel(value: RelationshipType): ParentRole {
  return RELATIONSHIP_LABELS[value];
}

export function relationshipFromLabel(value: ParentRole): RelationshipType {
  switch (value) {
    case "Mamá":
      return "mother";
    case "Papá":
      return "father";
    default:
      return "guardian";
  }
}

/**
 * Reglas del alta de un padre/madre (en este orden, por campo).
 */
export function validateLinkParent(
  values: LinkParentFormValues,
  existingParents: Parent[],
): LinkParentFieldErrors {
  const errors: LinkParentFieldErrors = {};

  if (!values.name.trim()) {
    errors.name = "Ingresá el nombre";
  }

  const email = values.email.trim();
  if (!email) {
    errors.email = "Ingresá el email";
  } else if (!EMAIL_PATTERN.test(email)) {
    errors.email = "El email no es válido";
  } else {
    const normalized = normalizeEmail(email);
    const alreadyLinked = existingParents.some(
      (parent) => normalizeEmail(parent.email ?? "") === normalized,
    );
    if (alreadyLinked) {
      errors.email = "Este email ya está vinculado";
    }
  }

  if (!values.role) {
    errors.role = "Seleccioná el parentesco";
  }

  return errors;
}

/**
 * Hash determinístico del UUID para elegir el avatar sin persistir cosmética.
 */
function avatarForId(id: string): string {
  let hash = 0;
  for (let index = 0; index < id.length; index++) {
    hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  }

  return PARENT_AVATAR_ROTATION[hash % PARENT_AVATAR_ROTATION.length];
}

function profileFrom(row: LinkedParentRow["users"]): { full_name: string } | null {
  const profile = Array.isArray(row) ? row[0] : row;
  return profile ?? null;
}

/**
 * Fila de `parent_children` → Parent activo de la UI. Devuelve null si el
 * perfil embebido no vino (RLS o fila huérfana).
 */
export function toLinkedParent(row: LinkedParentRow): Parent | null {
  const profile = profileFrom(row.users);
  if (!profile) return null;

  const name = profile.full_name.trim();
  if (!name) return null;

  return {
    id: row.parent_id,
    name,
    initial: name.charAt(0).toUpperCase(),
    avatarBg: avatarForId(row.parent_id),
    role: relationshipLabel(row.relationship),
    status: "active",
  };
}

/** Fila de `invitations` pendiente → Parent pendiente de la UI. */
export function toPendingParent(row: PendingInvitationRow): Parent {
  const name = row.full_name.trim();

  return {
    id: row.id,
    name,
    initial: name.charAt(0).toUpperCase(),
    avatarBg: avatarForId(row.id),
    role: relationshipLabel(row.relationship),
    status: "pending",
    email: row.email,
  };
}
