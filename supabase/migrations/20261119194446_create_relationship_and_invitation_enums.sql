create type public.relationship_type as enum ('mother', 'father', 'guardian');

comment on type public.relationship_type is
  'Relationship of a guardian to a child. UI labels: mother = Mamá, father = Papá, guardian = Tutor/a.';

create type public.invitation_status as enum ('pending', 'accepted', 'expired', 'cancelled');

comment on type public.invitation_status is
  'Invitation lifecycle. pending = code sent and unused; accepted = account created and child linked; expired = past expires_at; cancelled = revoked by staff.';
