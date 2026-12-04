do $$
declare
  v_parent_id uuid := '55555555-5555-4555-8555-555555555501';
  v_child_id  uuid := '44444444-4444-4444-8444-444444444401';
  v_email     text := 'lucia.fernandez@gmail.com';
  v_full_name text := 'Lucía Fernández';
  v_daycare   uuid := '11111111-1111-4111-8111-111111111111';
begin
  -- Si el email ya existe, se reutiliza su id para no chocar con el unique.
  select id into v_parent_id from auth.users where email = v_email;

  if v_parent_id is null then
    v_parent_id := '55555555-5555-4555-8555-555555555501';

    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      '00000000-0000-0000-0000-000000000000',
      v_parent_id,
      'authenticated',
      'authenticated',
      v_email,
      extensions.crypt('opendaycare123', extensions.gen_salt('bf')),
      now(),
      jsonb_build_object(
        'provider', 'email',
        'providers', jsonb_build_array('email'),
        'role', 'parent',
        'daycare_id', v_daycare,
        'full_name', v_full_name
      ),
      jsonb_build_object('full_name', v_full_name),
      now(), now(),
      '', '', '', ''
    );
  end if;

  if not exists (
    select 1 from auth.identities
    where user_id = v_parent_id and provider = 'email'
  ) then
    insert into auth.identities (
      id, user_id, provider_id, provider, identity_data,
      last_sign_in_at, created_at, updated_at
    ) values (
      gen_random_uuid(),
      v_parent_id,
      v_parent_id::text,
      'email',
      jsonb_build_object(
        'sub', v_parent_id::text,
        'email', v_email,
        'email_verified', true,
        'phone_verified', false
      ),
      now(), now(), now()
    );
  end if;

  -- Idempotente y reparable: corrige un perfil creado a medias por otra vía.
  insert into public.users (id, daycare_id, role, status, full_name)
  values (v_parent_id, v_daycare, 'parent', 'active', v_full_name)
  on conflict (id) do update
    set role       = excluded.role,
        status     = excluded.status,
        daycare_id = excluded.daycare_id,
        full_name  = excluded.full_name;

  insert into public.parent_children (parent_id, child_id, relationship)
  values (v_parent_id, v_child_id, 'mother')
  on conflict (parent_id, child_id) do nothing;
end
$$;
