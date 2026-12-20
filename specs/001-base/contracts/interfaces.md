# Contratos · 001-base

Interfaces que 001 expone y que los specs siguientes dan por hechas.

## HTTP

| Petición | Respuesta |
|---|---|
| `GET /` | 200, HTML con "ok" y la versión de `apps/portal/package.json`. Temporal: 002 la reemplaza por la redirección o lista de proyectos (§10). |
| `GET /robots.txt` | 200, `text/plain`: `User-agent: *` y `Disallow: /`. |
| Cualquier ruta inexistente | 404 con la página de error de SvelteKit. |

Cabeceras en **toda** respuesta (páginas, errores y estáticos):

```
X-Robots-Tag: noindex
Referrer-Policy: same-origin
X-Content-Type-Options: nosniff
```

Páginas HTML, además: `Content-Security-Policy` con las directivas base de §11 y un `'nonce-...'` por respuesta
(hashes `sha256-...` solo en páginas prerenderizadas)
en `script-src` (modo `auto`).

## Comandos de la raíz del monorepo

| Comando | Contrato |
|---|---|
| `pnpm install` | Instala todo el workspace; sin pasos interactivos. |
| `pnpm dev` | Portal en local con bindings locales (D1 local, correo a consola). |
| `pnpm build` | Build de producción del portal; no requiere credenciales. |
| `pnpm check` | `wrangler types --check`, `svelte-check` del portal y `tsc --noEmit` de `core` y `cli`. Código ≠ 0 si algo falla. |
| `pnpm test` | Vitest de los tres paquetes, una sola corrida (sin modo watch). |
| `pnpm lint` | Prettier en modo check y ESLint sobre todo el repo. |
| `pnpm db:generate` | `drizzle-kit generate` → nuevo SQL en `apps/portal/migrations/`. |
| `pnpm db:migrate:local` | `wrangler d1 migrations apply DB --local`. Idempotente. |
| `pnpm db:migrate:remote` | `wrangler d1 migrations apply DB --remote`. Solo lo usa `ci:deploy`. |
| `pnpm db:seed:local` | Seed local (data-model.md). Imprime una línea `Token de ingesta de demo: avn_...`. |
| `pnpm ci:deploy` | `db:migrate:remote` y después `wrangler deploy`. Solo Workers Builds. |

## Configuración del Worker (`apps/portal/wrangler.jsonc`)

- `d1_databases`: `{ binding: "DB", database_name: "avances", database_id: <ejemplo>, migrations_dir: "migrations" }`.
- `send_email`: `[{ name: "EMAIL" }]`.
- `ratelimits`: `[{ name: "INGEST_RATE_LIMITER", namespace_id: "1001", simple: { limit: 60, period: 60 } }]`.
- `vars`: `PUBLIC_ORIGIN = "https://avances.astel.mx"`, `MAIL_FROM = "avances@astel.mx"`.
- Secretos esperados (sin valor en el repo): `BETTER_AUTH_SECRET`, `ADMIN_TOKEN`. En local se leen de
  `apps/portal/.dev.vars` (ignorado); `apps/portal/.dev.vars.example` lista los nombres.
- `worker-configuration.d.ts` (generado por `wrangler types`) se versiona; da los tipos de `Env`.
- Los nombres de los secretos van en `secrets.required` de `wrangler.jsonc`.
- Bindings en código: `import { env, waitUntil } from 'cloudflare:workers'` (adapter-cloudflare 9 no llena `event.platform`).
- Cabeceras de estáticos: `apps/portal/_headers` (no `static/_headers`).

## Módulos que 002 y 003 importan

| Módulo | Exporta |
|---|---|
| `#lib/server/db/index.js` | `getDb(d1: D1Database)` → instancia Drizzle con el esquema completo; tipo `Db`. |
| `#lib/server/db/schema.js` | Tablas del dominio y de Better Auth, y las listas `PROJECT_STATUSES`, `SPEC_STATUSES`, `EVENT_TYPES`. |
| `#lib/server/auth/options.js` | `authOptions({ db, sendVerificationOTP? })`: opciones base de Better Auth (sin envío de correo; 002 pasa `sendVerificationOTP` y crea la instancia por request). |
| `@avances/core` | `newId()` (UUID v7). 003 agrega el resto del dominio. |
