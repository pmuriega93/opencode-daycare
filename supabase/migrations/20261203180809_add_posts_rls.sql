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

-- El staff ve a los colegas de su guardería (no a los padres no vinculados).
-- Usa el helper SECURITY DEFINER para no recursar sobre users.
create policy users_select_staff_own_daycare on public.users
for select to authenticated
using (
  users.role in ('staff', 'admin')
  and public.is_staff_of_daycare(users.daycare_id)
);
