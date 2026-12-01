create or replace function public.is_staff_of_daycare(target_daycare_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.users u
    where u.id = (select auth.uid())
      and u.role in ('staff', 'admin')
      and u.daycare_id = target_daycare_id
  );
$$;

create or replace function public.is_parent_of_child(target_child_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.parent_children pc
    where pc.child_id = target_child_id
      and pc.parent_id = (select auth.uid())
  );
$$;

create or replace function public.is_linked_parent_in_my_daycare(target_parent_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.parent_children pc
    join public.children c on c.id = pc.child_id
    join public.rooms r on r.id = c.room_id
    join public.users me on me.id = (select auth.uid())
    where pc.parent_id = target_parent_id
      and me.role in ('staff', 'admin')
      and me.daycare_id = r.daycare_id
  );
$$;

revoke all on function public.is_staff_of_daycare(uuid) from public, anon;
revoke all on function public.is_parent_of_child(uuid) from public, anon;
revoke all on function public.is_linked_parent_in_my_daycare(uuid) from public, anon;
grant execute on function public.is_staff_of_daycare(uuid) to authenticated;
grant execute on function public.is_parent_of_child(uuid) to authenticated;
grant execute on function public.is_linked_parent_in_my_daycare(uuid) to authenticated;

-- El padre ve sus propios vínculos.
create policy parent_children_select_own on public.parent_children
for select to authenticated
using (parent_id = (select auth.uid()));

-- El staff ve los vínculos de los niños de su guardería.
create policy parent_children_select_own_daycare on public.parent_children
for select to authenticated
using (
  exists (
    select 1
    from public.children c
    join public.rooms r on r.id = c.room_id
    where c.id = parent_children.child_id
      and public.is_staff_of_daycare(r.daycare_id)
  )
);

-- El staff ve las invitaciones de su guardería.
create policy invitations_select_own_daycare on public.invitations
for select to authenticated
using (
  exists (
    select 1
    from public.children c
    join public.rooms r on r.id = c.room_id
    where c.id = invitations.child_id
      and public.is_staff_of_daycare(r.daycare_id)
  )
);

-- El staff invita a nombre propio y solo para niños de su guardería.
create policy invitations_insert_own_daycare on public.invitations
for insert to authenticated
with check (
  invited_by = (select auth.uid())
  and exists (
    select 1
    from public.children c
    join public.rooms r on r.id = c.room_id
    where c.id = invitations.child_id
      and public.is_staff_of_daycare(r.daycare_id)
  )
);

-- El staff marca vencidas (y a futuro cancela) invitaciones de su guardería.
create policy invitations_update_own_daycare on public.invitations
for update to authenticated
using (
  exists (
    select 1
    from public.children c
    join public.rooms r on r.id = c.room_id
    where c.id = invitations.child_id
      and public.is_staff_of_daycare(r.daycare_id)
  )
)
with check (
  exists (
    select 1
    from public.children c
    join public.rooms r on r.id = c.room_id
    where c.id = invitations.child_id
      and public.is_staff_of_daycare(r.daycare_id)
  )
);

-- Solo pendientes: es el rollback cuando Resend falla.
create policy invitations_delete_own_daycare on public.invitations
for delete to authenticated
using (
  status = 'pending'
  and exists (
    select 1
    from public.children c
    join public.rooms r on r.id = c.room_id
    where c.id = invitations.child_id
      and public.is_staff_of_daycare(r.daycare_id)
  )
);

-- El staff ve el perfil de los padres vinculados a niños de su guardería.
create policy users_select_linked_parents on public.users
for select to authenticated
using (public.is_linked_parent_in_my_daycare(users.id));

-- El padre ve a sus hijos.
create policy children_select_linked_parent on public.children
for select to authenticated
using (public.is_parent_of_child(children.id));
