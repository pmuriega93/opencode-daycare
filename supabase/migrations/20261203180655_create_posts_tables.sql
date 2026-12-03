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

create table public.post_children (
  post_id  uuid not null references public.posts (id) on delete cascade,
  child_id uuid not null references public.children (id) on delete cascade,
  primary key (post_id, child_id)
);

comment on table public.post_children is
  'Children tagged in a post. The parent feed will filter by this table; an empty set means a room-wide announcement.';

create index post_children_child_id_idx on public.post_children (child_id);

alter table public.post_children enable row level security;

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
