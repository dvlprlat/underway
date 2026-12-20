---

description: "Lista de tareas de 001-base"
---

# Tasks: Fundación técnica del portal

**Input**: Documentos de diseño en `specs/001-base/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/interfaces.md, quickstart.md

**Tests**: incluidos. La constitución (VIII) y el plan (research R9) piden pruebas de esquema,
cabeceras y página temporal; FR-015 pide CI.

**Organization**: por historia de usuario del spec (US1 a US4).

**Regla del repo**: marca cada tarea en el mismo commit que la implementa (`AGENTS.md`). El portal lee
estos checkboxes.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes)
- **[Story]**: historia a la que pertenece (US1, US2, US3, US4)

## Path Conventions

Monorepo: `apps/portal/`, `packages/core/`, `packages/cli/`, `templates/`, raíz del repo. Rutas según
la sección Project Structure de `plan.md`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: monorepo y portal generado

- [X] T001 Crear `package.json` raíz (privado, `packageManager: "pnpm@12.26.0"`, `engines.node: ">=24"`), `pnpm-workspace.yaml` (`apps/*`, `packages/*`, `allowBuilds` de `workerd` y `esbuild`) y `.node-version` con `24` en la raíz
- [X] T002 Ampliar `.gitignore` de la raíz con `node_modules/`, `.svelte-kit/`, `.wrangler/`, `.dev.vars`, `.env*` (salvo ejemplos), `apps/portal/src/lib/paraglide/` y salidas de build
- [X] T003 Generar el portal en `apps/portal/` con `sv create` y los add-ons de plan.md (decisión 1), renombrar el paquete a `@avances/portal` y aplicar los ajustes de research R2 (quitar ejemplos de Vitest, `.env` y `db:push`/`db:migrate`)
- [X] T004 Mover ESLint y Prettier a la raíz (`eslint.config.js`, `prettier.config.js`, `.prettierignore`) con reglas para Svelte y TypeScript, ignorando `apps/portal/src/lib/paraglide/`, `.svelte-kit/`, `migrations/` y `worker-configuration.d.ts`; quitar las copias de `apps/portal/`
- [X] T005 Fijar TypeScript en `6.0.x` y versiones exactas de las dependencias de research R1 en los `package.json`; `pnpm install` genera `pnpm-lock.yaml`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: paquetes compartidos y scripts que todas las historias usan

**⚠️ CRITICAL**: ninguna historia empieza antes de terminar esta fase

- [X] T006 [P] Crear `packages/core/` (`@avances/core`, ESM, `tsconfig.json` estricto, script `check` con `tsc --noEmit` y `test` con Vitest) con `src/index.ts`
- [X] T007 [P] Escribir prueba de `newId()` en `packages/core/src/id.test.ts`: formato UUID v7, versión 7 en el nibble correspondiente y orden creciente entre ids generados en milisegundos distintos
- [X] T008 Implementar `newId()` (UUID v7, sin dependencias, research R8) en `packages/core/src/id.ts` y exportarla desde `packages/core/src/index.ts`
- [X] T009 [P] Crear `packages/cli/` (`@avances/cli`, `bin: { "avances": "./dist/index.js" }` o equivalente, `tsconfig.json` estricto, scripts `check` y `test`) con `src/index.ts` que responde a `--version` con la versión de su `package.json`, y su prueba en `packages/cli/src/index.test.ts`
- [X] T010 Agregar `@avances/core` (`workspace:*`) como dependencia de `apps/portal` y de `packages/cli`
- [X] T011 Definir los scripts de la raíz en `package.json` según contracts/interfaces.md: `dev`, `build`, `check`, `test`, `lint`, `format`, `db:generate`, `db:migrate:local`, `db:migrate:remote`, `db:seed:local`, `ci:deploy` (delegan con `pnpm --filter @avances/portal` o `pnpm -r`)

**Checkpoint**: `pnpm install` y `pnpm -r check` funcionan en los tres paquetes.

---

## Phase 3: User Story 1 - Arrancar el proyecto desde un clon limpio (Priority: P1) 🎯 MVP

**Goal**: `install`, `check`, `test` y `lint` en verde desde un clon limpio, y CI que lo comprueba en
cada PR.

**Independent Test**: clonar en un directorio vacío, `pnpm install && pnpm check && pnpm test && pnpm lint`; los cuatro terminan con código 0. Un error de tipos a propósito hace fallar `check`.

- [X] T012 [US1] Ajustar `check` de `apps/portal/package.json` (`wrangler types --check`, `svelte-kit sync`, `svelte-check`) y `test` (Vitest con `--run`, `expect.requireAssertions`) para que corran desde la raíz sin modo watch
- [X] T013 [US1] Comprobar que `pnpm lint` en la raíz cubre `apps/portal`, `packages/core` y `packages/cli` y corregir el formato de todo lo generado con `pnpm format`
- [X] T014 [P] [US1] Crear `.github/workflows/ci.yml` (research R10): `pull_request` y `push` a `main`; `pnpm/action-setup`, `actions/setup-node` con `node-version-file: .node-version` y caché de pnpm, `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm test`, `pnpm lint`; sin secretos
- [X] T015 [US1] Verificar US1 desde un clon limpio en un directorio temporal (`git clone` local de la rama) y anotar en el handoff los tiempos y comandos

**Checkpoint**: US1 se puede demostrar sola.

---

## Phase 4: User Story 2 - Base de datos local con el esquema completo y datos de ejemplo (Priority: P1)

**Goal**: esquema completo de §6 con su primera migración, y seed local repetible.

**Independent Test**: `pnpm db:migrate:local && pnpm db:seed:local && pnpm db:seed:local`; la prueba de esquema pasa y la base queda con 1 admin, 1 cliente, 1 proyecto, 1 miembro y 1 token activo.

### Tests for User Story 2

- [X] T016 [P] [US2] Escribir la prueba de esquema en `apps/portal/src/lib/server/db/schema.test.ts` (research R9): aplica todos los SQL de `apps/portal/migrations/` sobre `node:sqlite` en memoria y compara tablas, columnas, nulabilidad, defaults, PK, UNIQUE e índices contra la lista esperada de data-model.md (las 7 tablas del dominio y las 5 de Better Auth); falla si aparece una tabla no listada (sin contar tablas internas de SQLite)

### Implementation for User Story 2

- [X] T017 [US2] Reemplazar `apps/portal/drizzle.config.ts` por la config sin driver de research R3 (`dialect: 'sqlite'`, `schema`, `out: './migrations'`)
- [X] T018 [US2] Crear las opciones base de Better Auth en `apps/portal/src/lib/server/auth/options.ts` (research R4): adaptador Drizzle `sqlite`, `emailOTP` sin envío, `rateLimit: { enabled: true, storage: 'database' }`, campo adicional `isAdmin` → columna `is_admin` según data-model.md (Better Auth · `user.is_admin`); verificar de dónde se importa el adaptador en la versión instalada
- [X] T019 [US2] Generar `apps/portal/src/lib/server/db/auth-schema.ts` con el CLI de Better Auth (paquete `auth`) sobre `options.ts`, ajustar nombres de columna a snake_case si hace falta (research R4) y dejar el comando exacto como script `auth:schema` en `apps/portal/package.json`
- [X] T020 [US2] Definir las tablas del dominio en `apps/portal/src/lib/server/db/schema.ts` y reexportar `auth-schema.ts`: `clients` (data-model.md · `clients.slug` UNIQUE), `projects` (data-model.md · `projects.slug` UNIQUE, `projects.status`, `projects.client_id`, `projects.closed_at`, `projects.config_json`, `projects.config_received_at`), `project_members` (data-model.md · PK compuesta e índice en `project_members.user_id`), `ingest_tokens` (data-model.md · `ingest_tokens.token_hash` UNIQUE, `ingest_tokens.prefix`, `ingest_tokens.revoked_at`), `snapshots` (data-model.md · `snapshots.base_commit`, `snapshots.payload_json`), `spec_states` (data-model.md · PK compuesta, `spec_states.status`, `spec_states.tasks_total`, `spec_states.tasks_done`, `spec_states.items_json`, `spec_states.has_spec`, `spec_states.has_plan`, `spec_states.has_tasks`, `spec_states.snapshot_id`), `events` (data-model.md · `events.type`, `events.spec_id`, `events.stage_name`, índice (`events.project_id`, `events.created_at`)); fechas `timestamp_ms`, ids de texto
- [X] T021 [US2] Exponer `getDb(d1: D1Database)` con el esquema completo en `apps/portal/src/lib/server/db/index.ts`
- [X] T022 [US2] Generar la primera migración con `pnpm db:generate` en `apps/portal/migrations/0000_*.sql` (sin editar el SQL a mano) y hacer pasar T016
- [X] T023 [US2] Configurar el binding `DB` con `migrations_dir: "migrations"` y `database_id` de ejemplo en `apps/portal/wrangler.jsonc`, y los scripts `db:migrate:local` y `db:migrate:remote` (`wrangler d1 migrations apply DB --local|--remote`) en `apps/portal/package.json`; verificar que aplicar dos veces no falla
- [X] T024 [US2] Implementar el seed en `apps/portal/scripts/seed-local.ts` (research R7): ids fijos e `INSERT ... ON CONFLICT DO NOTHING` para admin (data-model.md · Better Auth `user.is_admin` = true), miembro, cliente `ejemplo`, proyecto `demo` (data-model.md · `projects.status` = `active`) y su membresía; revoca los tokens activos de `demo` (data-model.md · `ingest_tokens.revoked_at`) y crea uno nuevo `avn_` + 32 bytes base64url, guardando solo hash SHA-256 y prefijo (data-model.md · `ingest_tokens.token_hash`, `ingest_tokens.prefix`); imprime `Token de ingesta de demo: avn_...`; si no hay tablas, termina con "Aplica primero las migraciones: pnpm db:migrate:local"
- [X] T025 [US2] Agregar el script `db:seed:local` (`tsx scripts/seed-local.ts`) en `apps/portal/package.json` y verificar SC-005 corriéndolo dos veces y consultando la base local

**Checkpoint**: US2 se puede demostrar sola; 002 y 003 ya no necesitan migraciones para tablas de §6.

---

## Phase 5: User Story 3 - Portal local que responde con las protecciones activas (Priority: P1)

**Goal**: `/` con "ok" y versión; cabeceras, CSP y `robots.txt` en todas las respuestas.

**Independent Test**: los `curl` de quickstart.md contra `pnpm dev`, y `/favicon.svg` contra el build con preview.

### Tests for User Story 3

- [X] T026 [P] [US3] Escribir pruebas del hook en `apps/portal/src/lib/server/security-headers.test.ts`: con un `resolve` simulado, una respuesta 200 y una 404/500 llevan `X-Robots-Tag: noindex`, `Referrer-Policy: same-origin` y `X-Content-Type-Options: nosniff`
- [X] T027 [P] [US3] Escribir prueba de archivos estáticos en `apps/portal/src/static-files.test.ts`: `static/robots.txt` es exactamente `User-agent: *` / `Disallow: /` y `static/_headers` aplica las tres cabeceras a `/*`
- [X] T028 [P] [US3] Escribir prueba de la página temporal en `apps/portal/src/routes/page.server.test.ts`: el `load` devuelve la versión de `apps/portal/package.json`, y el mensaje `status_ok` existe en `messages/es.json`

### Implementation for User Story 3

- [X] T029 [US3] Implementar `handleSecurityHeaders` en `apps/portal/src/lib/server/security-headers.ts` y encadenarlo con `sequence(handleSecurityHeaders, handleParaglide)` en `apps/portal/src/hooks.server.ts`
- [X] T030 [P] [US3] Crear `apps/portal/static/_headers` y reemplazar `apps/portal/static/robots.txt` (research R5)
- [X] T031 [US3] Configurar `csp` en modo `auto` con las directivas de research R6 y el origen público para CSRF (`paths.origin` o el nombre vigente en SvelteKit 3.5) dentro de `sveltekit({...})` en `apps/portal/vite.config.ts`
- [X] T032 [US3] Agregar los mensajes `status_ok` ("ok") y `version` ("Versión {version}") en `apps/portal/messages/es.json`
- [X] T033 [US3] Implementar `apps/portal/src/routes/+page.server.ts` (devuelve `version`) y `apps/portal/src/routes/+page.svelte` (muestra los dos mensajes de Paraglide, sin texto fijo); ajustar `+layout.svelte` para que no traiga textos fijos
- [X] T034 [US3] Verificar con `pnpm dev` los `curl` de quickstart.md, la ausencia de errores de CSP en la consola del navegador y, con `pnpm build` + preview, las cabeceras en `/favicon.svg`; anotar el resultado en el handoff

**Checkpoint**: US1, US2 y US3 funcionan cada una por su lado.

---

## Phase 6: User Story 4 - Listo para desplegar cuando existan los recursos externos (Priority: P2)

**Goal**: configuración del Worker y scripts de deploy completos, sin ejecutarlos.

**Independent Test**: revisar `apps/portal/wrangler.jsonc` y los scripts contra contracts/interfaces.md; `pnpm build` sin credenciales termina bien.

- [X] T035 [US4] Completar `apps/portal/wrangler.jsonc` según contracts/interfaces.md: `send_email` con `EMAIL`, `ratelimits` con `INGEST_RATE_LIMITER` (60 por 60 s), `vars` `PUBLIC_ORIGIN` y `MAIL_FROM`, nombre del Worker `avances`, y un comentario con lo que el dueño debe llenar (`database_id`, ruta `avances.astel.mx`, secretos)
- [X] T036 [US4] Regenerar `apps/portal/worker-configuration.d.ts` con `wrangler types` y declarar `App.Platform` con `env: Env` en `apps/portal/src/app.d.ts`
- [X] T037 [P] [US4] Crear `apps/portal/.dev.vars.example` con `BETTER_AUTH_SECRET=` y `ADMIN_TOKEN=` y comprobar que `apps/portal/.dev.vars` está ignorado por git
- [X] T038 [US4] Agregar `ci:deploy` (`wrangler d1 migrations apply DB --remote && wrangler deploy`) en `apps/portal/package.json` y su delegación en el `package.json` raíz, sin ejecutarlo; verificar que `pnpm build` termina sin credenciales de Cloudflare

**Checkpoint**: todas las historias completas.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T039 [P] Crear `templates/README.md` con lo que llega en 003 (workflow, `avances.yml`, `avances.mjs`)
- [X] T040 [P] Revisar que `.avances.yml` sigue listando `001-base` a `007-admin-web` con títulos vigentes
- [X] T041 Correr quickstart.md completo desde un clon limpio y corregir lo que no coincida
- [X] T042 Escribir `docs/handoff/001-base.md` desde la plantilla, con los riesgos de plan.md resueltos (columnas de Better Auth, opción de CSRF, `_headers`, plugin `admin` para 002) y la configuración de Workers Builds pendiente (build command `pnpm run build`, deploy command `pnpm run ci:deploy`)
- [X] T043 Actualizar `docs/ESTADO.md` (001 en revisión, 002 y 003 por desbloquear al hacer merge) y, si alguna opción o nombre cambió respecto al contrato, `docs/contexto/especificacion-tecnica.md` en el mismo PR

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: sin dependencias.
- **Foundational (Phase 2)**: depende de Setup; bloquea todas las historias.
- **US1 (Phase 3)**: depende de Foundational.
- **US2 (Phase 4)** y **US3 (Phase 5)**: dependen de Foundational; independientes entre sí.
- **US4 (Phase 6)**: depende de T023 (binding `DB`) de US2.
- **Polish (Phase 7)**: depende de todas las historias.

### Within Each User Story

- Las pruebas (T016, T026 a T028) se escriben antes que la implementación y deben fallar primero.
- US2: T017 → T018 → T019 → T020 → T021 → T022 → T023 → T024 → T025.
- US3: T029 a T033 en cualquier orden después de sus pruebas; T034 al final.
- Cualquier cambio a `wrangler.jsonc` exige regenerar `worker-configuration.d.ts` antes de `pnpm check`.

### Parallel Opportunities

- Phase 2: T006/T007 y T009 en paralelo.
- Tras Foundational: US2 y US3 en paralelo; T014 (CI) en paralelo con ambas.
- US3: T026, T027, T028 y T030 en paralelo.
- Polish: T039 y T040 en paralelo.

## Parallel Example: User Story 3

```text
T026 pruebas del hook        (apps/portal/src/lib/server/security-headers.test.ts)
T027 pruebas de estáticos    (apps/portal/src/static-files.test.ts)
T028 prueba de la página     (apps/portal/src/routes/page.server.test.ts)
T030 _headers y robots.txt   (apps/portal/static/)
```

## Implementation Strategy

### MVP First

1. Phase 1 y Phase 2.
2. Phase 3 (US1): el repo compila, prueba y pasa lint en un clon limpio, con CI.
3. **Validar** US1 antes de seguir.

### Incremental Delivery

1. US1 → US2 (esquema y seed, lo que desbloquea 002 y 003) → US3 → US4 → Polish.
2. Un commit por tarea o grupo pequeño de tareas, con su checkbox marcado en el mismo commit.
3. Sin migraciones remotas ni deploy en ningún paso.
