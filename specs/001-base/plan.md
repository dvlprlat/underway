# Implementation Plan: Fundación técnica del portal

**Branch**: `001-base` | **Date**: 2026-12-08 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/001-base/spec.md`

**Implementa**: Sonnet 5.5 · `medium` (`docs/plan/specs-v1.md`). Leer `AGENTS.md` primero.

## Summary

Monorepo pnpm con `apps/portal` (SvelteKit 3 sobre Cloudflare Workers), `packages/core`,
`packages/cli` y `templates/`. El portal se genera con `sv create` y sus add-ons oficiales y luego se
ajusta (research R2). Se define el esquema Drizzle completo de §6 más las tablas de Better Auth
generadas con su CLI, con una primera migración que aplica wrangler. Se agregan seed local repetible,
cabeceras de seguridad (hook + `apps/portal/_headers`), CSP automática, página `/` temporal, configuración
del Worker con sus tres bindings, scripts de deploy para Workers Builds y un workflow de CI.

## Technical Context

**Language/Version**: TypeScript 6.0 (estricto), Node 24, Svelte 5 (runes)

**Primary Dependencies**: SvelteKit 3.5, `@sveltejs/adapter-cloudflare`, Vite 8, Drizzle ORM 0.45 +
drizzle-kit 0.31, Better Auth 1.7 (solo opciones y esquema en 001), Paraglide JS 3, Tailwind 4, zod 4,
Wrangler 4 (research R1)

**Storage**: Cloudflare D1 (SQLite); local con wrangler/miniflare

**Testing**: Vitest 5 en los tres paquetes; `node:sqlite` para probar migraciones (R9)

**Target Platform**: Cloudflare Workers (Workers Paid), assets estáticos con el binding `ASSETS`

**Project Type**: monorepo web: app SvelteKit + librería de dominio + CLI

**Performance Goals**: N/A en 001 (página temporal). Presupuesto de CPU de Workers Paid sin riesgo.

**Constraints**: sin secretos en el repo; sin migraciones remotas ni deploy durante el spec; sin
dependencias nativas; migraciones solo aditivas (T20)

**Scale/Scope**: 3 paquetes, 12 tablas, 1 ruta, 1 workflow de CI

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo se cumple en 001 | Estado |
|---|---|---|
| I. Transparencia | Sin cálculo de % en 001. | N/A |
| II. Nada se queda fuera | `001-base` ya está en `.avances.yml`. | Cumple |
| III. Lo que no se muestra no se envía | Sin ingesta en 001. | N/A |
| IV. Aislamiento | Esquema con `project_members` y tokens por proyecto con hash; seed no guarda el token en claro. | Cumple |
| V. Mínima fricción | `/` se renderiza en servidor, sin JS obligatorio. | Cumple |
| VI. Una sola lógica de dominio | `packages/core` existe y aporta `newId()`; el portal lo importa. | Cumple |
| VII. Contratos explícitos | Esquema = §6; desviaciones van al handoff y a §6. Primera migración, sin borrados. | Cumple |
| VIII. Pruebas | Pruebas de esquema, cabeceras, `/`, core y cli; CI en cada PR. | Cumple |
| IX. Sin servicios nuevos | Solo Workers, D1, Email Sending, Rate Limiting (binding incluido, T23) y GitHub Actions (T29). | Cumple |
| X. Handoff | `docs/handoff/001-base.md` y `ESTADO.md` al cerrar. | Pendiente (al cierre) |

Re-check tras Phase 1: sin cambios; ninguna violación, Complexity Tracking vacío.

## Project Structure

### Documentation (this feature)

```text
specs/001-base/
├── spec.md
├── plan.md              # este archivo
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   └── interfaces.md    # Phase 1: HTTP, comandos, wrangler, módulos
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
package.json                 # scripts de la raíz, packageManager pnpm@12.26.0
pnpm-workspace.yaml          # apps/*, packages/*; allowBuilds (workerd, esbuild)
.node-version                # 24
eslint.config.js             # ESLint de todo el repo (svelte + typescript-eslint + prettier)
prettier.config.js
.prettierignore
.gitignore                   # incluye .dev.vars, .wrangler/, .svelte-kit/, node_modules
.github/workflows/ci.yml     # check, test, lint (T29)

apps/portal/                 # @avances/portal
├── package.json             # imports #lib; scripts dev, build, check, test, db:*, ci:deploy
├── vite.config.ts           # sveltekit({ adapter, csp, paths.origin }), tailwind, paraglide, vitest
├── wrangler.jsonc           # DB, EMAIL, INGEST_RATE_LIMITER, vars
├── worker-configuration.d.ts
├── drizzle.config.ts        # dialect sqlite, out ./migrations, sin driver
├── .dev.vars.example
├── project.inlang/settings.json   # baseLocale es, locales [es]
├── messages/es.json
├── migrations/0000_*.sql
├── scripts/seed-local.ts
├── _headers                 # cabeceras de estáticos (adapter-cloudflare 9 lo lee de aquí, no de static/)
├── static/{robots.txt,favicon.svg}
└── src/
    ├── app.d.ts             # sin App.Platform: bindings con `env` de `cloudflare:workers`
    ├── app.html
    ├── hooks.server.ts      # sequence(handleSecurityHeaders, handleParaglide)
    ├── hooks.ts             # reroute de Paraglide
    ├── lib/server/security-headers.ts
    ├── lib/server/db/{index.ts,schema.ts,auth-schema.ts}
    ├── lib/server/auth/options.ts
    └── routes/{+layout.svelte,+page.svelte,+page.server.ts,layout.css}
    tests: junto al código (*.test.ts) + src/lib/server/db/schema.test.ts

packages/core/               # @avances/core
├── package.json, tsconfig.json
└── src/{index.ts,id.ts,id.test.ts}

packages/cli/                # @avances/cli, bin "avances"
├── package.json, tsconfig.json
└── src/{index.ts,index.test.ts}   # solo --version en 001

templates/README.md          # qué llegará en 003 (workflow, avances.yml, avances.mjs)
```

**Structure Decision**: la de `AGENTS.md`. Las pruebas viven junto al código (convención del add-on
de Vitest de `sv`). ESLint y Prettier se centralizan en la raíz para que `pnpm lint` cubra todo con
una sola config.

## Decisiones de implementación

1. **Scaffold** (R2): `pnpm dlx sv@1 create apps/portal --template minimal --types ts --add
   "sveltekit-adapter=adapter:cloudflare+cfTarget:workers" "drizzle=database:d1"
   "tailwindcss=plugins:none" "paraglide=languageTags:es+demo:no" eslint prettier
   "vitest=usages:unit" --no-install`, y luego los ajustes de R2. Nombre del paquete:
   `@avances/portal`.
2. **Esquema** (data-model.md): `schema.ts` con las 7 tablas del dominio y `export *` de
   `auth-schema.ts`. Generar `auth-schema.ts` con el CLI de Better Auth sobre `auth/options.ts` (R4),
   luego `pnpm db:generate` para `migrations/0000_*.sql`. No editar el SQL generado a mano.
3. **Ids**: `newId()` en `packages/core` (UUID v7, R8), exportado por `@avances/core`
   (`workspace:*`).
4. **Cabeceras** (R5): `security-headers.ts` exporta `handleSecurityHeaders: Handle`;
   `hooks.server.ts` usa `sequence(handleSecurityHeaders, handleParaglide)`. `apps/portal/_headers`
   (en la raíz del portal: adapter-cloudflare 9 rechaza `static/_headers`):

   ```
   /*
     X-Robots-Tag: noindex
     Referrer-Policy: same-origin
     X-Content-Type-Options: nosniff
   ```

5. **CSP y CSRF** (R6) en la config de SvelteKit dentro de `vite.config.ts`.
6. **`/`**: `+page.server.ts` devuelve `version` (de `package.json` del portal); `+page.svelte`
   muestra `m.status_ok()` y `m.version({ version })` de Paraglide. Mensajes en `messages/es.json`.
7. **Worker** (contracts): `wrangler.jsonc` según contracts/interfaces.md; `wrangler types` regenera
   `worker-configuration.d.ts`. Con adapter-cloudflare 9 no hay `event.platform`: los bindings se
   leen con `import { env, waitUntil } from 'cloudflare:workers'` (tipos de `Cloudflare.Env`), y
   `app.d.ts` no declara `App.Platform`.
8. **Seed** (R7): `scripts/seed-local.ts` con `tsx`; usa `newId()` solo para el token (ids fijos para
   el resto). Hash con `crypto.subtle.digest('SHA-256')`.
9. **Scripts de la raíz**: delegan con `pnpm --filter` (`dev`, `build`, `db:*`, `ci:deploy`) o
   `pnpm -r` (`check`, `test`); `lint` corre en la raíz.
10. **CI** (R10): `.github/workflows/ci.yml`.

## Riesgos y cómo cerrarlos

| Riesgo | Mitigación |
|---|---|
| El CLI de Better Auth genera columnas camelCase | Ajustar nombres de columna en `auth-schema.ts` y anotarlo en el handoff (R4). |
| Nombre exacto de la opción de origen para CSRF en SvelteKit 3.5 | Verificar en la documentación de la versión instalada; si cambia, corregir §9 en el mismo PR. |
| `_headers` no se copia o no aplica con el adapter | Resuelto: va en `apps/portal/_headers` y aplica con `pnpm build` + `wrangler dev` (ver handoff). |
| Paraglide genera `src/lib/paraglide` en cada build | Ignorarlo en git, Prettier y ESLint; `check` lo regenera con `svelte-kit sync`/el plugin. |
| Workers Builds usa pnpm 9 por defecto | `packageManager` exacto en el `package.json` raíz (R1). |

## Complexity Tracking

Sin violaciones de la constitución.
