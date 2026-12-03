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
