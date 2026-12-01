create table public.invitations (
  id           uuid                     not null primary key default gen_random_uuid(),
  child_id     uuid                     not null references public.children (id) on delete cascade,
  invited_by   uuid                     not null references public.users (id) on delete cascade,
  full_name    text                     not null,
  email        text                     not null,
  relationship public.relationship_type not null,
  code         text                     not null,
  status       public.invitation_status not null default 'pending',
  expires_at   timestamptz              not null,
  accepted_at  timestamptz,
  created_at   timestamptz              not null default now(),
  updated_at   timestamptz              not null default now(),
  constraint invitations_full_name_not_blank check (length(btrim(full_name)) > 0),
  constraint invitations_email_normalized
    check (email = lower(btrim(email)) and position('@' in email) > 1),
  constraint invitations_code_format check (code ~ '^[A-Z0-9]{5}$'),
  constraint invitations_code_key unique (code),
  constraint invitations_accepted_at_matches_status
    check ((status = 'accepted') = (accepted_at is not null))
);

comment on table public.invitations is
  'Pending link between a child and an email that has no account yet. The code is sent by email and consumed once.';

create unique index invitations_pending_email_key
  on public.invitations (child_id, lower(email))
  where status = 'pending';

create index invitations_child_id_idx on public.invitations (child_id);

create trigger invitations_set_updated_at
before update on public.invitations
for each row
execute function public.set_updated_at();

alter table public.invitations enable row level security;
