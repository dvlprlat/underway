# Research · 001-base

Fecha: 2026-12-08. Versiones consultadas en npm ese día y comprobadas con un proyecto de prueba creado
con `sv create` (SvelteKit 3.5, add-ons de adapter Cloudflare, Drizzle D1, Tailwind, Paraglide,
ESLint, Prettier y Vitest).

## R1 · Versiones base

- **Decision**: Node 24 (`.node-version` = `24`), pnpm 12.26.0 exacto en `packageManager`, SvelteKit
  3.5.x, Svelte 5.60.x, Vite 8, `@sveltejs/adapter-cloudflare` la última compatible con SvelteKit 3.5
  (9.x al 2026-12-08), TypeScript **6.0.x**, Wrangler 4.x, Drizzle ORM 0.45 + drizzle-kit 0.31,
  Better Auth 1.7.x, Paraglide JS 3.x, Tailwind 4 (`@tailwindcss/vite`), zod 4, Vitest 5, ESLint 10,
  Prettier 3. Las versiones exactas quedan en `pnpm-lock.yaml`.
- **Rationale**: `typescript@latest` ya es la 7, pero `@sveltejs/kit@3` y `svelte-check` declaran peer
  `typescript ^6`. `AGENTS.md` fija TypeScript 6.
- **Alternatives considered**: TypeScript 7 (rompe peers), pnpm 9 por defecto de Workers Builds
  (se fija la versión con `packageManager`).

## R2 · Cómo se arma el portal

- **Decision**: crear `apps/portal` con `sv create --template minimal --types ts` y los add-ons
  `sveltekit-adapter` (cloudflare, workers), `drizzle` (d1), `tailwindcss`, `paraglide` (`es`, sin
  demo), `eslint`, `prettier` y `vitest` (unit). Después mover ESLint y Prettier a la raíz del
  monorepo y ajustar lo que se indica abajo.
- **Rationale**: es el camino oficial; deja `vite.config.ts` con la config de SvelteKit 3, el alias
  `#lib` en `imports` de `package.json`, `wrangler.jsonc`, Paraglide con `baseLocale: es` y
  `wrangler types` integrado en `build` y `check`.
- **Ajustes obligatorios sobre lo generado**:
  - El add-on de Drizzle genera un `drizzle.config.ts` con driver `d1-http` que exige credenciales de
    Cloudflare y scripts `db:push`/`db:migrate`. Se reemplaza por una config sin driver
    (`dialect: 'sqlite'`, `schema`, `out: './migrations'`) que solo sirve para `drizzle-kit generate`;
    las migraciones se aplican con `wrangler d1 migrations apply`. Se borran `.env` y `db:push`.
  - `static/robots.txt` generado se reemplaza por `Disallow: /`.
  - Se quitan los ejemplos (`src/lib/vitest-examples`).

## R3 · Migraciones de D1

- **Decision**: `drizzle-kit generate` escribe SQL en `apps/portal/migrations/`; `wrangler.jsonc`
  apunta ahí con `migrations_dir: "migrations"` en el binding `DB`. Local: `wrangler d1 migrations
  apply DB --local`; remoto (solo Workers Builds): `--remote`.
- **Rationale**: wrangler lleva el registro de migraciones aplicadas (tabla `d1_migrations`), así que
  aplicar dos veces no hace nada (edge case del spec). drizzle-kit genera el SQL desde el esquema TS.
- **Alternatives considered**: `drizzle-kit migrate`/`push` con `d1-http` (pide credenciales, no
  sirve para local ni para Workers Builds sin token extra).

## R4 · Tablas de Better Auth

- **Decision**: 001 crea `apps/portal/src/lib/server/auth/options.ts` con las opciones base que no
  dependen de la request: adaptador Drizzle (`provider: 'sqlite'`), `emailOTP` (sin envío todavía),
  `rateLimit: { enabled: true, storage: 'database' }`, campo adicional `isAdmin` (columna `is_admin`,
  boolean, default `false`, `input: false`). Con eso se corre el CLI de Better Auth (paquete `auth`:
  `pnpm dlx auth@<versión de better-auth> generate`) para producir `src/lib/server/db/auth-schema.ts`,
  que se importa en `schema.ts`. 002 reutiliza `options.ts` para crear la instancia por request.
- **Rationale**: §6 exige que las tablas de auth salgan de su CLI. `@better-auth/cli` está marcado
  como no soportado en npm; el CLI vigente es el paquete `auth`. El import del adaptador se verifica en
  la versión instalada (`@better-auth/drizzle-adapter` o `better-auth/adapters/drizzle`, §7).
- **Verificar al implementar**: los nombres de columna que genera el CLI. La convención del repo es
  snake_case en la base; si el CLI genera camelCase, ajustar los nombres de columna en
  `auth-schema.ts` (Drizzle permite nombre TS distinto al de la columna) y anotarlo en el handoff.
  Las tablas conservan los nombres que genera el CLI (`user`, `session`, `account`, `verification`,
  `rate_limit`; el modelo de Better Auth es `rateLimit`).
- **Riesgo anotado para 002**: si 002 adopta el plugin `admin` (para `createUser`, decisión de §7),
  ese plugin agrega columnas a `user` y `session`. Sería una migración aditiva en 002, permitida por
  T20; se anota en el handoff de 001.

## R5 · Cabeceras en todas las respuestas

- **Decision**: un `handle` de seguridad en `hooks.server.ts`, encadenado con `sequence()` antes del
  middleware de Paraglide, que fija `X-Robots-Tag`, `Referrer-Policy` y `X-Content-Type-Options` en
  toda respuesta (incluidas las de error, que también pasan por `resolve`). Para archivos estáticos,
  `apps/portal/_headers` (raíz del portal; adapter-cloudflare 9 rechaza `static/_headers`) con `/*` y
  las mismas tres cabeceras.
- **Rationale**: con `adapter-cloudflare` sobre Workers, los archivos estáticos los sirve el binding
  `ASSETS` sin pasar por el Worker, así que el hook no los toca; el archivo `_headers` es el mecanismo
  de Cloudflare para esas respuestas.

## R6 · CSP y CSRF

- **Decision**: `csp: { mode: 'auto', directives: { 'default-src': ['self'], 'script-src': ['self'],
  'object-src': ['none'], 'base-uri': ['self'], 'form-action': ['self'], 'frame-ancestors': ['none']
  } }` dentro de la config de SvelteKit en `vite.config.ts`. Origen público para CSRF según §9
  (`paths.origin`); el implementador confirma el nombre exacto de la opción en SvelteKit 3.5 y, si
  difiere, lo anota en el handoff y en §9.
- **Rationale**: decisión T26. Tailwind 4 con Vite genera CSS en archivos, no estilos inline, así que
  `style-src` no necesita `unsafe-inline`; si alguna librería lo exige, se registra.

## R7 · Seed local

- **Decision**: `apps/portal/scripts/seed-local.ts`, ejecutado con `tsx`: genera el token
  (`avn_` + 32 bytes aleatorios en base64url), calcula su SHA-256 y escribe un archivo SQL temporal
  que aplica con `wrangler d1 execute DB --local --file`. Ids fijos para admin, cliente, proyecto y
  miembro, con `INSERT ... ON CONFLICT DO NOTHING`; antes de insertar el token nuevo, marca
  `revoked_at` en los tokens activos de `demo`. Si la tabla `projects` no existe, termina con el
  mensaje "Aplica primero las migraciones: pnpm db:migrate:local".
- **Rationale**: usa la misma base local que `wrangler dev`, sin dependencias nativas; cumple el
  edge case de repetir el seed (SC-005).
- **Datos**: admin `admin@example.com` (`is_admin = 1`), miembro `cliente@example.com`, cliente
  `ejemplo` ("Cliente de ejemplo"), proyecto `demo` ("Proyecto demo", `active`).

## R8 · Ids y fechas

- **Decision**: ids de texto con UUID v7 generados por una función pequeña en `packages/core`
  (`newId()`, sin dependencia); fechas `integer({ mode: 'timestamp_ms' })`; booleanos
  `integer({ mode: 'boolean' })`. Las tablas de Better Auth usan sus propios ids.
- **Rationale**: §6 permite UUID v7 o nanoid; UUID v7 ordena por tiempo y no agrega dependencias.

## R9 · Pruebas de 001

- **Decision**: Vitest en los tres paquetes, orquestado desde la raíz.
  - Esquema: un test aplica todos los SQL de `migrations/` sobre `node:sqlite` en memoria (incluido en
    Node 24, sin dependencias nativas) y compara tablas, columnas, PK, índices y defaults contra una
    lista esperada escrita a partir de §6.
  - Cabeceras: test del `handle` de seguridad con un `resolve` simulado (respuesta normal y de
    error), y test que lee `apps/portal/_headers` y `static/robots.txt`.
  - `/`: test del `load` o del componente que confirme "ok" y la versión.
  - `core` y `cli`: un test mínimo cada uno (`newId()` en core).
- **Alternatives considered**: `@cloudflare/vitest-pool-workers` para probar dentro de workerd; se
  deja para 002 y 003, que tienen lógica que lo amerita.

## R10 · CI

- **Decision**: `.github/workflows/ci.yml` en `pull_request` y `push` a `main`: checkout,
  `pnpm/action-setup` (lee `packageManager`), `actions/setup-node` con `node-version-file:
  .node-version` y caché de pnpm, `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm test`,
  `pnpm lint`. Sin secretos.
- **Rationale**: decisión T29. `wrangler types --check` corre sin credenciales porque compara contra
  `worker-configuration.d.ts`, que se versiona.

## R11 · Workers Builds

- **Decision**: scripts en la raíz: `build` (= build del portal) y `ci:deploy` (= en el portal
  `wrangler d1 migrations apply DB --remote && wrangler deploy`). Configuración externa esperada:
  raíz del repo como directorio, build command `pnpm run build`, deploy command `pnpm run ci:deploy`.
  `wrangler.jsonc` usa un `database_id` de ejemplo (`00000000-0000-0000-0000-000000000000`) que el
  dueño reemplaza al crear la base de producción; en local no importa.
- **Rationale**: decisión T20; el build de Workers Builds corre antes del deploy command.
