create table public.parent_children (
  id           uuid                     not null primary key default gen_random_uuid(),
  parent_id    uuid                     not null references public.users (id) on delete cascade,
  child_id     uuid                     not null references public.children (id) on delete cascade,
  relationship public.relationship_type not null,
  created_at   timestamptz              not null default now(),
  constraint parent_children_parent_id_child_id_key unique (parent_id, child_id)
);

comment on table public.parent_children is
  'Link between a parent profile (users.role = parent) and a child, with the relationship type.';

create index parent_children_child_id_idx on public.parent_children (child_id);

alter table public.parent_children enable row level security;
