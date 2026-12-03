export type PostType =
  | "meal" // Comida
  | "nap" // Siesta
  | "activity" // Actividad
  | "achievement" // Logro
  | "mood" // Ánimo
  | "photo" // Foto
  | "announcement"; // Anuncio

export type FeedKid = {
  id: string;
  name: string;
  initial: string;
  avatarBg: string;
  avatarText: string;
};

export type FeedPhoto = {
  path: string;
  url: string | null; // signed URL (1 h); null si la firma falló
  alt: string;
  width: number | null;
  height: number | null;
};

export type FeedPost = {
  id: string;
  authorId: string;
  authorName: string;
  publishedAt: string; // ISO
  roomId: string;
  roomName: string;
  type: PostType;
  body: string;
  kids: FeedKid[];
  photos: FeedPhoto[]; // ordenadas por position
};

export type FeedPostGroup = {
  label: string; // "HOY" | "AYER" | "12 NOV"
  posts: FeedPost[];
};

export type ComposerRoom = { id: string; name: string };

export type ComposerKid = FeedKid & {
  roomId: string;
  roomName: string;
  photoConsent: boolean;
};

export type ComposerData = {
  rooms: ComposerRoom[];
  kids: ComposerKid[];
};

export type NewPostRecipient = `kid:${string}` | "room";

export type NewPostPhoto = {
  file: File; // JPEG reencodeado listo para subir
  previewUrl: string; // object URL del JPEG reencodeado
  width: number;
  height: number;
};

export type NewPostFormValues = {
  roomId: string;
  recipients: NewPostRecipient[]; // al menos uno; "room" es exclusivo
  type: PostType;
  text: string;
  photos: NewPostPhoto[];
};

export type NewPostFieldErrors = Partial<
  Record<"room" | "text" | "photos", string>
>;

/** Fila de `public.posts` tal como la devuelve la query del feed. */
export type PostRow = {
  id: string;
  author_id: string;
  type: PostType;
  body: string;
  published_at: string;
  room_id: string;
  users: { full_name: string } | { full_name: string }[] | null;
  rooms: { name: string } | { name: string }[] | null;
  post_children: PostChildRow[] | null;
  post_photos: PostPhotoRow[] | null;
};

/** Niño embebido dentro de un post. */
export type PostChildRow = {
  children:
    | { id: string; full_name: string }
    | { id: string; full_name: string }[]
    | null;
};

/** Foto embebida dentro de un post. */
export type PostPhotoRow = {
  storage_path: string;
  width: number | null;
  height: number | null;
  position: number;
};

/** Fila de `public.children` con la sala embebida, para el composer. */
export type ComposerChildRow = {
  id: string;
  full_name: string;
  photo_consent: boolean;
  rooms: { id: string; name: string } | { id: string; name: string }[] | null;
};
