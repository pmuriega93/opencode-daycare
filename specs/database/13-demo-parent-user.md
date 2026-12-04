# SPEC 13 — Usuario padre demo (Lucía Fernández)

> **Estado:** Implementado
> **Depende de:** SPEC 07, SPEC 08, SPEC 10, SPEC 11
> **Fecha:** 2026-12-03
> **Objetivo:** Crear un usuario `parent` demo permanente (`lucia.fernandez@gmail.com`) vinculado a Mateo Fernández, para poder verificar el lado familia y las políticas RLS que ya lo contemplan.

## Por qué existe esta spec

SPEC 11 implementó la activación real de padres, pero hoy la única forma de tener un `parent` es pasar por el flujo completo de invitación, código por correo y activación. SPEC 09 aceptó explícitamente que un `parent` aterrizara en `/familia/feed` (404 por diseño) sin un usuario demo con el cual probar. La SPEC 14 (separación staff/familia) necesita un padre real para verificar el guard, la navegación y el shell de familia.

El patrón ya existe: SPEC 08 creó el staff demo insertando en `auth.users` + `auth.identities` con un bloque `DO` idempotente y bcrypt de `pgcrypto`. Esta spec replica ese patrón para un padre, con UUID fijo, `app_metadata` con `role` y `daycare_id`, y el vínculo en `public.parent_children`.

## Scope

**In:**

- `supabase/migrations/<version>_seed_demo_parent_user.sql` (nuevo) — usuario Lucía en `auth.users` + `auth.identities`, perfil en `public.users` creado por `handle_new_user` y vínculo en `public.parent_children` con Mateo Fernández.
- `supabase/README.md` — credenciales demo del padre, fila del seed, políticas que lo cubren y verificación.
- `AGENTS.md` — "Estado actual" y sección Supabase con el padre demo.
- Estado remoto: 1 fila nueva en `auth.users`, 1 en `auth.identities`, 1 en `public.users` (creada por el trigger) y 1 en `public.parent_children`. Sin tablas, columnas, enums, políticas, funciones ni índices nuevos.

**Out of scope (para specs futuras):**

- Las pantallas de familia y las rutas `/familia/*` (van en SPEC 14).
- Políticas de lectura de `parent` sobre `posts`, `post_children`, `post_photos` y Storage.
- Un segundo padre demo o más niños vinculados a Lucía.
- Invitaciones demo, reenvío de códigos o envío de correos.
- Cambios a la RLS existente, al trigger `handle_new_user` o a la estructura de `public.users` (no se agregan columnas ni políticas).
- Tipos generados con `supabase gen types`.
- Tests automatizados (no hay infraestructura).

## Data model

No se crean estructuras nuevas. Se insertan filas en tablas existentes.

### Identidad demo

| Campo                  | Valor                                                  |
| ---------------------- | ------------------------------------------------------ |
| UUID (`auth.users.id`) | `55555555-5555-4555-8555-555555555501`                 |
| Email                  | `lucia.fernandez@gmail.com`                            |
| Password               | `opendaycare123` (bcrypt de `extensions.crypt`)        |
| `role`                 | `parent`                                               |
| `status`               | `active`                                               |
| `daycare_id`           | `11111111-1111-4111-8111-111111111111`                 |
| `full_name`            | `Lucía Fernández`                                      |
| `raw_app_meta_data`    | `{ provider, providers, role, daycare_id, full_name }` |
| `raw_user_meta_data`   | `{ full_name: "Lucía Fernández" }`                     |

El trigger `handle_new_user()` lee `role` y `daycare_id` de `app_metadata` y crea el perfil en `public.users` como `parent` / `active`. Sin `daycare_id` quedaría `pending`; el seed siempre lo incluye.

### Vínculo

| `parent_id`         | `child_id`                                               | `relationship` |
| ------------------- | -------------------------------------------------------- | -------------- |
| `5555…5501` (Lucía) | `44444444-4444-4444-8444-444444444401` (Mateo Fernández) | `mother`       |

Mateo Fernández y la guardería demo vienen de los seeds de SPEC 10 y SPEC 07.

### Migración `seed_demo_parent_user`

```sql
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
```

Notas:

- La migración corre como rol de migración; `auth.uid()` es `null`, así que `guard_user_privileged_columns` no revierte el `UPDATE` de `public.users`.
- Si el email ya existe con otro UUID, se usa ese UUID y no se duplica la identidad.
- Si Mateo o la guardería no existen, el FK falla: el seed asume SPEC 07 y SPEC 10 aplicadas.
- Reejecutar el bloque no duplica filas (`auth.users` por email, identidad por `user_id` + `provider`, vínculo por el unique de `parent_children`).

## Implementation plan

1. **Migración.** Aplicar `seed_demo_parent_user` con `apply_migration`, leer la versión con `list_migrations` y escribir `supabase/migrations/<version>_seed_demo_parent_user.sql` con el mismo SQL. Test: `list_migrations` la muestra y el archivo local usa la versión devuelta por el servidor.
2. **Perfil.** Consultar `select id, role, status, daycare_id, full_name from public.users where id = '5555…5501'`. Test: `parent`, `active`, guardería demo y "Lucía Fernández"; la fila de Caro sigue intacta.
3. **Vínculo.** Consultar `select parent_id, child_id, relationship from public.parent_children where parent_id = '5555…5501'`. Test: una fila con Mateo y `mother`.
4. **Idempotencia.** Reejecutar el bloque con `execute_sql`. Test: Lucía sigue con 1 fila en `auth.users`, 1 identidad `email`, 1 perfil y 1 vínculo; no se duplica nada.
5. **Login real.** `POST /auth/v1/token?grant_type=password` con `lucia.fernandez@gmail.com` / `opendaycare123`. Test: devuelve `access_token`; con ese token, `GET /rest/v1/users?select=role,status,full_name` devuelve `parent`, `active`, "Lucía Fernández".
6. **RLS con el JWT de Lucía.** `GET /rest/v1/children?select=id,full_name` devuelve solo Mateo; `GET /rest/v1/daycares?select=name` devuelve la guardería demo; `GET /rest/v1/parent_children` devuelve 1 fila; `GET /rest/v1/posts` devuelve 0 filas. Test: se cumplen las cuatro lecturas sin usar la service key.
7. **Documentación.** Agregar las credenciales y el seed a `supabase/README.md`, y el padre demo a "Estado actual" y a la sección Supabase de `AGENTS.md`.
8. **Advisors.** Correr `get_advisors` (security) y confirmar que no aparecen hallazgos nuevos; el advisor de contraseña filtrada sobre `opendaycare123` ya es esperado y está aceptado.

## Acceptance criteria

- [x] `list_migrations` muestra `seed_demo_parent_user` y el archivo local usa la misma versión.
- [x] `auth.users` tiene una fila nueva con `lucia.fernandez@gmail.com` y UUID `5555…5501`.
- [x] `auth.identities` tiene la identidad `email` de Lucía con `user_id = 5555…5501`.
- [x] `public.users` tiene el perfil de Lucía con `role = parent`, `status = active`, `daycare_id = 1111…` y `full_name = 'Lucía Fernández'`.
- [x] `public.parent_children` tiene una fila Lucía ↔ Mateo con `relationship = mother`.
- [x] Reejecutar el bloque no duplica filas en ninguna de las cuatro tablas.
- [x] `POST /auth/v1/token?grant_type=password` con las credenciales demo devuelve `access_token`.
- [x] Con el JWT de Lucía, PostgREST devuelve su perfil, su guardería y solo Mateo en `children`.
- [x] Con el JWT de Lucía, `GET /rest/v1/posts` devuelve 0 filas (todavía no hay política de lectura para `parent`).
- [x] `get_advisors` no muestra hallazgos nuevos de seguridad distintos del advisor de contraseña demo.
- [x] `supabase/README.md` y `AGENTS.md` documentan el padre demo y sus credenciales.
- [x] No se agregaron tablas, columnas, enums, políticas, funciones, índices ni dependencias.

## Decisions

- **Sí:** seed en una migración con `auth.users` + `auth.identities` y bcrypt de `pgcrypto` — mismo patrón reproducible que el staff demo de SPEC 08; decisión del usuario.
- **Sí:** UUID fijo `55555555-5555-4555-8555-555555555501` — sigue la serie `1111…`/`2222…`/`3333…`/`4444…` y permite referenciarlo desde specs y pruebas.
- **Sí:** `lucia.fernandez@gmail.com` / `opendaycare123` / "Lucía Fernández" — el nombre y el email ya existen en `lib/types/auth.ts` (invitación mock) y la contraseña replica la del staff demo.
- **Sí:** vincularla a Mateo Fernández como `mother` — es el niño con más contexto en los seeds (alergia, notas) y el que usan los mockups.
- **Sí:** `insert … on conflict (id) do update` sobre `public.users` — repara un perfil creado a medias sin depender del estado previo.
- **Sí:** apoyarse en las políticas existentes (`users_select_own`, `daycares_select_own`, `parent_children_select_own`, `children_select_linked_parent`) — no hace falta RLS nueva para el shell de familia.
- **No:** crear el padre pasando por el flujo de invitación — requiere código, correo y pasos manuales; no es reproducible.
- **No:** crearlo una sola vez con la Admin API desde un script — no queda versionado en el repo.
- **No:** agregar políticas de lectura de `posts` para `parent` — el feed real del padre va en su propia spec.
- **No:** un segundo padre demo — la verificación del shell y del guard necesita uno solo.

## Risks

| Riesgo                                                                          | Mitigación                                                                                                                                                       |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Insertar en `auth.users`/`auth.identities` depende de tablas internas de GoTrue | Es el mismo seed demo aceptado en SPEC 08; se valida con un login real. Si una actualización de Auth lo rompe, se crea la cuenta en el dashboard y se documenta. |
| GoTrue rechaza el hash bcrypt o la identidad y el login falla                   | La aceptación exige un `access_token` real; si falla, se corrige el seed antes de cerrar la spec.                                                                |
| El seed corre antes que los de guardería, salas o niños                         | Los FKs fallan de forma explícita; el orden de migraciones queda documentado en `supabase/README.md`.                                                            |
| Una corrida parcial deja un perfil `pending` o sin vínculo                      | El `upsert` sobre `public.users` y el `on conflict do nothing` de `parent_children` dejan el seed reparable al reejecutarlo.                                     |
| El advisor marca la contraseña demo como filtrada                               | Es un proyecto demo y la contraseña es pública por diseño; se documenta en el README.                                                                            |

## What is **not** in this spec

- Las pantallas de familia y `/familia/*` (SPEC 14).
- Políticas de lectura de `parent` para publicaciones, niños etiquetados, fotos o Storage.
- Reactivar o reenviar invitaciones; correos con Resend.
- Un segundo padre demo, más hijos o relaciones distintas de `mother`.
- Cambios a la RLS, al trigger o a `public.users`.
- Tipos generados y tests automatizados.

Cada uno de esos puntos, si llega, va en su propia spec.
