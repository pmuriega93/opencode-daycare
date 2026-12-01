# OpenDayCare

App de guardería: feed de la guardería, salas y niños, invitación de padres y activación de cuentas.

- **Next.js 16** (App Router + Turbopack) con Cache Components y Partial Prefetching.
- **React 19** + **Tailwind v4** (vía `@tailwindcss/turbopack`).
- **Supabase** (Postgres + Auth) con `@supabase/supabase-js` y `@supabase/ssr`.
- **Resend** para enviar los códigos de invitación a los padres.
- TypeScript estricto y ESLint.

La guía de convenciones del repo (arquitectura, diseño, reglas de Next.js 16 y de la base) está en [`AGENTS.md`](./AGENTS.md). Las migraciones SQL y su flujo están en [`supabase/README.md`](./supabase/README.md).

---

## Requisitos

- **Node.js 22.12 o superior** (probado con 22.12).
- **npm** (el repo usa `package-lock.json`).
- Acceso al proyecto de Supabase del equipo (te lo da quien administra la organización).
- Opcional: **Supabase CLI**, solo si vas a usar comandos de gestión desde tu máquina.

Verificá la versión de Node:

```bash
node --version
```

## Puesta en marcha

```bash
git clone <url-del-repo>
cd 06-open-daycare
npm install
```

### 1. Variables de entorno

El repo versiona solo `.env.template`. Creá tu `.env` local a partir de él:

```bash
cp .env.template .env        # macOS / Linux / Git Bash
```

```powershell
Copy-Item .env.template .env # Windows PowerShell
```

`.env` está en `.gitignore`: **no se commitea**. Completá cada valor:

| Variable | De dónde sale |
| --- | --- |
| `SUPABASE_DB_PASSWORD` | Contraseña de la base del proyecto (la gestiona quien administra Supabase). Hoy no la usa la app; queda para habilitar el CLI/`db push` más adelante. |
| `NEXT_PUBLIC_SUPABASE_URL` | Dashboard de Supabase → **Project Settings → API** → Project URL. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Misma pantalla → publishable key (`sb_publishable_…`). Es pública y puede vivir en el browser: RLS es la frontera de seguridad. |
| `SUPABASE_SECRET_KEY` | Misma pantalla → secret key (`sb_secret_…`). **Solo server-side**, nunca con prefijo `NEXT_PUBLIC_`. Se usa en `utils/supabase/admin.ts` para la activación de padres. |
| `RESEND_API_KEY` | [Resend](https://resend.com) → API Keys. Solo lo necesita el envío de invitaciones; sin ella el resto de la app funciona. |
| `RESEND_FROM_EMAIL` | Remitente de los correos. Con `onboarding@resend.dev` Resend solo entrega a la casilla dueña de la cuenta; para otros destinatarios hay que verificar un dominio. |
| `NEXT_PUBLIC_APP_URL` | URL base de la app. En local, `http://localhost:3000`. |

> `NEXT_PUBLIC_*` termina en el browser. Nunca pongas ahí `SUPABASE_SECRET_KEY`, `RESEND_API_KEY` ni `SUPABASE_DB_PASSWORD`.

### 2. Levantar el servidor

```bash
npm run dev
```

Abrí [http://localhost:3000](http://localhost:3000). El primer acceso redirige a `/login`.

### 3. Entrar

Usá el staff demo de la base remota:

```text
email:    caro@opendaycare.com
password: opendaycare123
```

Es un usuario de demo, con datos y contraseña públicos a propósito. Para entrar como familia, un staff tiene que invitar a un padre desde el perfil de un niño y el padre canjea el código de 5 caracteres en `/activate-account`.

### 4. Rutas disponibles

| Ruta | Pantalla |
| --- | --- |
| `/login` | Iniciar sesión (staff o familia) |
| `/activate-account` | Activar cuenta con código de invitación |
| `/` | Feed de la guardería (staff) |
| `/kids`, `/kids/[id]` | Niños / perfil del niño, con alta, edición e invitación de padres |
| `/familia/feed`, `/familia/resumen-dia`, `/familia/mi-cuenta` | Vistas de familia |

El resto del mapeo de mockups todavía no tiene ruta (404 por diseño hasta su spec). La tabla completa está en `AGENTS.md`.

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Dev server con Turbopack en `http://localhost:3000`. |
| `npm run build` | Compila **y typechequea** (no hay script aparte de typecheck). Tarda ~1–2 min en frío. |
| `npm run start` | Sirve el build de producción (requiere `npm run build` antes). |
| `npm run lint` | ESLint sobre todo el repo. **Hoy falla por `references/pantallas/support.js`** (archivo generado del material de diseño). Para chequear solo el código de la app: `npx eslint app components lib utils`. |
| `npx tsc --noEmit` | Typecheck suelto (corré `dev` o `build` antes al menos una vez: Next genera `next-env.d.ts` y los tipos de ruta). |

No hay tests ni script `test`.

## Estructura del repo

```text
app/                 Rutas (App Router) y Server Actions de página
components/          UI por feature (auth, feed, kids, …)
lib/                 Acciones y lecturas server-side, helpers y mocks
utils/supabase/      Clientes: browser, server, middleware y admin
supabase/            Config del CLI y migraciones SQL versionadas
specs/               Specs de producto (specs/database/ para todo lo de base)
references/          Mockups y capturas de diseño (no es código de la app)
proxy.ts             Middleware de Next 16: refresca sesión y protege rutas
```

El único estado global es el Context del feed (`components/feed/FeedProvider.tsx`), en memoria. El feed y las publicaciones siguen en mocks; auth, perfil, niños, invitaciones y activación ya usan Supabase.

---

## Supabase: CLI y MCP

En este proyecto hay **dos autenticaciones distintas**, y conviene no mezclarlas:

1. **Supabase CLI** (`supabase login`): autentica el binario en tu máquina contra la Management API. Sirve para `supabase link`, listar proyectos, generar tipos, etc.
2. **MCP de Supabase**: es el servidor remoto `https://mcp.supabase.com/mcp` que usa el agente para leer/escribir la base. Se autentica con **OAuth en el browser** desde el cliente MCP (OpenCode), **no** con el token del CLI.

### 1. Autenticar el CLI (por máquina)

El CLI no es una dependencia del proyecto. Podés usarlo sin instalarlo globalmente:

```bash
npx supabase@latest login
```

O instalarlo global:

```bash
# Windows (Scoop)
scoop install supabase

# macOS / Linux (Homebrew)
brew install supabase/tap/supabase
```

`supabase login` abre el browser, te pide iniciar sesión en Supabase y guarda un **access token** en tu máquina (no en el repo). El flujo es interactivo: no lo corras desde un proceso en background porque el link de autorización queda oculto.

Verificá que quedó autenticado:

```bash
npx supabase@latest projects list
```

Después podés enlazar el proyecto del equipo:

```bash
npx supabase@latest link --project-ref bsrjfdacxfiypvqfhhda
```

`link` escribe el ref en `supabase/.temp/` (ignorado por git) y **no** necesita la contraseña de la base: usa el access token para la Management API.

Para CI o entornos no interactivos, evitá el login y pasá un token:

```bash
SUPABASE_ACCESS_TOKEN=sbp_xxx npx supabase@latest projects list
```

o `npx supabase@latest login --token sbp_xxx`. El token se genera en [Dashboard → Account → Access Tokens](https://supabase.com/dashboard/account/tokens).

> **Ojo**: `supabase login` **no** autentica el MCP. Cada herramienta tiene su propia sesión.

### 2. Autenticar el MCP de Supabase (por máquina)

El MCP está configurado **globalmente** en `~/.config/opencode/opencode.json` (en Windows, `C:\Users\<usuario>\.config\opencode\opencode.json`), no en el `opencode.json` del repo:

```json
{
  "mcp": {
    "supabase": {
      "type": "remote",
      "url": "https://mcp.supabase.com/mcp?project_ref=bsrjfdacxfiypvqfhhda&features=docs%2Caccount%2Cdatabase%2Cdebugging%2Cdevelopment%2Cfunctions%2Cbranching%2Cfeedback%2Cnotebooks",
      "enabled": true
    }
  }
}
```

El `project_ref` (`bsrjfdacxfiypvqfhhda`) ya está en la URL, así que el agente trabaja directo sobre el proyecto del equipo.

**Cómo se autentica:** el servidor remoto usa **OAuth 2.1**. La primera vez que lo usás en una máquina:

1. En OpenCode, abrí `/mcps`.
2. Elegí `supabase` y la opción de iniciar sesión.
3. Se abre el browser: iniciá sesión en Supabase y **autorizá al cliente MCP sobre la organización** del equipo.
4. Volvé a OpenCode; en `/mcps` el server debe figurar como conectado (o usá `opencode mcp list`).

No hace falta crear un Personal Access Token (PAT) ni pegar la secret key: las credenciales OAuth se guardan fuera de `opencode.json` y quedan ligadas a tu usuario y máquina. Si no tenés acceso a la organización, el grant va a fallar: pedile al administrador que te invite.

Si usás otro cliente MCP (Claude Code, Cursor, etc.), el flujo es el mismo: el cliente abre el browser para el login y el grant. Si el cliente no soporta OAuth, podés usar el endpoint con un PAT en el header `Authorization: Bearer sbp_…`, pero para OpenCode no es necesario.

### 3. Migraciones: por MCP, no por push

El flujo del equipo es **MCP**, no `supabase db push`:

1. Escribir el SQL en `supabase/migrations/<version>_<nombre>.sql`.
2. Aplicarlo con `apply_migration` (nombre en `snake_case`).
3. Leer la versión en `list_migrations` y reflejarla en el nombre del archivo local.
4. Verificar con `list_migrations` y `get_advisors`.

Una migración aplicada **no se edita**: se corrige con otra. El detalle paso a paso y las reglas de RLS están en [`supabase/README.md`](./supabase/README.md).

> No hay stack local de Supabase: no se usa Docker ni `supabase start`. `supabase/config.toml` existe para el CLI, pero la base de trabajo es la remota.

---

## Problemas frecuentes

- **Redirige siempre a `/login`**: revisá que `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` sean del proyecto correcto y reiniciá el dev server (las env se leen al arrancar).
- **“Cuenta pendiente” al entrar**: el perfil existe pero no tiene `daycare_id`. Lo resuelve la activación o un `UPDATE` del perfil con la secret key; no se arregla desde la UI.
- **No llega el correo de invitación**: con `onboarding@resend.dev` Resend solo entrega al dueño de la cuenta. Verificá un dominio y cambiá `RESEND_FROM_EMAIL`, o usá un email propio.
- **El MCP responde “not authenticated”**: volvé a `/mcps` y repetí el login OAuth. El token del CLI no sirve para esto.
- **`npm run lint` falla**: es el archivo generado `references/pantallas/support.js`; linteá solo `app`, `components`, `lib` y `utils`.

## Referencias

- [Documentación de Next.js 16](https://nextjs.org/docs)
- [Supabase: Next.js server-side auth](https://supabase.com/docs/guides/auth/server-side/nextjs)
- [Supabase CLI](https://supabase.com/docs/guides/cli)
- [Supabase MCP server](https://supabase.com/docs/guides/getting-started/mcp)
