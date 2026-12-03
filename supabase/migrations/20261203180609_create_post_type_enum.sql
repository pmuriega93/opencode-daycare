create type public.post_type as enum (
  'meal',
  'nap',
  'activity',
  'achievement',
  'mood',
  'photo',
  'announcement'
);

comment on type public.post_type is
  'Post kind. UI labels: meal = Comida, nap = Siesta, activity = Actividad, achievement = Logro, mood = Ánimo, photo = Foto, announcement = Anuncio.';
