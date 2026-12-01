# SPEC 11 — Invitaciones de padres con Resend y activación real de cuenta

> **Estado:** Aprobado
> **Depende de:** SPEC 05, SPEC 08, SPEC 09, SPEC 10
> **Fecha:** 2026-11-17
> **Objetivo:** Persistir la invitación de un padre en `public.invitations`, enviarle el código por correo con Resend desde el modal de `/kids/[id]`, mostrar los padres reales en el perfil y activar la cuenta en `/activate-account` creando el usuario `parent` y su vínculo en `public.parent_children`.

## Por qué existe esta spec

SPEC 05 implementó "Vincular padre" **en memoria**: el código se generaba en el navegador, no se enviaba ningún correo y recargar borraba todo. SPEC 10 dejó `parent_children`, las invitaciones y el flujo real explícitamente para su propia spec, y dejó a los niños sin padres.

Esta spec cierra ese pendiente de punta a punta con cuatro piezas que hasta ahora no existían en el proyecto: dos tablas nuevas con RLS, el primer envío de correo saliente (Resend), el primer alta de usuario desde la app (Admin API de Supabase) y las primeras políticas de lectura para el rol `parent`.

También resuelve dos deudas técnicas:

- **Helper `SECURITY DEFINER` para RLS.** SPEC 08 advirtió que una política de staff sobre `users` necesitaría una función para evitar recursión. Acá llega: `public.is_staff_of_daycare()` (y dos helpers más) evitan ciclos entre `users`, `children` y `parent_children`.
- **El código deja de existir antes de enviarse.** Un código real debe persistirse para poder canjearse; por eso el paso 1 del modal ya no muestra la caja del código y el código aparece en un paso de éxito posterior.

## Scope

**In:**

- `supabase/migrations/<version>_create_relationship_and_invitation_enums.sql` (nuevo) — enums `public.relationship_type` y `public.invitation_status`.
- `supabase/migrations/<version>_create_parent_children.sql` (nuevo) — tabla `public.parent_children`, unique, índice y RLS habilitado.
- `supabase/migrations/<version>_create_invitations.sql` (nuevo) — tabla `public.invitations`, constraints, índice único parcial, índices, trigger `updated_at` y RLS habilitado.
- `supabase/migrations/<version>_add_parent_children_invitations_rls.sql` (nuevo) — 3 helpers `SECURITY DEFINER` (`is_staff_of_daycare`, `is_parent_of_child`, `is_linked_parent_in_my_daycare`) y 8 políticas (`parent_children` × 2, `invitations` × 4, `users` × 1, `children` × 1).
- `package.json` — dependencia `resend` (`^6.38.1`).
- `.env.template` — agrega `SUPABASE_SECRET_KEY`, `RESEND_FROM_EMAIL` y `NEXT_PUBLIC_APP_URL` (placeholders) y conserva el `RESEND_API_KEY` que ya está en el archivo.
- `.env` local (no versionado) — ya tiene `RESEND_API_KEY`; falta cargar `SUPABASE_SECRET_KEY` y `NEXT_PUBLIC_APP_URL` antes de verificar.
- `utils/supabase/admin.ts` (nuevo) — `createAdminClient()` con `@supabase/supabase-js` y la secret key, solo server-side.
- `lib/types/kids.ts` — `RelationshipType`, `LinkedParentRow`, `PendingInvitationRow`; `Parent.email?` (ya existe) queda documentado por origen.
- `lib/parents.ts` — `RELATIONSHIP_LABELS`, `relationshipLabel()`, `relationshipFromLabel()`, `normalizeEmail()`, `toLinkedParent()`, `toPendingParent()`; se eliminan `buildParent`, `slugify` y `uniqueId` (quedan sin consumidores). `generateInvitationCode()` y `validateLinkParent()` se conservan y pasan a usarse en el server.
- `lib/kids.ts` — `toKidView(row, parents)` acepta los padres reales.
- `lib/kids-server.ts` — `getKid(id)` lee padres activos y pendientes; `getKids()` arma el conteo por niño (aceptados + pendientes) en 3 queries y lo pasa a `toKidView`.
- `lib/email/parent-invitation.ts` (nuevo) — `buildParentInvitationEmail()` puro (asunto, HTML y texto) con la paleta de la marca, el código, el link y el vencimiento.
- `lib/email/resend.ts` (nuevo) — `sendParentInvitationEmail()` con el SDK `resend` y fallback de desarrollo cuando falta `RESEND_API_KEY`.
- `lib/invitations-actions.ts` (nuevo) — Server Action `inviteParent()`: valida, expira invitaciones vencidas, genera el código, inserta, envía el correo y hace rollback si el envío falla.
- `lib/activation-actions.ts` (nuevo) — Server Action `activateAccount()`: valida código/email/contraseña, crea el usuario con la Admin API, inserta `parent_children` y marca la invitación como aceptada.
- `components/kids/LinkParentDialog.tsx` — dos pasos: formulario (sin caja de código) y éxito con el código real; usa `useActionState`, `pending` y errores de campo/servidor.
- `components/kids/KidProfile.tsx` — deja de tener `parents` en `useState`; renderiza `kid.parents` (server data) y llama `router.refresh()` al cerrar el paso de éxito.
- `components/auth/ActivationForm.tsx` — pasa a client component con `useActionState`; card genérica, campos reales, errores y pantalla de éxito.
- `app/activate-account/page.tsx` — lee `searchParams` (`?code=`) dentro de `<Suspense>` y lo pasa como valor inicial del código.
- `supabase/README.md` — tablas, enums, helpers, políticas, ausencia de seeds y uso de la secret key.
- `AGENTS.md` — "Estado actual" (invitaciones y activación reales, padres reales en `/kids/[id]`), sección Supabase (tablas, helpers, env vars) y numeración de specs al día.
- Estado remoto: 2 enums, 2 tablas, 3 índices, 1 índice único parcial, 1 trigger, 3 funciones y 8 políticas.

**Out of scope (para specs futuras):**

- `/familia/feed`, el detalle de publicación y toda la UI del padre: el login del padre sigue redirigiendo a `/familia/feed`, que hoy es 404 por diseño.
- Reenviar, cancelar o editar invitaciones desde la UI; desvincular o desactivar padres.
- Vincular un email que ya tiene cuenta: la spec lo rechaza con un mensaje claro.
- Persistir el consentimiento de fotos (`children.photo_consent` no se toca desde la activación).
- Edición y archivado de niños, y `/kids/[id]/editar`.
- Rate limiting del código de invitación y bloqueo por intentos.
- Emails transaccionales de Supabase Auth (confirmación, recuperación) y plantillas propias.
- ABM de usuarios desde una pantalla, tipos generados con `supabase gen types`.
- Cambios al diccionario `07-DB-Schema/opendaycare-database-schema.md`.

## Data model

### Enums

```sql
create type public.relationship_type as enum ('mother', 'father', 'guardian');

comment on type public.relationship_type is
  'Relationship of a guardian to a child. UI labels: mother = Mamá, father = Papá, guardian = Tutor/a.';

create type public.invitation_status as enum ('pending', 'accepted', 'expired', 'cancelled');

comment on type public.invitation_status is
  'Invitation lifecycle. pending = code sent and unused; accepted = account created and child linked; expired = past expires_at; cancelled = revoked by staff.';
```

### Tabla `public.parent_children`

| Columna        | Tipo                       | Restricciones                                              |
| -------------- | -------------------------- | ---------------------------------------------------------- |
| `id`           | `uuid`                     | PK, default `gen_random_uuid()`                            |
| `parent_id`    | `uuid`                     | `NOT NULL`, FK → `public.users(id)` `ON DELETE CASCADE`    |
| `child_id`     | `uuid`                     | `NOT NULL`, FK → `public.children(id)` `ON DELETE CASCADE` |
| `relationship` | `public.relationship_type` | `NOT NULL`                                                 |
| `created_at`   | `timestamptz`              | `NOT NULL`, default `now()`                                |

```sql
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
```

Notas: no lleva `updated_at` (el vínculo es inmutable); el unique `(parent_id, child_id)` ya indexa `parent_id`.

### Tabla `public.invitations`

| Columna        | Tipo                       | Restricciones                                              |
| -------------- | -------------------------- | ---------------------------------------------------------- |
| `id`           | `uuid`                     | PK, default `gen_random_uuid()`                            |
| `child_id`     | `uuid`                     | `NOT NULL`, FK → `public.children(id)` `ON DELETE CASCADE` |
| `invited_by`   | `uuid`                     | `NOT NULL`, FK → `public.users(id)` `ON DELETE CASCADE`    |
| `full_name`    | `text`                     | `NOT NULL`, no vacío                                       |
| `email`        | `text`                     | `NOT NULL`, normalizado (`lower(trim(email))`)             |
| `relationship` | `public.relationship_type` | `NOT NULL`                                                 |
| `code`         | `text`                     | `NOT NULL`, unique, 5 caracteres `A-Z0-9`                  |
| `status`       | `public.invitation_status` | `NOT NULL`, default `pending`                              |
| `expires_at`   | `timestamptz`              | `NOT NULL`                                                 |
| `accepted_at`  | `timestamptz`              | Nullable; obligatorio si y solo si `status = accepted`     |
| `created_at`   | `timestamptz`              | `NOT NULL`, default `now()`                                |
| `updated_at`   | `timestamptz`              | `NOT NULL`, default `now()`, trigger `set_updated_at`      |

```sql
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
```

Notas:

- `full_name`, `email` y `relationship` se desnormalizan a propósito: la cuenta todavía no existe, así que no hay `users` que consultar para armar el correo.
- `expires_at` lo escribe la app (`now() + 7 días`), no un default: así el plazo queda explícito en la fila.
- El índice único parcial bloquea dos invitaciones pendientes para el mismo `(niño, email)`. Una invitación vencida se marca `expired` antes de reintentar, y ahí el índice deja pasar la nueva.
- `updated_at` no está en el diccionario; se agrega por la convención del repo, porque `status` cambia en el tiempo.

### Helpers `SECURITY DEFINER`

Los tres evitan recursión de RLS: leen tablas con RLS **sin** volver a evaluar políticas. Todos van con `search_path = ''`, `stable` y sin ejecución para `anon`.

```sql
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
```

### RLS

```sql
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
```

Notas:

- `parent_children`, `users` y `children` nunca referencian `users` desde una política sin pasar por un helper `SECURITY DEFINER`; así no hay recursión. Las políticas viejas de SPEC 10 quedan como están.
- `parent_children` no tiene `INSERT`/`UPDATE`/`DELETE` para `authenticated`: el vínculo lo crea la activación con `service_role`.
- `invitations` no tiene políticas para `parent`: al padre el código le llega por correo y el canje ocurre en el server con `service_role`.
- Sin `GRANT` explícitos de tablas; los privilegios por defecto del schema alcanzan.

### Tipos TypeScript

```ts
// lib/types/kids.ts
export type RelationshipType = "mother" | "father" | "guardian";

export type Parent = {
  id: string; // uuid de public.users (activo) o de public.invitations (pendiente)
  name: string;
  initial: string;
  avatarBg: string;
  role: string; // etiqueta visible: "Mamá" | "Papá" | "Tutor/a"
  status: ParentStatus; // "active" | "pending"
  email?: string; // solo las invitaciones pendientes lo tienen
};

/** Fila de `parent_children` con el perfil embebido. */
export type LinkedParentRow = {
  parent_id: string;
  relationship: RelationshipType;
  users:
    | { id: string; full_name: string }
    | { id: string; full_name: string }[]
    | null;
};

/** Fila de `invitations` pendiente. */
export type PendingInvitationRow = {
  id: string;
  full_name: string;
  email: string;
  relationship: RelationshipType;
};
```

```ts
// lib/parents.ts
export const PARENT_ROLES: readonly ParentRole[] = ["Mamá", "Papá", "Tutor/a"];

export const RELATIONSHIP_LABELS: Record<RelationshipType, ParentRole> = {
  mother: "Mamá",
  father: "Papá",
  guardian: "Tutor/a",
};

relationshipLabel(value: RelationshipType): ParentRole;
relationshipFromLabel(value: ParentRole): RelationshipType;
normalizeEmail(value: string): string; // trim + lowercase

// "7K4P9": 5 caracteres de ABCDEFGHJKMNPQRSTUVWXYZ23456789.
// Antes corría en el browser; ahora lo llama la Server Action.
generateInvitationCode(): string;

// Sin cambios de mensajes; la usan el cliente y el server.
validateLinkParent(values, existingParents): LinkParentFieldErrors;

// Fila → Parent de la UI.
// - nombre: users.full_name / invitations.full_name
// - initial: primera letra en mayúscula
// - avatarBg: hash del id sobre PARENT_AVATAR_ROTATION (igual criterio que toKidView)
// - role: RELATIONSHIP_LABELS[relationship]
// - status: "active" | "pending"
// - email: solo en pendientes
toLinkedParent(row: LinkedParentRow): Parent | null;
toPendingParent(row: PendingInvitationRow): Parent;
```

```ts
// lib/kids.ts
// Ahora recibe los padres reales; KidCard ya usa kid.parents para el conteo.
toKidView(row: ChildRow, parents?: Parent[]): Kid;
```

### Contratos de las Server Actions

```ts
// lib/invitations-actions.ts
"use server";

export type InviteParentState =
  | { status: "idle" }
  | { status: "success"; code: string; email: string; expiresAt: string }
  | { status: "error"; errors: LinkParentFieldErrors; formError?: string };

export async function inviteParent(
  prev: InviteParentState,
  formData: FormData, // childId, name, email, role ("Mamá" | "Papá" | "Tutor/a")
): Promise<InviteParentState>;
```

Pasos de `inviteParent`:

1. `validateLinkParent()` con las invitaciones pendientes del niño como `existingParents` (así "Este email ya está vinculado" sigue funcionando).
2. Leer el niño con el cliente de sesión (RLS): `children(id, full_name, rooms(name, daycare_id))`. Si no existe: `formError` "No pudimos encontrar al niño. Recargá la página."
3. Marcar como `expired` las pendientes del mismo `child_id` + `lower(email)` con `expires_at <= now()`.
4. Si queda una pendiente vigente: `errors.email = "Ya hay una invitación pendiente para ese email"`.
5. Generar código e `insert` en `invitations` con `invited_by = auth.uid()`, `status = 'pending'`, `expires_at = now() + 7 días`, `email` normalizado y `relationship` mapeado. Hasta 5 reintentos si el `code` colisiona (`23505`); un `23505` del índice de email se traduce al error de campo.
6. Enviar el correo con `sendParentInvitationEmail()`. Si falla: `delete` de la invitación (política de DELETE), `formError` "No pudimos enviar el correo. Intentá de nuevo." y `status: "error"`.
7. `revalidatePath("/kids")` + `revalidatePath(\`/kids/${childId}\`)`y devolver`success`con`code`, `email`y`expiresAt`.

```ts
// lib/activation-actions.ts
"use server";

export type ActivationState =
  | { status: "idle" }
  | { status: "success"; email: string; kidName: string; roomName: string }
  | {
      status: "error";
      errors: Partial<Record<"code" | "email" | "password", string>>;
      formError?: string;
    };

export async function activateAccount(
  prev: ActivationState,
  formData: FormData, // code, email, password
): Promise<ActivationState>;
```

Pasos de `activateAccount`:

1. Validar formato: código `^[A-Z0-9]{5}$` (trim + uppercase), email con el mismo regex de `lib/parents.ts`, contraseña de mínimo 8 con al menos una letra y un número.
2. Con `createAdminClient()` (bypassa RLS), buscar la invitación por `code` + `email` normalizado, embebiendo `children(full_name, rooms(name, daycare_id))`.
3. Resolver el estado: inexistente → "Código o email incorrectos."; `accepted` → "Esta invitación ya fue usada."; `expired`/`cancelled` → "Esta invitación ya no está disponible."; `expires_at <= now()` → marcar `expired` y devolver "El código venció. Pedile a la guardería uno nuevo."
4. `supabase.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { role: "parent", daycare_id, full_name }, user_metadata: { full_name } })`. El trigger `handle_new_user` crea el perfil `parent` / `active`.
5. `insert` en `parent_children` (`parent_id`, `child_id`, `relationship`) con el admin client.
6. `update` de la invitación: `status = 'accepted'`, `accepted_at = now()`.
7. Compensación: si falla el paso 5 o 6, `admin.deleteUser(newUser.id)` (cascadea el perfil y el vínculo) y devolver error genérico. No hay transacción entre GoTrue y Postgres.
8. `revalidatePath("/kids")` + `revalidatePath(\`/kids/${childId}\`)`y devolver`success`con`email`, `kidName`, `roomName`.

### Contrato del correo

```ts
// lib/email/parent-invitation.ts
export type ParentInvitationEmailInput = {
  to: string;
  parentName: string;
  kidName: string;
  roomName: string;
  daycareName: string;
  staffName: string;
  code: string;
  expiresAt: Date;
};

buildParentInvitationEmail(input): { subject: string; html: string; text: string };
```

- Asunto: `Invitación para seguir el día de {kidName}`.
- HTML con estilos inline (sin imágenes externas): fondo `#F6ECDF`, card `#FFFDF9`, borde `#ECE0D0`, código `#8A7234` sobre `#FBF1D6`, botón `background-color:#EE8164` + gradiente como mejora progresiva.
- Copy: "Hola {parentName}," · "{staffName} de {daycareName} te invitó a seguir el día de {kidName} en OpenDayCare. Creá tu cuenta con este código:" · código grande · botón "Activar mi cuenta" · "El código vence el {fecha}." · "Si no esperabas esta invitación, podés ignorar este correo."
- Link: `${NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/activate-account?code={code}`.
- Versión `text` plana con el mismo contenido y el link.

```ts
// lib/email/resend.ts
sendParentInvitationEmail(input): Promise<{ ok: true } | { ok: false; error: string }>;
```

- `from`: `RESEND_FROM_EMAIL ?? "OpenDayCare <onboarding@resend.dev>"`.
- Sin `RESEND_API_KEY`:
  - `NODE_ENV !== "production"` → `console.info` con asunto, destinatario, código y link; devuelve `{ ok: true }`.
  - producción → `{ ok: false, error: "RESEND_API_KEY no está configurada." }` (la acción revierte).
- El SDK `resend` devuelve `{ data, error }` sin lanzar: ambos casos se normalizan; también se atrapa una excepción de red.

### Variables de entorno

```dotenv
# Solo server-side. Nunca con prefijo NEXT_PUBLIC_.
SUPABASE_SECRET_KEY=sb_secret_xxxxxxxxxxxxxxxx
RESEND_API_KEY=re_xxxxxxxxxxxxxxxx

RESEND_FROM_EMAIL=OpenDayCare <onboarding@resend.dev>
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

`.env` local recibe los valores reales y sigue gitignoreado; `.env.template` solo placeholders.

### UI

- **`LinkParentDialog`** (480px, header y chips iguales a SPEC 05):
  - Paso 1: banner `#E3ECFB`, nombre, email, parentesco, botón "Enviar invitación". **Sin caja de código** (el código todavía no existe). Banner de error del server cuando corresponde. Mientras `pending`: "Enviando…", submit y cierre (X, Esc, backdrop) deshabilitados.
  - Paso 2 (éxito): "Invitación enviada", "Le enviamos el código a {email}. Si no le llega, compartíselo:", caja `#FBF1D6` con el código real y "Vence en 7 días", botón "Listo" que cierra y refresca.
- **`KidProfile`**: "PADRES VINCULADOS" sale de `kid.parents` (ACTIVA / PENDIENTE). Sin estado local de padres.
- **`ActivationForm`**:
  - Card genérica: "Te invitaron a seguir el día de tu hijo" (el nombre y la sala aparecen recién en el éxito, cuando el código ya se validó). El resto del layout se mantiene.
  - Campos reales: CÓDIGO (precargado desde `?code=`), EMAIL, CREAR CONTRASEÑA; consentimiento decorativo (sin `name`, nunca llega al server).
  - Errores por campo + banner de error de formulario; botón "Activando…" mientras corre.
  - Éxito: "Tu cuenta está lista", "Vinculamos tu cuenta con {kidName} · Sala {roomName}. Ya podés iniciar sesión con {email}." + botón "Iniciar sesión" a `/login`.

## Implementation plan

Cada migración se aplica con `apply_migration` (MCP), se lee la versión con `list_migrations` y recién entonces se crea el archivo local, igual que SPEC 07/08/10. Para iterar se usa `execute_sql` dentro de `begin/rollback`.

1. **Migración `create_relationship_and_invitation_enums`**: los 2 tipos. Test: `pg_enum` devuelve `mother, father, guardian` y `pending, accepted, expired, cancelled` en ese orden.
2. **Migración `create_parent_children`**: tabla, unique, índice y RLS. Test: unique de `(parent_id, child_id)`; borrar un `auth.users` borra su fila en `parent_children`; `relrowsecurity = true`.
3. **Migración `create_invitations`**: tabla, constraints, índices, trigger y RLS. Test: `code` duplicado falla; `code` en minúsculas o de 4 caracteres falla; `email` con mayúsculas falla; `status = accepted` sin `accepted_at` falla; dos pendientes del mismo `(child_id, email)` fallan con `23505`; con la primera en `expired` la segunda entra.
4. **Migración `add_parent_children_invitations_rls`**: las 3 funciones y las 8 políticas. Tests dentro de `begin/rollback` con `set local role authenticated` + `set local request.jwt.claims`:
   - Caro: inserta una invitación con su `invited_by` y un niño de su guardería → 1 fila; con `invited_by` ajeno → 0 filas; con un niño de otra guardería → 0 filas.
   - Caro ve `parent_children` e `invitations` de su guardería y 0 de otra.
   - Un `parent` de prueba ve solo sus filas de `parent_children` y sus hijos; 0 invitaciones; 0 perfiles de otros padres.
   - Caro ve el perfil del padre vinculado a un niño de su guardería; no ve a un `parent` no vinculado.
   - `anon`: 0 filas en `parent_children` e `invitations`.
   - `pg_policies` lista las 8 políticas nuevas.
5. **Tipos y helpers**: `lib/types/kids.ts` + `lib/parents.ts` + `toKidView(row, parents)`; se eliminan `buildParent`, `slugify` y `uniqueId`.
6. **`lib/kids-server.ts`**: `getKid` arma `parents` (activos con `users(full_name)`, después pendientes ordenadas por `created_at`); `getKids` arma `Map<childId, Parent[]>` con 2 queries extra y pasa el arreglo a `toKidView`. Test: un niño sin padres conserva "sin padres vinculados".
7. **Infra**: `npm install resend`, `.env.template` + `.env`, `utils/supabase/admin.ts` (`createAdminClient()` que lanza error claro si falta la key). Test: `npm run build` y que el cliente admin no llegue al bundle del navegador.
8. **Email**: `lib/email/parent-invitation.ts` + `lib/email/resend.ts` con el fallback de desarrollo. Test: invocar el builder y verificar asunto, código y `?code=` en el HTML/texto; sin key en dev, el log muestra el link.
9. **`inviteParent`**: validación, expiración de vencidas, duplicado, insert con reintento de código, envío y rollback. Test manual desde el modal.
10. **`LinkParentDialog` + `KidProfile`**: dos pasos, `useActionState`, estado pendiente, cierre bloqueado, `router.refresh()` al cerrar y padres desde el server. Test: invitar y ver la fila PENDIENTE.
11. **`activateAccount`**: validación, lookup, estados, `createUser`, vínculo, `accepted` y compensación. Test: canje válido y canje con email existente.
12. **`ActivationForm` + `app/activate-account/page.tsx`**: `searchParams` dentro de `<Suspense>`, form client, errores y pantalla de éxito.
13. **Docs**: `supabase/README.md` (enums, tablas, helpers, políticas, secret key, sin seeds) y `AGENTS.md` (estado, Supabase, env vars, numeración 01–06 + 09 en `specs/` y 07–08 + 10–11 en `specs/database/`).
14. **Verificación en la app** (Playwright MCP, capturas en `.playwright-mcp/`): login `caro@opendaycare.com` / `opendaycare123`; invitar a un padre en `/kids/<uuid de Mateo>` usando como email la casilla dueña de la cuenta de Resend (limitación de `onboarding@resend.dev`); confirmar que el correo llega, la fila pendiente y el código en el paso de éxito; abrir `/activate-account?code=…`; activar; ver el éxito; recargar `/kids/<uuid>` y ver ACTIVA; login del padre → `/familia/feed` (404 documentado). `npm run build`; `npx eslint app components lib`.
15. **Verificación final**: `list_migrations` suma las 4 migraciones; `get_advisors` (security) no agrega hallazgos y `rls_enabled_no_policy` no aparece para `parent_children` ni `invitations`; `git status` solo muestra `specs/database/11-*`, `supabase/`, `lib/`, `components/`, `app/activate-account/`, `.env.template`, `package.json`, `package-lock.json` y `AGENTS.md`.

## Acceptance criteria

- [ ] `list_migrations` muestra las 4 migraciones nuevas (`create_relationship_and_invitation_enums`, `create_parent_children`, `create_invitations`, `add_parent_children_invitations_rls`) y los archivos locales usan la versión devuelta por el servidor.
- [ ] `public.relationship_type` tiene exactamente `mother`, `father`, `guardian`; `public.invitation_status` tiene `pending`, `accepted`, `expired`, `cancelled`.
- [ ] `public.parent_children` existe con `id`, `parent_id`, `child_id`, `relationship`, `created_at`; `unique (parent_id, child_id)`; FKs a `users` y `children` con `ON DELETE CASCADE`; índice `parent_children_child_id_idx`; RLS activo.
- [ ] `public.invitations` existe con las 12 columnas; `code` es unique y solo acepta 5 caracteres `A-Z0-9`; `expires_at` es `NOT NULL`; `accepted_at` es obligatorio si y solo si `status = 'accepted'`; `email` normalizado.
- [ ] Dos invitaciones `pending` con el mismo `(child_id, email)` fallan con `23505`; si la primera se marca `expired`, la segunda se inserta.
- [ ] `pg_policies` lista las 8 políticas nuevas (`parent_children_select_own`, `parent_children_select_own_daycare`, `invitations_select_own_daycare`, `invitations_insert_own_daycare`, `invitations_update_own_daycare`, `invitations_delete_own_daycare`, `users_select_linked_parents`, `children_select_linked_parent`).
- [ ] Las 3 funciones son `SECURITY DEFINER`, tienen `search_path = ''` y no son ejecutables por `public` ni `anon`.
- [ ] Como Caro: ve los `parent_children` e `invitations` de su guardería; un `INSERT` de invitación con `invited_by = auth.uid()` y un niño propio funciona; con `invited_by` ajeno o un niño de otra guardería no inserta.
- [ ] Un `parent` de prueba ve solo sus filas de `parent_children` y sus niños; ve 0 invitaciones y 0 perfiles de otros padres.
- [ ] Caro ve en `users` el perfil del padre vinculado a un niño de su guardería y no ve un `parent` no vinculado.
- [ ] `anon` ve 0 filas en `parent_children` e `invitations`.
- [ ] `get_advisors` (security) no agrega WARN/ERROR; `rls_enabled_no_policy` no figura para `parent_children` ni `invitations`.
- [ ] `/kids` cuenta aceptados + pendientes por niño (invitar a un padre de Mateo deja el conteo en 1).
- [ ] `/kids/[id]` muestra los padres reales: ACTIVA para cuentas aceptadas y PENDIENTE para invitaciones pendientes.
- [ ] El modal "Vincular otro padre" abre en paso 1 sin caja de código y con el banner `#E3ECFB`.
- [ ] Enviar nombre, email y parentesco válidos crea una fila en `public.invitations` (`status = pending`, `code` de 5 caracteres, `expires_at` a 7 días, `relationship` y `invited_by` correctos) y muestra el paso de éxito con el código real y el email destino.
- [ ] Sin `RESEND_API_KEY` en desarrollo, el log del server imprime asunto, destinatario, código y link `/activate-account?code=…`, y la invitación queda creada.
- [ ] Enviar con campos vacíos o email inválido mantiene el formulario y muestra los mismos mensajes de SPEC 05.
- [ ] Un email con invitación pendiente para ese niño muestra "Ya hay una invitación pendiente para ese email" y no crea otra.
- [ ] Si el envío del correo falla, la invitación se borra y el formulario muestra "No pudimos enviar el correo. Intentá de nuevo."
- [ ] Mientras envía, el botón muestra "Enviando…" y el modal no se puede cerrar con X, Esc ni backdrop.
- [ ] Al cerrar el paso de éxito, la fila PENDIENTE aparece en el perfil sin recargar la página.
- [ ] `/activate-account?code=7K4P9` abre con el código precargado y el resto de los campos vacíos.
- [ ] Un código o email incorrecto muestra "Código o email incorrectos." y no crea usuarios ni vínculos.
- [ ] Una invitación con `expires_at` pasado se marca `expired` y muestra "El código venció. Pedile a la guardería uno nuevo."
- [ ] Una invitación ya aceptada muestra "Esta invitación ya fue usada."
- [ ] Una contraseña de menos de 8 caracteres o sin letra/número muestra "La contraseña debe tener al menos 8 caracteres, con una letra y un número."
- [ ] Una activación válida crea `auth.users` confirmado, `public.users` (`parent`, `active`, `daycare_id` y `full_name` de la invitación), la fila de `parent_children` y marca la invitación `accepted` con `accepted_at`.
- [ ] La pantalla de éxito muestra el nombre del niño, la sala y el email, y el botón "Iniciar sesión" navega a `/login`.
- [ ] Un email que ya tiene cuenta (por ejemplo `caro@opendaycare.com`) muestra "Ese email ya tiene una cuenta. Iniciá sesión con tu contraseña." y no crea nada.
- [ ] Tras la activación, `/kids/[id]` muestra al padre como ACTIVA y el conteo de la tarjeta no cambia.
- [ ] Iniciar sesión con el padre recién creado funciona y redirige a `/familia/feed` (404 por diseño, documentado).
- [ ] El consentimiento de fotos no modifica `children.photo_consent`.
- [ ] `.env.template` declara `SUPABASE_SECRET_KEY`, `RESEND_FROM_EMAIL` y `NEXT_PUBLIC_APP_URL` además del `RESEND_API_KEY` ya presente, sin valores reales, y `.env` no está versionado.
- [ ] `npm run build` y `npx eslint app components lib` pasan.
- [ ] Con `RESEND_API_KEY` en `.env`, el envío devuelve `data.id` y el correo llega a la casilla destinataria (con `onboarding@resend.dev`, solo a la casilla dueña de la cuenta de Resend).

## Decisions

- **Sí:** una sola spec para tablas + correo + activación + padres reales — decisión del usuario. El flujo se prueba de punta a punta de una vez.
- **Sí:** alta con Admin API (`auth.admin.createUser` + `SUPABASE_SECRET_KEY`) en vez de `signUp` + RPC — decisión del usuario. El perfil nace `parent`/`active` por el trigger, sin email de confirmación extra y sin tocar el guard de columnas.
- **Sí:** `onboarding@resend.dev` como remitente y fallback de desarrollo cuando falta la key — decisión del usuario. El envío real se verifica con la key ya cargada en `.env`.
- **Sí:** después de activar, pantalla de éxito + botón a `/login`, sin auto-login — decisión del usuario. El 404 de `/familia/feed` es conocido y explícito.
- **Sí:** rechazar un email que ya tiene cuenta — decisión del usuario. Vincular cuentas existentes queda para otra spec.
- **Sí:** aceptados + pendientes cuentan como "padre vinculado" en perfil y tarjetas — decisión del usuario; mantiene la semántica visual de SPEC 05.
- **Sí:** el modal pasa a dos pasos y el código aparece recién en el éxito — decisión del usuario. Un código real no puede mostrarse antes de existir.
- **Sí:** rollback (DELETE) si Resend falla — decisión del usuario. Evita códigos huérfanos que nadie recibió; se apoya en `invitations_delete_own_daycare`.
- **Sí:** bloquear dos invitaciones pendientes para el mismo `(niño, email)` con índice único parcial — decisión del usuario. Las vencidas se marcan `expired` antes de reintentar y no bloquean.
- **Sí:** consentimiento de fotos decorativo — decisión del usuario. `children.photo_consent` no se toca desde una acción de un padre.
- **Sí:** contraseña de mínimo 8 con letra y número — decisión del usuario; misma regla en cliente y server.
- **Sí:** link del correo a `/activate-account?code=…` con precarga — decisión del usuario.
- **Sí:** `NEXT_PUBLIC_APP_URL` para armar el link — decisión del usuario; determinístico entre entornos.
- **Sí:** card genérica en `/activate-account` y nombre/sala recién en el éxito — decisión del usuario. Sin backend no se conoce al niño antes de validar el código.
- **Sí:** helpers `SECURITY DEFINER` para las políticas que cruzan `users`, `children` y `parent_children` — evitan recursión de RLS, deuda que SPEC 08 dejó anotada.
- **Sí:** el padre ve sus hijos (`children_select_linked_parent`) — es el sentido real del vínculo y se verifica por SQL aunque el feed todavía no exista.
- **Sí:** `invitations` con `updated_at` — se desvía del diccionario por la convención del repo; `status` muta.
- **Sí:** sin seeds de padres — el primer padre nace del flujo de activación.
- **No:** reenviar o cancelar invitaciones desde la UI, desvincular padres.
- **No:** persistir el consentimiento de fotos.
- **No:** rate limiting del código (se documenta como riesgo).
- **No:** `/familia/feed` ni UI de padre; login del padre sigue en 404 por diseño.
- **No:** vincular cuentas existentes.
- **No:** tipos generados, ABM de usuarios ni cambios a `07-DB-Schema`.

## Risks

| Riesgo                                                                                     | Mitigación                                                                                                                                                        |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Con `onboarding@resend.dev`, Resend solo entrega a la casilla dueña de la cuenta de Resend | La verificación usa esa casilla; al tener dominio verificado se cambia solo `RESEND_FROM_EMAIL`. Documentado en `.env.template` y en el README.                   |
| Recursión de RLS al cruzar `users`, `children` y `parent_children`                         | Las políticas que cruzan tablas usan funciones `SECURITY DEFINER`; ninguna política de `users` referencia tablas con RLS. El paso 4 lo verifica con roles reales. |
| `createUser` + `parent_children` + `accepted` no es una transacción                        | Si falla el vínculo o el update, se borra el usuario recién creado (cascadea perfil y vínculo) y se devuelve un error genérico.                                   |
| `SUPABASE_SECRET_KEY` en el cliente o en una variable `NEXT_PUBLIC_*`                      | Vive solo en `utils/supabase/admin.ts` y en acciones server; `.env.template` lo marca como server-only y el paso 7 verifica el bundle.                            |
| Código de 5 caracteres y sin rate limiting                                                 | La activación exige código **y** email de la invitación; 32^5 combinaciones. Se acepta para la demo y se anota como deuda.                                        |
| Rechazar un email existente puede dejar a un padre sin forma de vincularse                 | Mensaje explícito ("Iniciá sesión"); vincular cuentas existentes va en otra spec.                                                                                 |
| El padre inicia sesión y cae en `/familia/feed` (404)                                      | Aceptado por el usuario y documentado; el feed de familia tiene su propia spec.                                                                                   |
| El fallback de desarrollo podría ocultar una key mal configurada                           | Solo aplica con `NODE_ENV !== "production"`; en producción sin key la invitación falla y se revierte. El log deja el link visible.                                |
| Cambiar `toKidView` a recibir padres rompe `/kids`                                         | Los consumidores (`getKids`, `getKid`) se actualizan en el mismo paso; el parámetro tiene default `[]`.                                                           |
| Un `DELETE` de `children` borraría los vínculos                                            | No hay borrado de niños: se archivan con `status = 'archived'`.                                                                                                   |
| La política de `users` expone perfiles de padres de la guardería                           | Solo padres vinculados a niños de la misma guardería; verificado con SQL en el paso 4.                                                                            |
| `lower(email)` en el índice exige escrituras normalizadas                                  | `normalizeEmail()` en la acción + check `invitations_email_normalized` en la base.                                                                                |

## What is **not** in this spec

- `/familia/feed`, detalle de publicación y cualquier pantalla del padre.
- Reenviar, cancelar o editar invitaciones; desvincular o desactivar padres.
- Vincular un email que ya tiene cuenta.
- Consentimiento de fotos persistido.
- Edición, archivado y borrado de niños; `/kids/[id]/editar`.
- Rate limiting y bloqueo por intentos del código.
- Emails de Supabase Auth y plantillas propias.
- ABM de usuarios, tipos generados y cambios a `07-DB-Schema`.

Cada uno de esos puntos, si llega, va en su propia spec.
