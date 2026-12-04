# Supabase — migraciones

Este proyecto usa **migraciones SQL imperativas** versionadas en `supabase/migrations/`. El SQL se escribe en el repo y se aplica al proyecto remoto (`bsrjfdacxfiypvqfhhda`) por MCP. No hay stack local: no se usa Docker ni `supabase start`.

## Estado

- `public.daycares` es la primera tabla del schema (SPEC 07). Tiene RLS activo y la política `daycares_select_own`: cada usuario autenticado ve solo su guardería; `anon` no ve filas y `service_role` sigue operando.
- `public.users` es el perfil de dominio 1:1 con `auth.users` (SPEC 08). Tiene RLS activo con `users_select_own` y `users_update_own`; no hay políticas de `INSERT`/`DELETE` (las filas nacen del trigger y mueren con el `ON DELETE CASCADE` de `auth.users`).
- `public.rooms` son las salas (SPEC 10): `id`, `daycare_id` (FK a `daycares`, `ON DELETE CASCADE`), `name` (no vacío y unique por guardería), timestamps con trigger `set_updated_at`. RLS activo.
- `public.children` son los niños (SPEC 10): `room_id` **`NOT NULL`** (FK a `rooms`, sin cascada), `full_name` no vacío, `birth_date`, `enrolled_at` (default `current_date`), `medical_notes`, `allergy_tags text[]` (default `{}`, tags en inglés), `photo_consent` (default `true`) y `status` (enum `public.child_status`, default `active`). No hay `daycare_id`: la guardería se deduce de la sala. No hay `DELETE`: se archiva con `status = 'archived'`.
- **Políticas de `rooms`/`children` (SPEC 10)**: `rooms_select/insert/update_own_daycare` y `children_select/insert/update_own_daycare`, solo para `staff`/`admin` de la misma guardería (subselect a `public.users` con `(select auth.uid())`). SPEC 11 agrega `children_select_linked_parent`, con la que un `parent` ve solo sus hijos. `anon` no ve filas; `service_role` sigue operando.
- **Seeds de SPEC 10**: 3 salas (`Soles` `3333…01`, `Lunas` `3333…02`, `Estrellas` `3333…03`) y 8 niños (`4444…01`–`4444…08`) repartidos 4/2/2. Mismo patrón idempotente (`on conflict (id) do nothing`) que los seeds de SPEC 07/08.
- **`public.parent_children` (SPEC 11)**: vínculo entre un perfil `parent` y un niño (`parent_id` FK a `users`, `child_id` FK a `children`, ambas `ON DELETE CASCADE`) y `relationship` (enum `public.relationship_type`). Unique `(parent_id, child_id)`, índice por `child_id` y RLS activo. No tiene `updated_at`: el vínculo es inmutable. Sin policies de `INSERT`/`UPDATE`/`DELETE`: lo crea la activación desde el server con la secret key.
- **`public.invitations` (SPEC 11)**: invitación pendiente a un email sin cuenta (`child_id`, `invited_by`, `full_name`, `email` normalizado, `relationship`, `code` único de 5 caracteres `A-Z0-9`, `status` enum `public.invitation_status`, `expires_at`, `accepted_at`, timestamps con trigger `set_updated_at`). `accepted_at` es obligatorio si y solo si `status = 'accepted'`. El índice único parcial `invitations_pending_email_key` bloquea dos pendientes del mismo `(child_id, lower(email))`; al marcar `expired` la primera, la segunda entra. RLS activo.
- **Helpers `SECURITY DEFINER` (SPEC 11)**: `is_staff_of_daycare(uuid)`, `is_parent_of_child(uuid)` e `is_linked_parent_in_my_daycare(uuid)` evitan la recursión de RLS al cruzar `users`, `children` y `parent_children`. `stable`, `search_path = ''`, sin ejecución para `public`/`anon` y con `EXECUTE` para `authenticated` (las políticas se evalúan con ese rol).
- **Políticas de SPEC 11**: `parent_children_select_own`, `parent_children_select_own_daycare`, `invitations_select/insert/update/delete_own_daycare`, `users_select_linked_parents` y `children_select_linked_parent`. `invitations` no tiene políticas para `parent`: el código viaja por correo y el canje lo hace el server con la secret key.
- **Activación (SPEC 11)**: `utils/supabase/admin.ts` crea el cliente con `SUPABASE_SECRET_KEY` para la activación (`auth.admin.createUser`, `parent_children`, `invitations`). Vive solo en el server. **Ojo**: GoTrue aplica el `app_metadata` después del INSERT, así que el trigger `handle_new_user` crea el perfil como `pending`; `lib/activation-actions.ts` lo sincroniza (`role`, `status`, `daycare_id`, `full_name`) con la service key antes de vincular. El `full_name` del perfil viene de `invitations.full_name` (el padre), no del niño. La activación no es una transacción entre GoTrue y Postgres: si falla algo, se borra el usuario recién creado.
- **`public.posts` (SPEC 12)**: publicación del staff. `author_id` (FK a `users`, sin cascada), `room_id` **`NOT NULL`** (FK a `rooms`, sin cascada; la guardería sale de la sala), `type` (enum `public.post_type`), `title` opcional, `body` no vacío, `published_at`, timestamps con trigger `posts_set_updated_at`. Índice `(room_id, published_at desc)`. RLS activo. Sin políticas de `UPDATE`/`DELETE`: edición y borrado van en otra spec.
- **`public.post_children` y `public.post_photos` (SPEC 12)**: `post_children` (PK `(post_id, child_id)`, FKs con `ON DELETE CASCADE`, índice por `child_id`) etiqueta niños; un post sin filas es "toda la sala". `post_photos` guarda `storage_path` único (no una URL), `width`/`height` positivos opcionales, `position >= 0` e índice `(post_id, position)`; el bucket es privado y las URLs se firman.
- **Políticas de SPEC 12**: `posts_select/insert_own_daycare`, `post_children_select_own_daycare/insert_own_post`, `post_photos_select_own_daycare/insert_own_post` y `users_select_staff_own_daycare` (el staff ve a sus colegas para mostrar el autor del feed). Un `parent` ve 0 posts: su feed todavía no existe.
- **RPC `public.create_post` (SPEC 12)**: `SECURITY INVOKER`, `search_path = ''`, solo `authenticated`. Valida autor/sala, body, ≤4 fotos, niños activos de la sala, `photo_consent` de los niños etiquetados y prefijo `{daycare_id}/{post_id}/` de cada path; inserta post + niños + fotos en una transacción. Cualquier error revierte las tres inserciones.
- **Storage `post-photos` (SPEC 12)**: bucket **privado** (8 MB, `image/jpeg|png|webp`) con políticas `post_photos_objects_select/insert/delete` en `storage.objects`: el primer folder del path debe ser el `daycare_id` del staff. El browser sube el JPEG reencodeado (lado mayor ≤1600 px, sin EXIF) con la sesión del staff; el server firma URLs de 1 h con `createSignedUrls` y nunca usa `getPublicUrl()`.
- **Seeds de SPEC 12**: 3 posts de Caro en Soles (2 con Mateo, 1 anuncio sin niños), 0 fotos, idempotentes (`on conflict (id) do nothing`).
- **El alta real de padres sale del flujo de activación (SPEC 11)**: las invitaciones no tienen seeds y cualquier padre nuevo nace al canjear un código en `/activate-account`. SPEC 13 agrega además un padre demo fijo para probar el lado familia sin pasar por ese flujo.
- Enums: `public.user_role` = `staff`, `parent`, `admin`; `public.user_status` = `pending`, `active`; `public.child_status` = `active`, `archived`; `public.relationship_type` = `mother`, `father`, `guardian`; `public.invitation_status` = `pending`, `accepted`, `expired`, `cancelled`; `public.post_type` = `meal`, `nap`, `activity`, `achievement`, `mood`, `photo`, `announcement`. `daycare_id` es nullable y `active` exige `daycare_id` (check `users_active_requires_daycare`).
- `public.handle_new_user()` (`SECURITY DEFINER`, `search_path = ''`) corre `AFTER INSERT ... FOR EACH ROW` sobre `auth.users` con el trigger `on_auth_user_created`. Lee `role` y `daycare_id` **solo** de `raw_app_meta_data` (lo escribe `service_role`); `full_name` cae en cascada a `raw_user_meta_data`. Sin `daycare_id` el perfil queda `pending`; con `daycare_id`, `active`. Si el rol es `staff`/`admin` y falta `daycare_id`, el insert falla. La función no es ejecutable por `public`, `anon` ni `authenticated`.
- `public.guard_user_privileged_columns()` es un trigger `BEFORE UPDATE` que revierte `role`, `status` y `daycare_id` cuando un usuario edita su propio perfil. `service_role` (sin `auth.uid()`) no se ve afectado.
- **Usuario staff demo**: `caro@opendaycare.com` / `opendaycare123`, perfil `Caro Giménez`, rol `staff`, status `active`, UUID `22222222-2222-4222-8222-222222222222`, ligado a "Guardería Sala Soles". La migración `seed_staff_user` crea `auth.users` + `auth.identities` y es idempotente (si el email ya existe, no hace nada). La password es de demo y queda en git a propósito.
- **Usuario padre demo (SPEC 13)**: `lucia.fernandez@gmail.com` / `opendaycare123`, perfil `Lucía Fernández`, rol `parent`, status `active`, UUID `55555555-5555-4555-8555-555555555501`, ligada a "Guardería Sala Soles" y a Mateo Fernández (`44444444-4444-4444-8444-444444444401`) como `mother`. La migración `seed_demo_parent_user` crea `auth.users` + `auth.identities` (con `role` y `daycare_id` en `app_metadata`), deja que `handle_new_user` cree el perfil, lo repara con `insert … on conflict (id) do update` y crea el vínculo con `on conflict (parent_id, child_id) do nothing`; es idempotente y reparable. La password es de demo.
- **Políticas que cubren al padre demo**: `users_select_own`, `daycares_select_own`, `parent_children_select_own` y `children_select_linked_parent` le dejan leer su perfil, su guardería, su vínculo y solo Mateo. No hay política de lectura de `posts` para `parent`, así que `GET /rest/v1/posts` con su JWT devuelve 0 filas hasta la spec del feed de familia.
- **La app usa este usuario para el login real (SPEC 09)**: `signIn` (Server Action) llama `supabase.auth.signInWithPassword`, la sesión se guarda en cookies vía `@supabase/ssr`, `proxy.ts` protege las rutas y `getCurrentProfile()` lee `public.users`/`public.daycares` con RLS para el sidebar. SPEC 09 no agrega migraciones ni cambios de schema.
- La migración `seed_initial_daycare` inserta la guardería demo con UUID fijo `11111111-1111-4111-8111-111111111111`. Las specs siguientes lo usan como `daycare_id`.
- `public.set_updated_at()` es la función reutilizable para `updated_at`; cada tabla nueva la engancha con un trigger `BEFORE UPDATE ... FOR EACH ROW`.
- El remoto tiene dos migraciones de prueba (`create_test_connection_table`, `drop_test_connection_table`) que **no** tienen archivo local. No bloquean nada; el historial local arranca en la SPEC 07.

## Flujo de una migración (cinco pasos)

1. **Escribir el SQL** de la migración. Nada de `apply_migration` para iterar: si hay que probar, se usa `execute_sql` y recién cuando el SQL está cerrado se aplica como migración.
2. **Aplicar por MCP** con `apply_migration` y un nombre en `snake_case` (por ejemplo `create_daycares`). El servidor asigna la versión.
3. **Leer la versión** nueva en `list_migrations`.
4. **Crear el archivo local** `supabase/migrations/<version>_<nombre>.sql` con esa versión exacta y el mismo SQL que se aplicó.
5. **Verificar**: `list_migrations` debe mostrar la migración y `get_advisors` (security) no debe agregar hallazgos nuevos. Opcional: comparar el archivo local con `statements` en `supabase_migrations.schema_migrations`.

Ejemplo de verificación:

```sql
select version, name, statements
from supabase_migrations.schema_migrations
order by version;
```

## Verificación del padre demo (SPEC 13)

Con SQL (rol de migración o `service_role`):

```sql
select id, role, status, daycare_id, full_name
from public.users
where id = '55555555-5555-4555-8555-555555555501';
-- parent | active | 11111111-1111-4111-8111-111111111111 | Lucía Fernández

select parent_id, child_id, relationship
from public.parent_children
where parent_id = '55555555-5555-4555-8555-555555555501';
-- 55555555-…-5501 | 44444444-…-4401 | mother
```

Con la publishable key y el JWT del padre (sin `service_role`):

1. `POST /auth/v1/token?grant_type=password` con `lucia.fernandez@gmail.com` / `opendaycare123` devuelve `access_token`.
2. `GET /rest/v1/users?select=role,status,full_name` → `parent`, `active`, Lucía Fernández.
3. `GET /rest/v1/daycares?select=name` → "Guardería Sala Soles"; `GET /rest/v1/children?select=id,full_name` → solo Mateo; `GET /rest/v1/parent_children` → 1 fila.
4. `GET /rest/v1/posts` → `[]` (todavía no hay política de lectura de `posts` para `parent`).

Reejecutar el bloque `do $$ … $$` de `seed_demo_parent_user` no duplica filas (1 en `auth.users`, 1 identidad `email`, 1 perfil y 1 vínculo).

## Reglas

- **Una migración aplicada no se edita.** Se corrige con una migración nueva. Editar el archivo local genera drift entre el repo y el remoto.
- **`apply_migration` no se usa para iterar.** Cada llamada escribe una fila en `supabase_migrations.schema_migrations`; si el SQL sale mal, queda una migración rota en el historial.
- **El historial local debe reflejar el remoto.** Los nombres de archivo usan la versión que devuelve `list_migrations`, no un timestamp propio.
- **`supabase db push` está bloqueado** hasta tener un `SUPABASE_DB_PASSWORD` real en `.env` y Docker disponible. El flujo actual es MCP. Cuando se habilite, el historial local ya coincide con el remoto.
- **RLS con políticas**: todas las tablas de `public` tienen RLS activo y al menos una política. `daycares`, `users`, `rooms`, `children`, `parent_children`, `invitations`, `posts`, `post_children` y `post_photos` ya no aparecen en el advisor `rls_enabled_no_policy`. Los privilegios de función de trigger se revocan de `public`, `anon` y `authenticated`.
- **Sin `GRANT` explícitos**: los privilegios por defecto del schema `public` ya alcanzan; RLS decide las filas.
- Los dos warnings de `rls_auto_enable` son preexistentes del proyecto y no vienen de estas migraciones.
- El advisor `auth_leaked_password_protection` (WARN) aparece por la password demo (`opendaycare123`), que es pública a propósito en este proyecto demo; no se habilita la protección de contraseñas filtradas.
- El advisor `authenticated_security_definer_function_executable` marca los tres helpers de SPEC 11. Es esperado: las políticas RLS se evalúan como `authenticated` y necesitan `EXECUTE` sobre la función; el `SECURITY DEFINER` es justamente lo que evita la recursión y no expone filas (solo devuelve un booleano sobre `auth.uid()`).

## Archivos

```
supabase/
├── config.toml
├── .gitignore
├── README.md
└── migrations/
    ├── 20261111144556_add_set_updated_at_function.sql
    ├── 20261111144610_create_daycares.sql
    ├── 20261111144628_seed_initial_daycare.sql
    ├── 20261112135926_create_user_enums.sql
    ├── 20261112135944_create_users.sql
    ├── 20261112140006_create_handle_new_user_trigger.sql
    ├── 20261112140052_add_users_rls_and_guards.sql
    ├── 20261112140059_seed_staff_user.sql
    ├── 20261117134341_create_child_status_enum.sql
    ├── 20261117134342_create_rooms.sql
    ├── 20261117134358_create_children.sql
    ├── 20261117134407_add_rooms_children_rls.sql
    ├── 20261117134426_seed_rooms_and_children.sql
    ├── 20261119194446_create_relationship_and_invitation_enums.sql
    ├── 20261119194449_create_parent_children.sql
    ├── 20261119194453_create_invitations.sql
    ├── 20261119194458_add_parent_children_invitations_rls.sql
    ├── 20261203180609_create_post_type_enum.sql
    ├── 20261203180655_create_posts_tables.sql
    ├── 20261203180809_add_posts_rls.sql
    ├── 20261203181148_create_create_post_function.sql
    ├── 20261203181307_create_post_photos_bucket.sql
    ├── 20261203181642_seed_posts.sql
    └── 20261204125233_seed_demo_parent_user.sql
```

`config.toml` y `.gitignore` los generó `npx supabase init`. El `project_id` local es solo para el CLI; el proyecto remoto se identifica por el ref.
