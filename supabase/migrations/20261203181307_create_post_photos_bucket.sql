insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'post-photos',
  'post-photos',
  false,
  8388608,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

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
