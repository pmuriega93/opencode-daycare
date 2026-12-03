import { cache } from "react";
import { createClient } from "@/utils/supabase/server";
import { avatarForId } from "@/lib/kids";
import {
  POST_PHOTOS_BUCKET,
  SIGNED_URL_TTL_SECONDS,
  postAlt,
} from "@/lib/posts";
import type {
  ComposerChildRow,
  ComposerData,
  ComposerKid,
  ComposerRoom,
  FeedKid,
  FeedPhoto,
  FeedPost,
  PostChildRow,
  PostRow,
} from "@/lib/types/feed";

const FEED_COLUMNS = `
  id, author_id, type, body, published_at, room_id,
  users(full_name),
  rooms(name),
  post_children(children(id, full_name)),
  post_photos(storage_path, width, height, position)
`;

function first<T>(embed: T | T[] | null | undefined): T | null {
  if (!embed) return null;
  return Array.isArray(embed) ? (embed[0] ?? null) : embed;
}

function toFeedKid(child: { id: string; full_name: string }): FeedKid {
  const name = child.full_name.trim();
  const avatar = avatarForId(child.id);

  return {
    id: child.id,
    name,
    initial: name.charAt(0).toUpperCase(),
    avatarBg: avatar.bg,
    avatarText: avatar.text,
  };
}

function toFeedPost(
  row: PostRow,
  signedUrls: Map<string, string>,
): FeedPost {
  const kids = (row.post_children ?? [])
    .map((link: PostChildRow) => first(link.children))
    .filter((child): child is { id: string; full_name: string } =>
      Boolean(child),
    )
    .map(toFeedKid);

  const photos: FeedPhoto[] = [...(row.post_photos ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((photo) => ({
      path: photo.storage_path,
      url: signedUrls.get(photo.storage_path) ?? null,
      alt: postAlt({ kids }),
      width: photo.width,
      height: photo.height,
    }));

  return {
    id: row.id,
    authorId: row.author_id,
    authorName: first(row.users)?.full_name?.trim() || "el equipo",
    publishedAt: row.published_at,
    roomId: row.room_id,
    roomName: first(row.rooms)?.name ?? "",
    type: row.type,
    body: row.body,
    kids,
    photos,
  };
}

/**
 * Últimos 50 posts de la guardería, con autor, sala, niños etiquetados y
 * fotos firmadas (1 h). Un path cuya firma falle queda con `url: null`.
 *
 * `cache()` deduplica la lectura entre Server Components del mismo request.
 */
export const getFeedPosts = cache(async (): Promise<FeedPost[]> => {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("posts")
    .select(FEED_COLUMNS)
    .order("published_at", { ascending: false })
    .limit(50)
    .returns<PostRow[]>();

  if (error || !data) return [];

  const paths = [
    ...new Set(
      data.flatMap((row) =>
        (row.post_photos ?? []).map((photo) => photo.storage_path),
      ),
    ),
  ];

  const signedUrls = new Map<string, string>();

  if (paths.length > 0) {
    const { data: signed } = await supabase.storage
      .from(POST_PHOTOS_BUCKET)
      .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);

    for (const item of signed ?? []) {
      if (item.path && item.signedUrl) {
        signedUrls.set(item.path, item.signedUrl);
      }
    }
  }

  return data.map((row) => toFeedPost(row, signedUrls));
});

/**
 * Salas de la guardería y niños activos con su sala, para el modal de crear
 * publicación. RLS filtra por la guardería del staff.
 *
 * `cache()` deduplica la lectura entre Server Components del mismo request.
 */
export const getComposerData = cache(async (): Promise<ComposerData> => {
  const supabase = await createClient();

  const [roomsResult, kidsResult] = await Promise.all([
    supabase.from("rooms").select("id, name").order("name").returns<ComposerRoom[]>(),
    supabase
      .from("children")
      .select("id, full_name, photo_consent, rooms(id, name)")
      .eq("status", "active")
      .order("full_name")
      .returns<ComposerChildRow[]>(),
  ]);

  const rooms = roomsResult.error || !roomsResult.data ? [] : roomsResult.data;

  const kids: ComposerKid[] = (kidsResult.data ?? [])
    .map((row) => {
      const room = first(row.rooms);
      if (!room) return null;

      return {
        ...toFeedKid(row),
        roomId: room.id,
        roomName: room.name,
        photoConsent: row.photo_consent,
      };
    })
    .filter((kid): kid is ComposerKid => Boolean(kid));

  return { rooms, kids };
});
