# Tasks: fixture de pruebas del parser (líneas reales de Spec Kit)

Texto suelto antes de la primera fase: no es tarea.

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: monorepo y portal generado

- [x] T001 Crear `package.json` raíz (privado, `packageManager: "pnpm@12.26.0"`, `engines.node: ">=24"`), `pnpm-workspace.yaml` (`apps/*`, `packages/*`, `allowBuilds` de `workerd` y `esbuild`) y `.node-version` con `24` en la raíz
- [x] T002 Ampliar `.gitignore` de la raíz con `node_modules/`, `.svelte-kit/`, `.wrangler/`, `.dev.vars`, `.env*` (salvo ejemplos), `apps/portal/src/lib/paraglide/` y salidas de build
- [x] T003 Generar el portal en `apps/portal/` con `sv create` y los add-ons de plan.md (decisión 1), renombrar el paquete a `@avances/portal` y aplicar los ajustes de research R2 (quitar ejemplos de Vitest, `.env` y `db:push`/`db:migrate`)
- [x] T004 Mover ESLint y Prettier a la raíz (`eslint.config.js`, `prettier.config.js`, `.prettierignore`) con reglas para Svelte y TypeScript, ignorando `apps/portal/src/lib/paraglide/`, `.svelte-kit/`, `migrations/` y `worker-configuration.d.ts`; quitar las copias de `apps/portal/`
- [x] T005 Fijar TypeScript en `6.0.x` y versiones exactas de las dependencias de research R1 en los `package.json`; `pnpm install` genera `pnpm-lock.yaml`

## Phase 2: Foundational (Blocking Prerequisites)

- [x] T006 [P] Crear `packages/core/` (`@avances/core`, ESM, `tsconfig.json` estricto, script `check` con `tsc --noEmit` y `test` con Vitest) con `src/index.ts`
- [x] T007 [P] Escribir prueba de `newId()` en `packages/core/src/id.test.ts`: formato UUID v7, versión 7 en el nibble correspondiente y orden creciente entre ids generados en milisegundos distintos
- [x] T008 Implementar `newId()` (UUID v7, sin dependencias, research R8) en `packages/core/src/id.ts` y exportarla desde `packages/core/src/index.ts`
- [x] T009 [P] Crear `packages/cli/` (`@avances/cli`, `bin: { "avances": "./dist/index.js" }` o equivalente, `tsconfig.json` estricto, scripts `check` y `test`) con `src/index.ts` que responde a `--version` con la versión de su `package.json`, y su prueba en `packages/cli/src/index.test.ts`
- [x] T010 Agregar `@avances/core` (`workspace:*`) como dependencia de `apps/portal` y de `packages/cli`
- [x] T011 Definir los scripts de la raíz en `package.json` según contracts/interfaces.md: `dev`, `build`, `check`, `test`, `lint`, `format`, `db:generate`, `db:migrate:local`, `db:migrate:remote`, `db:seed:local`, `ci:deploy` (delegan con `pnpm --filter @avances/portal` o `pnpm -r`)

## Phase 4: User Story 2 - Base de datos local con el esquema completo y datos de ejemplo (Priority: P1)

### Tests for User Story 2

- [x] T016 [P] [US2] Escribir la prueba de esquema en `apps/portal/src/lib/server/db/schema.test.ts` (research R9): aplica todos los SQL de `apps/portal/migrations/` sobre `node:sqlite` en memoria y compara tablas, columnas, nulabilidad, defaults, PK, UNIQUE e índices contra la lista esperada de data-model.md (las 7 tablas del dominio y las 5 de Better Auth); falla si aparece una tabla no listada (sin contar tablas internas de SQLite)

### Implementation for User Story 2

- [x] T020 [US2] Definir las tablas del dominio en `apps/portal/src/lib/server/db/schema.ts` y reexportar `auth-schema.ts`: `clients` (data-model.md · `clients.slug` UNIQUE), `projects` (data-model.md · `projects.slug` UNIQUE, `projects.status`, `projects.client_id`, `projects.closed_at`, `projects.config_json`, `projects.config_received_at`), `project_members` (data-model.md · PK compuesta e índice en `project_members.user_id`), `ingest_tokens` (data-model.md · `ingest_tokens.token_hash` UNIQUE, `ingest_tokens.prefix`, `ingest_tokens.revoked_at`), `snapshots` (data-model.md · `snapshots.base_commit`, `snapshots.payload_json`), `spec_states` (data-model.md · PK compuesta, `spec_states.status`, `spec_states.tasks_total`, `spec_states.tasks_done`, `spec_states.items_json`, `spec_states.has_spec`, `spec_states.has_plan`, `spec_states.has_tasks`, `spec_states.snapshot_id`), `events` (data-model.md · `events.type`, `events.spec_id`, `events.stage_name`, índice (`events.project_id`, `events.created_at`)); fechas `timestamp_ms`, ids de texto
- [x] T021 [US2] Exponer `getDb(d1: D1Database)` con el esquema completo en `apps/portal/src/lib/server/db/index.ts`
- [x] T024 [US2] Implementar el seed en `apps/portal/scripts/seed-local.ts` (research R7): ids fijos e `INSERT ... ON CONFLICT DO NOTHING` para admin (data-model.md · Better Auth `user.is_admin` = true), miembro, cliente `ejemplo`, proyecto `demo` (data-model.md · `projects.status` = `active`) y su membresía; revoca los tokens activos de `demo` (data-model.md · `ingest_tokens.revoked_at`) y crea uno nuevo `avn_` + 32 bytes base64url, guardando solo hash SHA-256 y prefijo (data-model.md · `ingest_tokens.token_hash`, `ingest_tokens.prefix`); imprime `Token de ingesta de demo: avn_...`; si no hay tablas, termina con "Aplica primero las migraciones: pnpm db:migrate:local"

## Phase 3: User Story 1 - [Title] (Priority: P1) 🎯 MVP

- [ ] T010 [P] [US1] Contract test for [endpoint] in tests/contract/test_[name].py
- [ ] T011 [P] [US1] Integration test for [user journey] in tests/integration/test_[name].py
- [ ] T012 [P] [US1] Create [Entity1] model in src/models/[entity1].py
- [ ] T014 [US1] Implement [Service] in src/services/[service].py (depends on T012, T013)
- [ ] T015 [US1] Implement [endpoint/feature] in src/[location]/[file].py
  - [ ] T015a Subtarea con sangría de dos espacios
    - [x] T015b Subtarea con sangría de cuatro espacios en src/models/user.py

```bash
# Ejemplo dentro de un bloque de código: no cuenta
- [ ] T099 Tarea dentro de un bloque de código
## Phase 99: encabezado dentro de un bloque
```

```text
- [x] T098 Otra tarea dentro de un bloque con tildes
```

## Phase N: Polish & Cross-Cutting Concerns

- [ ] TXXX [P] Documentation updates in docs/
- [ ] TXXX Run quickstart.md validation
- [x] TXXX Revisar la documentación en https://github.com/github/spec-kit/blob/main/README.md
- [] T200 Línea con marca mal formada: no es tarea
  -[x] T201 Sin espacio tras el guion: no es tarea
