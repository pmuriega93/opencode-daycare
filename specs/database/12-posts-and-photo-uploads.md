# SPEC 12 — Publicaciones reales con fotos (feed del staff)

> **Estado:** Aprobado
> **Depende de:** SPEC 06, SPEC 09, SPEC 10, SPEC 11
> **Fecha:** 2026-12-03
> **Objetivo:** Persistir las publicaciones del staff en `public.posts` (+ `post_children` y `post_photos`), subir hasta 4 fotos a un bucket privado con URLs firmadas y reemplazar el feed mock de `/` por datos reales agrupados por día.

## Por qué existe esta spec

SPEC 06 implementó "Nueva publicación" **en memoria**: el modal armaba un `Post` con los 8 niños mock de Soles, las fotos eran `object URL` locales y recargar borraba todo. El schema de referencia (`07-DB-Schema`) define `posts`, `post_children` y `post_photos`, pero hasta hoy no existen en la base ni hay storage.

Esta spec cierra el circuito de punta a punta con tres piezas nuevas:

1. **Modelo real de publicaciones** con RLS por guardería y una RPC atómica que inserta post + niños + fotos.
2. **Storage privado** para fotos de menores: bucket no público, subida directa desde el browser con la sesión del staff y URLs firmadas de corta duración.
3. **Feed real** en `/`: lectura desde Supabase, autor real, agrupación por día y header con datos reales.

También resuelve tres diferencias que aparecieron al comparar el mockup con la base:

- El mockup muestra **8 niños en Soles**; la base real tiene **4** (Soles), 2 (Lunas) y 2 (Estrellas). El modal pasa a tener un **selector de sala** para poder publicar a cualquiera.
- El mockup tiene 7 tipos de publicación; el diccionario define 6. Se agrega **`mood`** al enum.
- El diccionario deja `posts.room_id` nullable; acá todo post pertenece a una sala (`NOT NULL`). "Toda la sala" se representa con un post **sin filas** en `post_children`.

## Scope

**In:**

- `supabase/migrations/<version>_create_post_type_enum.sql` (nuevo) — enum `public.post_type` con `meal`, `nap`, `activity`, `achievement`, `mood`, `photo`, `announcement`.
- `supabase/migrations/<version>_create_posts_tables.sql` (nuevo) — `public.posts`, `public.post_children`, `public.post_photos`, constraints, índices, trigger `updated_at` y RLS habilitado.
- `supabase/migrations/<version>_add_posts_rls.sql` (nuevo) — 6 políticas de posts/niños/fotos + 1 política nueva en `public.users` para que el staff vea a sus colegas de la misma guardería (nombre del autor en el feed compartido).
- `supabase/migrations/<version>_create_create_post_function.sql` (nuevo) — RPC `public.create_post(...)` `SECURITY INVOKER` con validaciones y grants.
- `supabase/migrations/<version>_create_post_photos_bucket.sql` (nuevo) — bucket privado `post-photos` y 3 políticas en `storage.objects` (select/insert/delete).
- `supabase/migrations/<version>_seed_posts.sql` (nuevo) — 3 publicaciones demo de Caro en Soles (sin fotos).
- `lib/types/feed.ts` — se reescribe: `PostType`, `FeedPost`, `FeedPostGroup`, `ComposerData`, `ComposerKid`, `NewPostPhoto`, `NewPostFormValues`, `NewPostFieldErrors`, filas de la query.
- `lib/posts.ts` — se reescribe: `POST_TYPES` (con `mood`), constantes de fotos, `recipientLabel`, `postTitle`, `postAlt`, `validateNewPost`, formateo de hora/día y `groupPostsByDay`. Se eliminan `buildPost` y `roomKids`.
- `lib/posts-server.ts` (nuevo) — `getFeedPosts()` y `getComposerData()` con `cache()`, firma de URLs y mapeo de filas.
- `lib/posts-actions.ts` (nuevo) — Server Action `createPost()` que valida, llama a la RPC y limpia archivos si falla.
- `lib/post-images.ts` (nuevo) — helpers browser-only: validar/reencode a JPEG 1600px y subir a Storage.
- `lib/types/auth.ts` — `AuthProfile` suma `id`, `daycareId` y `timezone`.
- `lib/auth-server.ts` — lee `users.daycare_id` y `daycares(name, timezone)`; fallback a los claims.
- `lib/kids.ts` — exporta `avatarForId()` (hoy privado) para que el modal y el feed pinten los avatares sin duplicar la paleta.
- `components/feed/CreatePostDialog.tsx` — selector de sala, chips reales, reencode, upload, consentimiento de fotos, estado "Publicando…" y errores de campo/servidor.
- `components/feed/FeedContent.tsx` — pasa a server component: recibe los grupos y los renderiza con labels `HOY` / `AYER` / fecha.
- `components/feed/PostCard.tsx` — recibe `FeedPost`, muestra autor real en la meta, título/avatar del niño o megáfono, "Para: toda la sala {sala}", primera foto firmada y contadores 0.
- `components/feed/FeedProvider.tsx` — deja de guardar `posts` y `addPost`; queda solo composer + toast.
- `components/ui/Chip.tsx` — `ChipType` pasa a llamarse `PostType`.
- `components/layout/AppLayout.tsx` + `components/layout/StaffLayout.tsx` — reciben y pasan `composer` (`ComposerData | null`) y `daycareId`.
- `app/page.tsx` — header real (perfil, cantidad de niños, fecha, guardería) y feed real dentro de `<Suspense>`.
- `lib/mocks/feed.ts` y `lib/mocks/kids.ts` — se eliminan (quedan sin consumidores). `lib/mocks/auth.ts` se conserva.
- `AGENTS.md` — estado actual (posts y storage reales), sección Supabase y numeración de specs.
- `supabase/README.md` — enum, tablas, RPC, bucket, políticas y seeds.
- Estado remoto: 1 enum, 3 tablas, 3 índices, 1 trigger, 1 función, 10 políticas (7 de tablas + 3 de storage), 1 bucket y 3 seeds.

**Out of scope (para specs futuras):**

- `/familia/feed`, el detalle de publicación, la foto a pantalla completa y **cualquier política de lectura para `parent`**. El feed del padre sigue en 404 por diseño.
- `reactions` y `comments`: la card muestra 0 y sus tablas no se crean.
- Edición y borrado de publicaciones (el link "Editar" sigue apuntando a `/crear-publicacion`, 404 aceptado).
- Galería de fotos en la card o en un detalle: se muestra solo la primera foto. `/fotos/[id]` sigue en 404 (aceptado).
- Reprogramación, borradores, publicación programada, paginación más allá de los últimos 50 posts y búsqueda.
- Conversión de HEIC con una librería: se depende de lo que el browser pueda decodificar.
- Notificaciones a la familia (correo/push) al publicar.
- Limpieza programada de archivos huérfanos (cron/edge function).
- UI de consentimiento de fotos en `/kids`: `children.photo_consent` se respeta al publicar, pero no se edita en esta spec.
- Tipos generados con `supabase gen types` y cambios al diccionario `07-DB-Schema`.

## Data model

### Enum

```sql
create type public.post_type as enum (
  'meal',
  'nap',
  'activity',
  'achievement',
  'mood',
  'photo',
  'announcement'
);

comment on type public.post_type is
  'Post kind. UI labels: meal = Comida, nap = Siesta, activity = Actividad, achievement = Logro, mood = Ánimo, photo = Foto, announcement = Anuncio.';
```

`mood` no está en el diccionario pero sí en el mockup; el resto coincide.

### Tabla `public.posts`

| Columna        | Tipo              | Restricciones                                                  |
| -------------- | ----------------- | -------------------------------------------------------------- |
| `id`           | `uuid`            | PK, default `gen_random_uuid()`                                |
| `author_id`    | `uuid`            | `NOT NULL`, FK → `public.users(id)` (sin cascade)              |
| `room_id`      | `uuid`            | `NOT NULL`, FK → `public.rooms(id)` (sin cascade)              |
| `type`         | `public.post_type`| `NOT NULL`                                                     |
| `title`        | `text`            | Nullable; hoy no se usa (el título se deriva en la UI)         |
| `body`         | `text`            | `NOT NULL`, no vacío                                           |
| `published_at` | `timestamptz`     | `NOT NULL`, default `now()`                                    |
| `created_at`   | `timestamptz`     | `NOT NULL`, default `now()`                                    |
| `updated_at`   | `timestamptz`     | `NOT NULL`, default `now()`, trigger `set_updated_at`          |

```sql
create table public.posts (
  id           uuid             not null primary key default gen_random_uuid(),
  author_id    uuid             not null references public.users (id),
  room_id      uuid             not null references public.rooms (id),
  type         public.post_type not null,
  title        text,
  body         text             not null,
  published_at timestamptz      not null default now(),
  created_at   timestamptz      not null default now(),
  updated_at   timestamptz      not null default now(),
  constraint posts_body_not_blank check (length(btrim(body)) > 0),
  constraint posts_title_not_blank check (title is null or length(btrim(title)) > 0)
);

comment on table public.posts is
  'Staff publication. It always belongs to a room; the daycare comes from the room.';
comment on column public.posts.room_id is
  'Always set. A room-wide announcement is a post with no rows in post_children.';
comment on column public.posts.title is
  'Optional stored title; the feed derives the visible title from the tagged children.';

create index posts_room_published_at_idx
  on public.posts (room_id, published_at desc);

create trigger posts_set_updated_at
before update on public.posts
for each row
execute function public.set_updated_at();

alter table public.posts enable row level security;
```

Notas:

- `author_id` y `room_id` no cascadean: borrar un usuario o una sala con publicaciones falla en vez de perder historia. No hay UI de borrado.
- `room_id` **siempre** se desvía del diccionario (que lo deja nullable). Simplifica RLS y evita una columna `daycare_id` desnormalizada.
- `title` se conserva del diccionario aunque la UI lo derive; queda disponible para una futura edición.

### Tabla `public.post_children`

| Columna    | Tipo   | Restricciones                                                |
| ---------- | ------ | ------------------------------------------------------------ |
| `post_id`  | `uuid` | `NOT NULL`, FK → `public.posts(id)` `ON DELETE CASCADE`      |
| `child_id` | `uuid` | `NOT NULL`, FK → `public.children(id)` `ON DELETE CASCADE`   |

PK compuesta `(post_id, child_id)`.

```sql
create table public.post_children (
  post_id  uuid not null references public.posts (id) on delete cascade,
  child_id uuid not null references public.children (id) on delete cascade,
  primary key (post_id, child_id)
);

comment on table public.post_children is
  'Children tagged in a post. The parent feed will filter by this table; an empty set means a room-wide announcement.';

create index post_children_child_id_idx on public.post_children (child_id);

alter table public.post_children enable row level security;
```

La PK ya indexa `post_id`; el índice extra cubre el futuro feed del padre por niño.

### Tabla `public.post_photos`

| Columna        | Tipo        | Restricciones                                            |
| -------------- | ----------- | -------------------------------------------------------- |
| `id`           | `uuid`      | PK, default `gen_random_uuid()`                          |
| `post_id`      | `uuid`      | `NOT NULL`, FK → `public.posts(id)` `ON DELETE CASCADE`  |
| `storage_path` | `text`      | `NOT NULL`, unique, no vacío                             |
| `width`        | `integer`   | Nullable, > 0                                            |
| `height`       | `integer`   | Nullable, > 0                                            |
| `position`     | `integer`   | `NOT NULL`, default 0, >= 0                              |
| `created_at`   | `timestamptz` | `NOT NULL`, default `now()`                            |

```sql
create table public.post_photos (
  id           uuid        not null primary key default gen_random_uuid(),
  post_id      uuid        not null references public.posts (id) on delete cascade,
  storage_path text        not null,
  width        integer,
  height       integer,
  position     integer     not null default 0,
  created_at   timestamptz not null default now(),
  constraint post_photos_storage_path_key unique (storage_path),
  constraint post_photos_storage_path_not_blank
    check (length(btrim(storage_path)) > 0),
  constraint post_photos_width_positive
    check (width is null or width > 0),
  constraint post_photos_height_positive
    check (height is null or height > 0),
  constraint post_photos_position_non_negative
    check (position >= 0)
);

comment on table public.post_photos is
  'Private storage objects attached to a post. storage_path is the object path, not a public URL.';

create index post_photos_post_id_position_idx
  on public.post_photos (post_id, position);

alter table public.post_photos enable row level security;
```

Notas:

- Se desvía del diccionario (`url`) a propósito: el bucket es privado y la URL se firma en cada request. `storage_path` guarda la ruta del objeto.
- `width`/`height` son las dimensiones del JPEG reencodeado y quedan para la futura vista a pantalla completa.

### RLS

```sql
-- El staff ve las publicaciones de su guardería (todas las salas).
create policy posts_select_own_daycare on public.posts
for select to authenticated
using (
  exists (
    select 1
    from public.rooms r
    where r.id = posts.room_id
      and public.is_staff_of_daycare(r.daycare_id)
  )
);

-- El staff publica a nombre propio y solo en salas de su guardería.
create policy posts_insert_own_daycare on public.posts
for insert to authenticated
with check (
  author_id = (select auth.uid())
  and exists (
    select 1
    from public.rooms r
    where r.id = posts.room_id
      and public.is_staff_of_daycare(r.daycare_id)
  )
);

create policy post_children_select_own_daycare on public.post_children
for select to authenticated
using (
  exists (
    select 1
    from public.posts p
    join public.rooms r on r.id = p.room_id
    where p.id = post_children.post_id
      and public.is_staff_of_daycare(r.daycare_id)
  )
);

-- Solo el autor etiqueta niños de la sala del post.
create policy post_children_insert_own_post on public.post_children
for insert to authenticated
with check (
  exists (
    select 1
    from public.posts p
    join public.children c on c.id = post_children.child_id
    where p.id = post_children.post_id
      and p.author_id = (select auth.uid())
      and c.room_id = p.room_id
  )
);

create policy post_photos_select_own_daycare on public.post_photos
for select to authenticated
using (
  exists (
    select 1
    from public.posts p
    join public.rooms r on r.id = p.room_id
    where p.id = post_photos.post_id
      and public.is_staff_of_daycare(r.daycare_id)
  )
);

-- El autor solo adjunta objetos de su guardería y de su propio post.
create policy post_photos_insert_own_post on public.post_photos
for insert to authenticated
with check (
  exists (
    select 1
    from public.posts p
    join public.rooms r on r.id = p.room_id
    where p.id = post_photos.post_id
      and p.author_id = (select auth.uid())
      and post_photos.storage_path like
        r.daycare_id::text || '/' || p.id::text || '/%'
  )
);
```

Política nueva en `public.users` (el feed es compartido y muestra el nombre del autor):

```sql
-- El staff ve a los colegas de su guardería (no a los padres no vinculados).
-- Usa el helper SECURITY DEFINER para no recursar sobre users.
create policy users_select_staff_own_daycare on public.users
for select to authenticated
using (
  users.role in ('staff', 'admin')
  and public.is_staff_of_daycare(users.daycare_id)
);
```

Notas:

- No hay políticas de `UPDATE`/`DELETE` para posts, niños ni fotos: la edición y el borrado llegan en su propia spec. La RPC y la app solo insertan.
- Las políticas que consultan `posts` desde `post_children`/`post_photos` no recursan: `posts` no referencia esas tablas.
- `users_select_staff_own_daycare` se apoya en `public.is_staff_of_daycare()` (SECURITY DEFINER, SPEC 11) y en el rol de la fila destino; no consulta `users` desde una política de `users`.
- No hay políticas para `parent`: el feed del padre no existe todavía; por ahora un padre autenticado ve 0 publicaciones.

### RPC `public.create_post`

Inserción atómica de las tres tablas. Es `SECURITY INVOKER` para que las políticas sigan aplicando; las validaciones son explícitas para devolver errores legibles.

```sql
create or replace function public.create_post(
  p_id         uuid,
  p_room_id    uuid,
  p_type       public.post_type,
  p_body       text,
  p_child_ids  uuid[],
  p_photos     jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_author    uuid := (select auth.uid());
  v_daycare   uuid;
  v_child_ids uuid[] := coalesce(p_child_ids, '{}'::uuid[]);
  v_photos    jsonb  := coalesce(p_photos, '[]'::jsonb);
  v_prefix    text;
begin
  if v_author is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  if p_id is null or p_room_id is null or p_type is null then
    raise exception 'missing post, room or type' using errcode = '22023';
  end if;

  select r.daycare_id into v_daycare
  from public.rooms r
  where r.id = p_room_id;

  if v_daycare is null or not public.is_staff_of_daycare(v_daycare) then
    raise exception 'not staff of the room daycare' using errcode = '42501';
  end if;

  if p_body is null or length(btrim(p_body)) = 0 then
    raise exception 'empty body' using errcode = '22023';
  end if;

  if jsonb_typeof(v_photos) <> 'array' then
    raise exception 'photos must be an array' using errcode = '22023';
  end if;

  if jsonb_array_length(v_photos) > 4 then
    raise exception 'too many photos' using errcode = '22023';
  end if;

  if coalesce(array_length(v_child_ids, 1), 0) <> (
    select count(*) from public.children c where c.id = any(v_child_ids)
  ) then
    raise exception 'unknown child' using errcode = '22023';
  end if;

  if coalesce(array_length(v_child_ids, 1), 0) <> (
    select count(distinct child_id) from unnest(v_child_ids) as child_id
  ) then
    raise exception 'duplicate child' using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.children c
    where c.id = any(v_child_ids)
      and (c.room_id <> p_room_id or c.status <> 'active')
  ) then
    raise exception 'children must be active and in the room' using errcode = '22023';
  end if;

  if jsonb_array_length(v_photos) > 0 and exists (
    select 1
    from public.children c
    where c.id = any(v_child_ids)
      and not c.photo_consent
  ) then
    raise exception 'child without photo consent' using errcode = '22023';
  end if;

  v_prefix := v_daycare::text || '/' || p_id::text || '/';

  if exists (
    select 1
    from jsonb_array_elements(v_photos) as t(photo)
    where photo->>'path' is null
       or (photo->>'path') not like v_prefix || '%'
  ) then
    raise exception 'invalid photo path' using errcode = '22023';
  end if;

  insert into public.posts (id, author_id, room_id, type, body, published_at)
  values (p_id, v_author, p_room_id, p_type, btrim(p_body), now());

  if coalesce(array_length(v_child_ids, 1), 0) > 0 then
    insert into public.post_children (post_id, child_id)
    select p_id, child_id
    from unnest(v_child_ids) as child_id;
  end if;

  if jsonb_array_length(v_photos) > 0 then
    insert into public.post_photos (post_id, storage_path, width, height, position)
    select
      p_id,
      photo->>'path',
      nullif(photo->>'width', '')::integer,
      nullif(photo->>'height', '')::integer,
      (ord - 1)::integer
    from jsonb_array_elements(v_photos) with ordinality as t(photo, ord);
  end if;

  return p_id;
end;
$$;

comment on function public.create_post(uuid, uuid, public.post_type, text, uuid[], jsonb) is
  'Creates a post, its tagged children and its photos in one transaction. Runs as the caller (RLS applies).';

revoke all on function public.create_post(uuid, uuid, public.post_type, text, uuid[], jsonb)
  from public, anon;
grant execute on function public.create_post(uuid, uuid, public.post_type, text, uuid[], jsonb)
  to authenticated;
```

Notas:

- El path de cada foto se valida contra `{daycare_id}/{post_id}/`: el cliente no puede adjuntar objetos de otro post ni de otra guardería.
- La audiencia de "toda la sala" es `p_child_ids` vacío; no hay una columna extra.
- `photo_consent` solo se puede verificar con niños etiquetados. Un post a toda la sala con fotos no puede chequear a todos los niños de la sala; es una limitación aceptada (ver Risks).
- Cualquier excepción revierte las tres inserciones: no quedan posts a medias. Los archivos ya subidos los limpia la Server Action.

### Storage

Bucket privado, un objeto por foto:

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'post-photos',
  'post-photos',
  false,
  8388608,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;
```

Políticas (el primer segmento del path es el `daycare_id`):

```sql
create policy post_photos_objects_select on storage.objects
for select to authenticated
using (
  bucket_id = 'post-photos'
  and exists (
    select 1
    from public.users u
    where u.id = (select auth.uid())
      and u.role in ('staff', 'admin')
      and u.daycare_id::text = (storage.foldername(name))[1]
  )
);

create policy post_photos_objects_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'post-photos'
  and exists (
    select 1
    from public.users u
    where u.id = (select auth.uid())
      and u.role in ('staff', 'admin')
      and u.daycare_id::text = (storage.foldername(name))[1]
  )
);

create policy post_photos_objects_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'post-photos'
  and exists (
    select 1
    from public.users u
    where u.id = (select auth.uid())
      and u.role in ('staff', 'admin')
      and u.daycare_id::text = (storage.foldername(name))[1]
  )
);
```

Convención de path:

```text
{daycare_id}/{post_id}/{uuid}.jpg
```

- El cliente sube directo con la sesión del staff (`supabase.storage.from('post-photos').upload(...)`).
- `createSignedUrls(paths, 3600)` se llama desde el server con el cliente de sesión; la política de `SELECT` es la que autoriza la firma.
- No se usa `getPublicUrl()`: el bucket nunca es público.
- El `DELETE` existe para que la Server Action limpie archivos si la RPC falla.
- Comparar `daycare_id::text` contra el folder evita castear a `uuid` un path inválido (un cast roto en una política devuelve error, no `false`).

### Seeds

```sql
insert into public.posts (id, author_id, room_id, type, body, published_at) values
  (
    '55555555-5555-4555-8555-555555555501',
    '22222222-2222-4222-8222-222222222222',
    '33333333-3333-4333-8333-333333333301',
    'achievement',
    '¡Usó el orinal solito por primera vez! Estaba feliz de contárselo a todos. Un gran paso.',
    now() - interval '2 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555502',
    '22222222-2222-4222-8222-222222222222',
    '33333333-3333-4333-8333-333333333301',
    'activity',
    'Pintamos con témperas esta mañana. Mateo eligió el azul para todo y se concentró un montón mezclando colores.',
    now() - interval '7 hours'
  ),
  (
    '55555555-5555-4555-8555-555555555503',
    '22222222-2222-4222-8222-222222222222',
    '33333333-3333-4333-8333-333333333301',
    'announcement',
    'El viernes salimos al parque por la mañana. Recuerden mandar gorra y una botellita de agua.',
    now() - interval '9 hours'
  )
on conflict (id) do nothing;

insert into public.post_children (post_id, child_id) values
  (
    '55555555-5555-4555-8555-555555555501',
    '44444444-4444-4444-8444-444444444401'
  ),
  (
    '55555555-5555-4555-8555-555555555502',
    '44444444-4444-4444-8444-444444444401'
  )
on conflict do nothing;
```

- Autor: Caro (`22222222-…-222222222222`). Sala: Soles (`33333333-…-01`). Niño: Mateo (`44444444-…-01`).
- **Sin fotos**: no hay archivos reales en el bucket que firmar. El post de actividad se ve solo con texto; el placeholder queda para fotos cuya firma falle.
- Las horas son relativas al momento de aplicar la migración; el agrupado por día sigue funcionando.

### Tipos TypeScript

```ts
// lib/types/feed.ts
export type PostType =
  | "meal"
  | "nap"
  | "activity"
  | "achievement"
  | "mood"
  | "photo"
  | "announcement";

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
```

```ts
// lib/posts.ts (helpers puros, sin React)
export const POST_PHOTOS_BUCKET = "post-photos";
export const MAX_POST_PHOTOS = 4;
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024; // 8 MB
export const PHOTO_MAX_SIDE = 1600;
export const PHOTO_JPEG_QUALITY = 0.82;
export const SIGNED_URL_TTL_SECONDS = 3600;

// PostTypeMeta se conserva; su `value` pasa de ChipType a PostType y se
// agrega la entrada "mood" con los colores del mockup (#F9D2DE / #C56486).
export const POST_TYPES: readonly PostTypeMeta[];
export function joinFirstNames(kids: FeedKid[]): string;
export function postTitle(post: Pick<FeedPost, "kids">): string; // "Mateo y Sofía" | "Anuncio general"
export function postAlt(post: Pick<FeedPost, "kids">): string;   // "Foto de Mateo" | "Foto de la publicación"
export function recipientLabel(post: Pick<FeedPost, "kids" | "roomName">): string;
export function validateNewPost(
  values: NewPostFormValues,
  kids: ComposerKid[],
): NewPostFieldErrors;
export function formatPostTime(iso: string, timeZone: string): string; // "14:20"
export function dayKey(iso: string, timeZone: string): string;        // "2026-12-03"
export function dayLabel(iso: string, timeZone: string, now: Date): string;
export function groupPostsByDay(
  posts: FeedPost[],
  timeZone: string,
  now: Date,
): FeedPostGroup[];
```

Mensajes de error:

- `text` vacío → "Escribí una descripción".
- `roomId` vacío → "Elegí una sala".
- Más de 4 fotos → "Podés adjuntar hasta 4 fotos".
- Fotos con un niño sin consentimiento → "{nombre/s} no tiene/n consentimiento de fotos. Quitá las fotos o cambiá los destinatarios."
- Error de upload → "No pudimos subir las fotos. Intentá de nuevo."
- Error de la RPC → "No pudimos publicar. Intentá de nuevo."
- Imagen inválida o > 8 MB → "La imagen no es válida o supera los 8 MB."
- Formato no decodificable → "Ese formato de imagen no es compatible. Probá con JPG, PNG o WebP."
- Sin `daycareId` → "No pudimos identificar tu guardería. Recargá la página."

### Lectura en el server

```ts
// lib/posts-server.ts
export const getComposerData: () => Promise<ComposerData>; // cache()
export const getFeedPosts: () => Promise<FeedPost[]>;      // cache(), últimos 50
```

- `getComposerData()` lee `rooms(id, name)` y `children(id, full_name, photo_consent, rooms(id, name))` con `status = 'active'`, ordenado por nombre; arma `ComposerKid` con `avatarForId()`.
- `getFeedPosts()` consulta:

```ts
supabase
  .from("posts")
  .select(`
    id, author_id, type, body, published_at, room_id,
    users(full_name),
    rooms(name),
    post_children(children(id, full_name)),
    post_photos(storage_path, width, height, position)
  `)
  .order("published_at", { ascending: false })
  .limit(50);
```

- Junta todos los `storage_path`, llama `storage.from(POST_PHOTOS_BUCKET).createSignedUrls(paths, SIGNED_URL_TTL_SECONDS)` y arma un `Map<path, signedUrl>`. Un path sin firma queda con `url: null` y la card usa `PhotoPlaceholder`.
- Normaliza los embeds (objeto o array) igual que `lib/kids.ts`; ordena `photos` por `position`.
- Si el embed `users` viniera `null` (autor fuera del alcance de RLS), `authorName` cae a `"el equipo"` y la meta queda `por el equipo` en vez de romper la card.
- `lib/types/auth.ts` suma `id`, `daycareId` y `timezone`; `getCurrentProfile()` los lee de `claims.sub`, `users.daycare_id` y `daycares(name, timezone)`.

### Server Action

```ts
// lib/posts-actions.ts
"use server";

export type CreatePostInput = {
  postId: string; // uuid generado en el browser
  roomId: string;
  type: PostType;
  body: string;
  childIds: string[];
  photos: { path: string; width: number | null; height: number | null }[];
};

export type CreatePostResult =
  | { status: "success" }
  | { status: "error"; errors: NewPostFieldErrors; formError?: string };

export async function createPost(input: CreatePostInput): Promise<CreatePostResult>;
```

Pasos de `createPost`:

1. `getCurrentProfile()` (sesión validada con `getClaims()`). Si el rol no es `staff`/`admin` o falta `daycareId`, devolver error de formulario.
2. `getComposerData()` (cacheado) y validar: sala existente, `type` en `POST_TYPES`, `body` no vacío, `childIds` todos de esa sala y activos, ≤4 fotos, `postId` con formato UUID y cada `path` con prefijo `{daycareId}/{postId}/`.
3. Si hay fotos y algún niño seleccionado tiene `photo_consent = false`, devolver `errors.photos` con los nombres, sin llamar a la RPC.
4. Llamar `supabase.rpc("create_post", { p_id, p_room_id, p_type, p_body, p_child_ids, p_photos })` con el cliente de sesión.
5. Cualquier error después de recibir los paths (validación del paso 2, consentimiento del paso 3 o fallo de la RPC) borra los objetos subidos con `storage.from(POST_PHOTOS_BUCKET).remove(paths)` antes de devolver el error. Si el borrado también falla, se registra en el server y se documenta como huérfano. El cliente ya validó todo antes de subir, así que este camino es la defensa del server.
6. `revalidatePath("/")` y devolver `success`.

Los archivos **no** pasan por la Server Action: el browser los sube antes. El body de la action es chico y no choca con el límite de 1 MB.

### Subida y reencode (browser)

```ts
// lib/post-images.ts (browser-only; nunca se importa desde el server)
export type PreparedPhoto = {
  file: File;
  previewUrl: string;
  width: number;
  height: number;
};

export async function preparePostPhoto(file: File): Promise<PreparedPhoto>;
export async function uploadPostPhoto(
  supabase: SupabaseClient,
  daycareId: string,
  postId: string,
  photo: PreparedPhoto,
): Promise<{ path: string; width: number; height: number }>;
```

- `preparePostPhoto` valida `image/*` y ≤ 8 MB, decodifica con `createImageBitmap(file, { imageOrientation: "from-image" })` (fallback a `<img>` + object URL), escala el lado mayor a 1600 px sin agrandar, pinta fondo blanco (transparencias), exporta JPEG 0.82 con `canvas.toBlob` y devuelve un `File` nuevo. Así se eliminan EXIF/GPS y se normaliza el tamaño.
- `uploadPostPhoto` usa `path = ${daycareId}/${postId}/${crypto.randomUUID()}.jpg`, `contentType: "image/jpeg"`, `upsert: false`, y devuelve el path y las dimensiones.
- Si un archivo no se puede decodificar (típico HEIC fuera de Safari), se descarta con el mensaje de formato no compatible.

### UI

**`CreatePostDialog`** (card de 580 px, header sticky igual a SPEC 06):

- Nueva sección **SALA** sobre PARA: `SelectField` con las salas de `ComposerData`, default `Soles` si existe (si no, la primera). Al cambiar de sala se recalculan los chips y se selecciona el primer niño de la sala (o "Toda la sala" si no hay niños).
- PARA: chips de los niños de la sala elegida (avatar pastel + primer nombre) + "Toda la sala {sala}". Multi-selección; "Toda la sala" es exclusiva y no se puede quedar sin destinatario.
- TIPO: las 7 pills de `POST_TYPES` (incluye Ánimo). Comida arranca seleccionada.
- DESCRIPCIÓN: textarea obligatorio con el placeholder actual.
- FOTOS: hasta 4 tiles de 96 px. Al elegir una imagen se muestra "Preparando…" mientras se reencodea; el tile usa el preview del JPEG final. X para quitar y revocar el object URL. El input acepta `image/*` y valida tamaño/formato. Si un niño seleccionado no tiene consentimiento y hay fotos, se muestra el aviso bajo FOTOS y se bloquea el submit.
- Publicar: valida, sube las fotos en paralelo, llama `createPost`, cierra, muestra el toast "Publicación creada" y hace `router.refresh()`. Mientras publica, el botón dice "Publicando…" y se bloquean submit, Cancelar, el X de cada foto, Esc y backdrop (`dismissible={!isPublishing}`); no se puede abandonar a mitad del upload.
- Al reabrir, el form se remonta en estado inicial (sala Soles, primer niño, Comida, sin fotos), igual que SPEC 06.
- Si `composer` es `null` (fallback del layout), muestra un estado "Cargando…" y no permite publicar.

**`FeedContent`** (server component):

- Recibe `groups: FeedPostGroup[]` y `currentUserId`.
- Por cada grupo: `<SectionLabel>{label}</SectionLabel>` y sus `PostCard`.
- Sin posts: card "Todavía no hay publicaciones".

**`PostCard`**:

- Título/avatar: primer niño etiquetado (o "Anuncio general" + megáfono si `kids` está vacío).
- Meta: `{hora} · {publicado por vos | por <authorName>}`.
- `Para:` `familia de Mateo` / `familias de Mateo y Sofía` / `toda la sala Soles`.
- Chip del tipo.
- Primera foto por `position`: `<img>` con la signed URL o `PhotoPlaceholder` si falló. El link a `/fotos/[id]` **se mantiene** (404 aceptado).
- Likes y comentarios: 0.
- El link "Editar" **se mantiene** apuntando a `/crear-publicacion` (404 aceptado).

**Header de `/`**:

- Eyebrow: nombre real del daycare en mayúsculas (`GUARDERÍA SALA SOLES`).
- Título: `Buenas, {primer nombre}`.
- Subtítulo: `{n} niños · {fecha}` con la cantidad real de niños activos de la guardería y la fecha en la timezone del daycare.

## Implementation plan

Cada migración se aplica con `apply_migration` (MCP), se lee la versión con `list_migrations` y recién entonces se crea el archivo local, igual que SPEC 07/08/10/11. Para iterar se usa `execute_sql` dentro de `begin/rollback`. Antes de aplicar se confirma con el usuario.

1. **Migración `create_post_type_enum`**: el enum con los 7 valores. Test: `pg_enum` los devuelve en orden.
2. **Migración `create_posts_tables`**: las 3 tablas, constraints, índices, trigger y RLS. Test: `posts` sin `room_id` falla; `body` vacío falla; `post_children` duplicado falla (`23505`); `post_photos` con path repetido falla; borrar un post cascadea niños y fotos; borrar un niño cascadea su fila de `post_children`; `relrowsecurity = true` en las tres.
3. **Migración `add_posts_rls`**: 6 políticas + `users_select_staff_own_daycare`. Tests con `begin/rollback`, `set local role authenticated` y `set local request.jwt.claims`:
   - Caro ve los posts de su guardería y 0 de otra (usar un daycare/sala de prueba temporal).
   - Caro inserta un post con `author_id = auth.uid()` en Soles → 1 fila; con `author_id` ajeno → 0; en una sala de otra guardería → 0.
   - Caro etiqueta a Mateo en un post de Soles → 1 fila; un niño de Lunas → 0; un post ajeno → 0.
   - Caro adjunta una foto con path `{daycare}/…` → 1 fila; un path de otra guardería → 0.
   - Caro ve a los colegas staff de su guardería; no ve a un `parent` no vinculado.
   - Un `parent` ve 0 posts, 0 `post_children` y 0 `post_photos`; `anon` también.
4. **Migración `create_create_post_function`**: la RPC y grants. Tests:
   - Caro crea un post con 2 niños y 2 fotos → 1 post, 2 `post_children`, 2 `post_photos` con `position` 0 y 1.
   - Body vacío, >4 fotos, niño de otra sala, niño `archived`, niño con `photo_consent = false` y path con prefijo ajeno → error y **0 filas nuevas**.
   - Un usuario sin sesión o de otra guardería → `42501` y 0 filas.
   - `EXECUTE` solo para `authenticated`.
5. **Migración `create_post_photos_bucket`**: bucket + 3 políticas. Test: `storage.buckets` tiene `post-photos` con `public = false`, 8 MB y los mime types; `pg_policies` lista las 3.
6. **Migración `seed_posts`**: 3 posts y 2 `post_children`. Test: idempotente (`on conflict`), autor/sala correctos, 0 fotos.
7. **Tipos y helpers**: `lib/types/feed.ts` + `lib/posts.ts` (con `mood`, formateo y agrupado). Test: `groupPostsByDay` con hoy/ayer/fecha; `postTitle` y `recipientLabel` con 0/1/2 niños.
8. **Server reads**: `lib/posts-server.ts`, `AuthProfile`/`getCurrentProfile`, export de `avatarForId`. Test: con un post y una foto, `getFeedPosts` devuelve la signed URL y el autor; sin posts, `[]`; `getComposerData` devuelve 3 salas y 8 niños.
9. **Imágenes y action**: `lib/post-images.ts` + `lib/posts-actions.ts`. Test manual: reencode de un JPEG grande, upload, RPC; fallo de RPC limpia el objeto.
10. **Modal**: `CreatePostDialog` con selector de sala, chips reales, fotos, consentimiento, estados y errores.
11. **Feed y home**: `FeedContent`, `PostCard`, `app/page.tsx`, header real y `<Suspense>`.
12. **Layout y limpieza**: `AppLayout`/`StaffLayout` pasan `composer` y `daycareId`; `FeedProvider` pierde `posts`; `Chip` usa `PostType`; se borran `lib/mocks/feed.ts` y `lib/mocks/kids.ts`.
13. **Docs**: `supabase/README.md` y `AGENTS.md` (estado, Supabase, numeración: la próxima spec es la 13).
14. **Verificación**: Playwright MCP en `.playwright-mcp/` (desktop y 375 px) contra `crear-publicacion.dc.html` y `feed.dc.html`; `npm run build`; `npx eslint app components lib`; `get_advisors` (security/performance) sin hallazgos nuevos.

## Acceptance criteria

- [ ] `list_migrations` muestra las 6 migraciones nuevas (`create_post_type_enum`, `create_posts_tables`, `add_posts_rls`, `create_create_post_function`, `create_post_photos_bucket`, `seed_posts`) y los archivos locales usan la versión devuelta por el server.
- [ ] `public.post_type` tiene exactamente `meal`, `nap`, `activity`, `achievement`, `mood`, `photo`, `announcement`.
- [ ] `public.posts` existe con `room_id NOT NULL`, `author_id`, `type`, `body` no vacío, `published_at`, `created_at`, `updated_at` y el trigger `posts_set_updated_at`.
- [ ] `public.post_children` tiene PK `(post_id, child_id)`, FKs con `ON DELETE CASCADE` e índice por `child_id`.
- [ ] `public.post_photos` tiene `storage_path` unique, `position >= 0`, `width/height` positivos, FK con cascade e índice `(post_id, position)`.
- [ ] Las tres tablas tienen RLS activo y `pg_policies` lista las 7 políticas nuevas de tablas (`posts_select_own_daycare`, `posts_insert_own_daycare`, `post_children_select_own_daycare`, `post_children_insert_own_post`, `post_photos_select_own_daycare`, `post_photos_insert_own_post`, `users_select_staff_own_daycare`).
- [ ] `create_post` es `SECURITY INVOKER`, tiene `search_path = ''`, no es ejecutable por `public`/`anon` y sí por `authenticated`.
- [ ] Caro crea un post con niños y fotos en una sola llamada: 1 post, N `post_children`, N `post_photos` con `position` correlativo.
- [ ] La RPC rechaza body vacío, más de 4 fotos, niño de otra sala/archivado, niño sin `photo_consent` y path de foto con prefijo ajeno, sin dejar filas.
- [ ] Un usuario de otra guardería o sin sesión no puede leer ni crear posts, niños etiquetados ni fotos.
- [ ] Un `parent` autenticado ve 0 posts (el feed del padre todavía no existe).
- [ ] El bucket `post-photos` es privado, limita a 8 MB y a `image/jpeg|png|webp`; `pg_policies` lista las 3 políticas de `storage.objects`.
- [ ] Subir como Caro un objeto en `{daycare_id}/{post_id}/…` funciona y `createSignedUrls` devuelve una URL que carga la imagen; un path de otra guardería falla.
- [ ] Los seeds crean 3 posts de Caro en Soles: dos con Mateo y uno sin niños; 0 fotos; son idempotentes.
- [ ] `/` muestra el header con el nombre real (`Buenas, Caro`), la cantidad real de niños (8), la fecha real y el nombre del daycare; no queda ningún dato de `lib/mocks/feed.ts`.
- [ ] El feed agrupa por día: `HOY` para los posts de hoy, `AYER` para los de ayer y `12 NOV` (formato) para los anteriores, en la timezone del daycare.
- [ ] Cada card muestra la hora local, el nombre del autor real (`publicado por vos` en los propios, `por <staff>` en los ajenos), el chip del tipo y 0 likes/0 comentarios.
- [ ] Un post de Mateo muestra título/avatar de Mateo y `Para: familia de Mateo`; uno de Mateo y Sofía muestra `Mateo y Sofía` y `Para: familias de Mateo y Sofía`.
- [ ] Un post a toda la sala muestra megáfono, `Anuncio general` y `Para: toda la sala Soles`.
- [ ] El modal muestra las 3 salas y arranca en Soles con Mateo seleccionado y Comida; al cambiar a Lunas los chips pasan a Tomás y Emma y la selección se resetea; "Toda la sala" es exclusiva.
- [ ] Publicar solo texto persiste en `public.posts`, cierra el modal, muestra "Publicación creada" y el post aparece primero sin recargar; recargar lo mantiene.
- [ ] Publicar con 1 foto sube un JPEG de lado mayor ≤ 1600 px a `{daycare_id}/{post_id}/…`, inserta la fila en `post_photos` y la card muestra la imagen firmada.
- [ ] Publicar con 4 fotos crea 4 filas con `position` 0–3; la card muestra solo la primera.
- [ ] Una quinta foto se rechaza; una imagen de más de 8 MB o que no es imagen también.
- [ ] Con un niño etiquetado sin `photo_consent` y fotos, el submit se bloquea con el aviso y la RPC también rechaza la llamada directa.
- [ ] Si falla el upload, no se crea el post y no quedan objetos en el bucket; si falla la RPC después del upload, la action borra los objetos y el formulario sigue abierto.
- [ ] Un post sin fotos es válido; un post sin descripción no.
- [ ] Las signed URLs expiran a la hora; recargar vuelve a firmar y las imágenes cargan. Una firma fallida cae a `PhotoPlaceholder` sin romper la card.
- [ ] El feed muestra como máximo 50 posts; sin posts muestra el estado vacío.
- [ ] El link "Editar" y el link de la foto siguen apuntando a rutas inexistentes (404 aceptado y documentado).
- [ ] No se agregaron dependencias nuevas ni secretos `NEXT_PUBLIC_`; el bucket se sirve solo con URLs firmadas.
- [ ] `npm run build` y `npx eslint app components lib` pasan; `get_advisors` no agrega WARN/ERROR nuevos (salvo los `SECURITY DEFINER` esperados de SPEC 11).
- [ ] `AGENTS.md` y `supabase/README.md` reflejan posts, storage, seeds y la numeración (próxima spec: 13).

## Decisions

- **Sí:** feed real con 3 seeds y sin mocks — decisión del usuario. Guardar sin leer del feed habría hecho desaparecer los posts al recargar.
- **Sí:** el título/avatar de la card es el niño (o megáfono) y el autor real va en la meta — decisión del usuario. Mantiene el mockup y agrega la verdad del feed compartido.
- **Sí:** selector de sala en el modal, default Soles — decisión del usuario. La base tiene 3 salas y el mockup asumía una.
- **Sí:** el tipo es independiente de la audiencia; "Toda la sala" muestra megáfono y guarda el chip elegido — decisión del usuario. Se agrega `mood` al enum.
- **Sí:** hasta 4 fotos, 8 MB c/u, reencode a JPEG 1600 px en el browser — decisión del usuario. Elimina EXIF/GPS y normaliza el peso.
- **Sí:** bucket privado + signed URLs de 1 h — decisión del usuario. Son fotos de menores y no pueden quedar en URLs públicas.
- **Sí:** subida directa browser → Storage — decisión del usuario. Evita el límite de 1 MB de Server Actions y el de request de Vercel.
- **Sí:** historial agrupado por día (`HOY`/`AYER`/fecha), últimos 50 — decisión del usuario. No se pierde la historia al día siguiente.
- **Sí:** seeds sin fotos — decisión del usuario. No hay archivos reales que firmar y no se suben binarios al repo.
- **Sí:** likes/comments en 0 — decisión del usuario. `reactions` y `comments` van en su spec.
- **Sí:** se mantiene el link "Editar" con su 404 — decisión del usuario; queda como deuda explícita.
- **Sí:** se mantiene el link de la foto a `/fotos/[id]` con su 404 — decisión del usuario; queda como deuda explícita.
- **Sí:** el feed de staff muestra todos los posts del daycare — decisión del usuario. Es un feed de equipo; la meta identifica al autor.
- **Sí:** `room_id NOT NULL` en vez de nullable + `daycare_id` — decisión del usuario. Simplifica RLS y el modelo; un post cruzando salas requiere otra migración.
- **Sí:** header con datos reales — decisión del usuario. El mock de 12 niños y fecha fija no podía convivir con un feed real.
- **Sí:** RPC atómica `SECURITY INVOKER` — decisión del usuario. Evita posts a medias y mantiene las políticas como frontera.
- **Sí:** alt automático (`Foto de Mateo` / `Foto de la publicación`) — decisión del usuario; no agrega UI.
- **Sí:** bloquear fotos si un niño etiquetado no tiene `photo_consent` — decisión del usuario. La fila ya existía y no se usaba.
- **Sí:** política `users_select_staff_own_daycare` — necesaria para mostrar el nombre del autor de otro staff; reutiliza el helper `SECURITY DEFINER` para no recursar.
- **No:** `reactions`/`comments`, edición, borrado, galería, `/fotos/[id]`, `/publicaciones/[id]`.
- **No:** feed del padre ni políticas de lectura para `parent`.
- **No:** notificaciones, borradores/programación, paginación, búsqueda, cron de huérfanos.
- **No:** conversión HEIC con librería, tipos generados ni cambios a `07-DB-Schema`.

## Risks

| Riesgo                                                                 | Mitigación                                                                                                                                 |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Archivos huérfanos si el browser muere entre el upload y la action     | La action borra los paths ante cualquier error; el prefijo por `post_id` permite una limpieza futura. No hay cron en esta spec.            |
| La RPC falla después del upload                                        | La action ejecuta `storage.remove(paths)` con la sesión del staff (política de DELETE) y deja el formulario abierto.                        |
| Signed URLs de 1 h                                                    | Las imágenes ya cargadas no se descargan al expirar; un refresh vuelve a firmar. Si una firma falla, la card usa `PhotoPlaceholder`.       |
| Bucket privado: sin CDN ni caché de imágenes                          | Adecuado para el volumen de la demo; si hace falta, se evalúa un route handler con caché en otra spec.                                      |
| Fotos de "toda la sala" no pueden verificar `photo_consent` niño por niño | Aceptado y documentado: solo se valida con niños etiquetados. La spec de consentimientos puede endurecerlo.                                |
| HEIC en navegadores que no lo decodifican                              | Se muestra "Formato no soportado" y no se sube; no se agrega una librería sin pedir permiso.                                                |
| `createImageBitmap` con orientación EXIF                               | Se usa `imageOrientation: "from-image"` y un fallback con `<img>`; el canvas elimina el EXIF en cualquier caso.                              |
| La política de storage compara `daycare_id::text` con el folder         | Evita castear a `uuid` un path inválido; se verifica con uploads reales como Caro y con `pg_policies`.                                      |
| El staff ve nombres de colegas de su guardería                         | La política limita a `role in ('staff','admin')` y a la misma guardería; no expone padres no vinculados.                                    |
| La RPC con `uuid[]` desde PostgREST                                    | PostgREST acepta arrays JSON para parámetros `uuid[]`; el paso 4 lo prueba con 2 niños. Si fallara, se cambia a `jsonb` en la misma iteración. |
| `router.refresh()` puede tardar y el post no aparece instantáneo       | El modal se cierra y el toast confirma; el feed se revalida en el server. Es una latencia de RSC, no una pérdida de datos.                  |
| Seeds con horas relativas al momento de aplicar                       | El agrupado por día los ubica correctamente; con el correr de los días pasan a `AYER`/fecha.                                                |
| El feed no muestra posts de padres ni notificaciones                   | Fuera de alcance; las políticas de `parent` y `/familia/feed` van en su propia spec.                                                        |
| `title` queda sin uso                                                  | Se conserva del diccionario para edición futura; la UI deriva el título.                                                                    |
| Borrar un usuario o una sala con posts falla por las FKs               | No hay UI de borrado; las FKs protegen la historia. Se documenta.                                                                            |

## What is **not** in this spec

- `/familia/feed`, el feed del padre, `/publicaciones/[id]`, `/fotos/[id]` y cualquier política de lectura para `parent`.
- `reactions` y `comments`; los contadores quedan en 0.
- Edición, borrado, borradores, programación, paginación y búsqueda de publicaciones.
- Galería de fotos y visualización de más de la primera foto.
- Notificaciones a la familia al publicar.
- Conversión de HEIC con una librería externa.
- Limpieza programada de archivos huérfanos.
- UI de consentimiento de fotos en `/kids`.
- Cambios a `07-DB-Schema`, tipos generados y ABM de usuarios.
- El arreglo de los links 404 de "Editar" y de la foto.

Cada uno de esos puntos, si llega, va en su propia spec.
