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
