import type {
  ComposerKid,
  FeedKid,
  FeedPost,
  FeedPostGroup,
  NewPostFieldErrors,
  NewPostFormValues,
  PostType,
} from "./types/feed";

export type PostTypeMeta = {
  value: PostType;
  label: string;
  chipLabel: string;
  softBg: string;
  dot: string;
  text: string;
  solidBg: string;
  solidText: string;
};

export const POST_PHOTOS_BUCKET = "post-photos";
export const MAX_POST_PHOTOS = 4;
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024; // 8 MB
export const PHOTO_MAX_SIDE = 1600;
export const PHOTO_JPEG_QUALITY = 0.82;
export const SIGNED_URL_TTL_SECONDS = 3600;

// Única fuente de la paleta de tipos: la consumen `Chip` (variante "soft"
// de la card) y el form de crear publicación (variante "solid").
export const POST_TYPES: readonly PostTypeMeta[] = [
  {
    value: "meal",
    label: "Comida",
    chipLabel: "COMIDA",
    softBg: "#F3E4BC",
    dot: "#9A7B1E",
    text: "#9A7B1E",
    solidBg: "#9A7B1E",
    solidText: "#FFFFFF",
  },
  {
    value: "nap",
    label: "Siesta",
    chipLabel: "SIESTA",
    softBg: "#E7DCF6",
    dot: "#7B5FC0",
    text: "#7B5FC0",
    solidBg: "#E7DCF6",
    solidText: "#7B5FC0",
  },
  {
    value: "activity",
    label: "Actividad",
    chipLabel: "ACTIVIDAD",
    softBg: "#C7E7F1",
    dot: "#2E89A6",
    text: "#2E89A6",
    solidBg: "#2E89A6",
    solidText: "#FFFFFF",
  },
  {
    value: "achievement",
    label: "Logro",
    chipLabel: "LOGRO",
    softBg: "#CFEBD8",
    dot: "#3E9B6C",
    text: "#3E9B6C",
    solidBg: "#CFEBD8",
    solidText: "#3E9B6C",
  },
  {
    value: "mood",
    label: "Ánimo",
    chipLabel: "ÁNIMO",
    softBg: "#F9D2DE",
    dot: "#C56486",
    text: "#C56486",
    solidBg: "#F9D2DE",
    solidText: "#C56486",
  },
  {
    value: "photo",
    label: "Foto",
    chipLabel: "FOTO",
    softBg: "#FBD8CC",
    dot: "#D9684A",
    text: "#D9684A",
    solidBg: "#FBD8CC",
    solidText: "#D9684A",
  },
  {
    value: "announcement",
    label: "Anuncio",
    chipLabel: "ANUNCIO",
    softBg: "#CCD8F4",
    dot: "#4E72C8",
    text: "#4E72C8",
    solidBg: "#CCD8F4",
    solidText: "#4E72C8",
  },
];

const MONTHS_UPPER = [
  "ENE",
  "FEB",
  "MAR",
  "ABR",
  "MAY",
  "JUN",
  "JUL",
  "AGO",
  "SEP",
  "OCT",
  "NOV",
  "DIC",
] as const;

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}

/** ["Mateo", "Sofía", "Benjamín"] → "Mateo, Sofía y Benjamín". */
function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

/** ["Mateo Fernández", "Sofía Méndez"] → "Mateo y Sofía". */
export function joinFirstNames(kids: FeedKid[]): string {
  return joinNames(kids.map((kid) => firstName(kid.name)));
}

/** "Mateo y Sofía" | "Anuncio general" (sin niños etiquetados). */
export function postTitle(post: Pick<FeedPost, "kids">): string {
  if (post.kids.length === 0) return "Anuncio general";
  return joinFirstNames(post.kids);
}

/** "Foto de Mateo" | "Foto de la publicación". */
export function postAlt(post: Pick<FeedPost, "kids">): string {
  const kid = post.kids[0];
  return kid ? `Foto de ${firstName(kid.name)}` : "Foto de la publicación";
}

/**
 * Sin niños  → "toda la sala Soles"
 * Un niño    → "familia de Mateo"
 * Dos o más  → "familias de Mateo y Sofía"
 */
export function recipientLabel(
  post: Pick<FeedPost, "kids" | "roomName">,
): string {
  if (post.kids.length === 0) return `toda la sala ${post.roomName}`;
  if (post.kids.length === 1) {
    return `familia de ${firstName(post.kids[0].name)}`;
  }
  return `familias de ${joinFirstNames(post.kids)}`;
}

/** Solo la descripción es obligatoria; las fotos respetan consentimiento. */
export function validateNewPost(
  values: NewPostFormValues,
  kids: ComposerKid[],
): NewPostFieldErrors {
  const errors: NewPostFieldErrors = {};

  if (!values.roomId) {
    errors.room = "Elegí una sala";
  }

  if (!values.text.trim()) {
    errors.text = "Escribí una descripción";
  }

  if (values.photos.length > MAX_POST_PHOTOS) {
    errors.photos = "Podés adjuntar hasta 4 fotos";
  } else if (values.photos.length > 0) {
    const selectedIds = values.recipients
      .filter((recipient) => recipient !== "room")
      .map((recipient) => recipient.slice("kid:".length));

    const blocked = kids
      .filter((kid) => selectedIds.includes(kid.id) && !kid.photoConsent)
      .map((kid) => firstName(kid.name));

    if (blocked.length > 0) {
      const names = joinNames(blocked);
      const verb = blocked.length > 1 ? "no tienen" : "no tiene";
      errors.photos = `${names} ${verb} consentimiento de fotos. Quitá las fotos o cambiá los destinatarios.`;
    }
  }

  return errors;
}

type DateParts = { year: number; month: number; day: number };

function tzDateParts(date: Date, timeZone: string): DateParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const value = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);

  return {
    year: value("year"),
    month: value("month"),
    day: value("day"),
  };
}

function sameDay(a: DateParts, b: DateParts): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

function previousDay(parts: DateParts): DateParts {
  const date = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day, 12),
  );
  date.setUTCDate(date.getUTCDate() - 1);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** "14:20" en la timezone del daycare. */
export function formatPostTime(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));

  const hour = parts.find((part) => part.type === "hour")?.value ?? "00";
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
  return `${hour}:${minute}`;
}

/** "2026-12-03" en la timezone del daycare. */
export function dayKey(iso: string, timeZone: string): string {
  const parts = tzDateParts(new Date(iso), timeZone);
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
}

/** "HOY" | "AYER" | "12 NOV" en la timezone del daycare. */
export function dayLabel(iso: string, timeZone: string, now: Date): string {
  const target = tzDateParts(new Date(iso), timeZone);
  const today = tzDateParts(now, timeZone);

  if (sameDay(target, today)) return "HOY";
  if (sameDay(target, previousDay(today))) return "AYER";

  return `${target.day} ${MONTHS_UPPER[target.month - 1]}`;
}

/** Agrupa por día conservando el orden recibido (más nuevos primero). */
export function groupPostsByDay(
  posts: FeedPost[],
  timeZone: string,
  now: Date,
): FeedPostGroup[] {
  const groups: FeedPostGroup[] = [];
  const byKey = new Map<string, FeedPostGroup>();

  for (const post of posts) {
    const key = dayKey(post.publishedAt, timeZone);
    let group = byKey.get(key);

    if (!group) {
      group = {
        label: dayLabel(post.publishedAt, timeZone, now),
        posts: [],
      };
      byKey.set(key, group);
      groups.push(group);
    }

    group.posts.push(post);
  }

  return groups;
}
