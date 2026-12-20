---

description: "Lista de tareas de 003-ingesta"
---

# Tasks: Del repo al portal (ingesta del avance)

**Input**: Documentos de diseño en `specs/003-ingesta/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ (ingest-api.md, cli.md,
core-api.md), quickstart.md

**Tests**: incluidos. La constitución (VIII) exige pruebas en todo cambio a `packages/core` y en la
frontera de seguridad; el spec pide 15+ líneas reales de `tasks.md` (FR-004), la prueba de ramas
(US4) y la prueba del archivo único sin `node_modules` (FR-017). Cada tarea de código incluye sus
pruebas en el archivo `*.test.ts` indicado.

**Organization**: por historia de usuario del spec (US1 a US6).

**Regla del repo**: marca cada tarea en el mismo commit que la implementa (`AGENTS.md`). El portal lee
estos checkboxes.

**Coordinación con 002**: las pruebas del portal usan el arnés `testing/d1.ts` (A1) y el alias de
`cloudflare:workers` (A2) de la sección "Coordinación con 002" de `plan.md`. Si 002 ya los dejó en
`main`, las tareas T026 y T027 solo comprueban que existen con esa interfaz y los reutilizan.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes)
- **[Story]**: historia a la que pertenece (US1 a US6)

## Path Conventions

Monorepo: `packages/core/`, `packages/cli/`, `apps/portal/`, `templates/`, raíz del repo. Rutas según
la sección Project Structure de `plan.md`. Imports internos de core y cli con extensión `.ts`; en el
portal, alias `#lib/...` con extensión `.js` (handoff 001). `packages/core/src` no usa `Buffer`,
`process` ni `node:*` fuera de los `*.test.ts` (contracts/core-api.md).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: dependencias nuevas y configuración del monorepo

- [X] T001 Agregar `zod` 4.6.7 a `dependencies` de `packages/core/package.json` (misma versión que agrega 002, acuerdo A3), `yaml` 2.9.1 a `dependencies` y `esbuild` 0.28.2 a `devDependencies` de `packages/cli/package.json`, subir `version` de `packages/cli/package.json` a `0.1.0`, y correr `pnpm install` sin agregar excepciones de `minimumReleaseAge` (research R1)
- [X] T002 Agregar el script `bundle` (`pnpm --filter @avances/cli bundle`) al `package.json` de la raíz, en un bloque mínimo (A5), e ignorar `templates/avances.mjs` en `.prettierignore` y en `ignores` de `eslint.config.js`
- [X] T003 [P] Crear `packages/core/src/fixtures/spec-kit-tasks.md` con al menos 20 líneas reales de tareas copiadas de `specs/001-base/tasks.md` y `.specify/templates/tasks-template.md` (con `[X]` mayúscula, `[P]`, `[US1]`, rutas en backticks y sueltas, subtareas con sangría, un bloque de código con tareas dentro, varios encabezados `## Phase ...` y la línea T020 de `specs/001-base/tasks.md`, de 1050 caracteres), más `packages/core/src/fixtures/README.md` que diga de dónde sale cada bloque

**Checkpoint**: `pnpm install` y `pnpm check` siguen en verde.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: la lógica de dominio de `packages/core` que usan el CLI y el portal (principio VI)

**⚠️ CRITICAL**: ninguna historia empieza antes de terminar esta fase

- [X] T004 [P] Implementar `formatIssues(issues)` en `packages/core/src/issues.ts` que traduce los issues de zod 4 a `{ path, message }` en español con ruta tipo `etapas[1].specs[0].id`, con pruebas en `packages/core/src/issues.test.ts` (contracts/core-api.md)
- [X] T005 Implementar `avancesConfigSchema` y sus tipos en `packages/core/src/config.ts` con objetos estrictos, ids únicos en todo el archivo y nombres de etapa únicos (`superRefine`), `tecnico: true` → `detalle: false` (transform) y defaults, según data-model.md §1 (AvancesConfig.proyecto, AvancesConfig.estado, AvancesConfig.etapas, Etapa.nombre, Etapa.fecha_estimada, Etapa.specs, SpecEntry.id, SpecEntry.titulo, SpecEntry.tecnico, SpecEntry.detalle, Pendiente.que, Pendiente.desde), con pruebas en `packages/core/src/config.test.ts` (fecha `2026-02-30` y `20-12-2026` inválidas, clave desconocida, id repetido en dos etapas, `proyecto` con mayúsculas, salida normalizada idempotente al validarla de nuevo)
- [X] T006 [P] Implementar `parseTasks(md)` en `packages/core/src/tasks.ts` según §3.1 y data-model.md §2 (TaskItem.text crudo, TaskItem.done, TaskItem.phase crudo), ignorando bloques ``` y `~~~`, con pruebas en `packages/core/src/tasks.test.ts` sobre `fixtures/spec-kit-tasks.md` (conteo exacto de total y hechas, fases, subtareas con sangría, tareas dentro de código ignoradas)
- [X] T007 [P] Implementar `cleanTaskText(raw)`, `cleanPhase(raw)`, `MAX_TASK_TEXT` y `MAX_PHASE` en `packages/core/src/clean.ts` con los pasos 1 a 7 de §3.2 (paso 5 en bucle; paso 7: más de 500 → 499 sin espacios al final ni medio par sustituto + `…`, decisión T44) y la fase recortada a 300 igual, con pruebas en `packages/core/src/clean.test.ts`: al menos 15 líneas reales de `fixtures/spec-kit-tasks.md` con su texto esperado, el ejemplo de §3.2 (`Create endpoint`), URLs que se conservan, vacío → "Tarea técnica", la línea real de 1050 caracteres (resultado de 500 exactos que termina en `…`), un texto de 500 exactos que no se recorta, una fase de más de 300, un emoji justo en el punto de corte, y la propiedad `clean(clean(x)) === clean(x)` (y lo mismo para `cleanPhase`) sobre todos los casos, incluidos los largos (research R10)
- [X] T008 [P] Implementar `SPEC_STATUSES`, `SpecStatus` y `deriveSpecStatus(files, total, done)` en `packages/core/src/status.ts` según la tabla de §3.3 (sin `not_started`), con pruebas de las cinco filas y los casos `tasks.md` sin `plan.md` y carpeta sin archivos reconocidos en `packages/core/src/status.test.ts`
- [X] T009 Implementar `readSpec({ id, specMd, planMd, tasksMd })` en `packages/core/src/spec-reading.ts` que combina T006–T008 y devuelve `SpecReading` (data-model.md §2: SpecReading.files, SpecReading.tasks, SpecReading.items con texto limpio por `cleanTaskText` y fase por `cleanPhase`, SpecReading.status), con pruebas en `packages/core/src/spec-reading.test.ts` (incluye un `tasks.md` con la línea de 1050 caracteres)
- [X] T010 Implementar `ingestPayloadSchema`, `SCHEMA_VERSION` y tipos en `packages/core/src/payload.ts` según data-model.md §3 y los límites de §5.1 (T45) (IngestPayload.schemaVersion con mensaje de actualizar el CLI, IngestPayload.project, IngestPayload.branch, IngestPayload.commit, IngestPayload.baseCommit, IngestPayload.sentAt, IngestPayload.full, IngestPayload.config, IngestPayload.specs de 0 a 500 con ids únicos, PayloadSpec.files, PayloadSpec.tasks con `total ≤ 10 000` y `done ≤ total`, PayloadSpec.items con longitud = total y hechas = done, TaskItem.text de 1 a 500, TaskItem.phase hasta 300 o `null`), con pruebas en `packages/core/src/payload.test.ts` (el ejemplo de §5.1 válido, `schemaVersion: 2`, 501 specs, `total` 10 001, `items` incoherentes en longitud y en hechas, texto de 501, clave desconocida)
- [X] T011 Implementar `percentOf`, `specProgress`, `stageProgress` y `projectProgress` en `packages/core/src/progress.ts` según §3.4 y data-model.md §6 (GroupProgress.total, GroupProgress.done, GroupProgress.percent `null` si total 0, GroupProgress.pendingSpecs), con pruebas en `packages/core/src/progress.test.ts`: redondeo hacia abajo (199/200 → 99), técnicos cuentan, specs `not_started`/`defining`/`planned` fuera del % y contados en `pendingSpecs`, spec de la config sin estado = `not_started`, etapa sin tareas contables
- [X] T012 [P] Mover la generación y el hash de tokens a `packages/core/src/token.ts` (`INGEST_TOKEN_PATTERN`, `createIngestToken`, `hashIngestToken`) sin `Buffer` ni `node:*` (el Worker no tiene `nodejs_compat`): base64url con `btoa` sobre `crypto.getRandomValues`, hash con `crypto.subtle.digest` a hex desde el `Uint8Array` (research R6); con pruebas en `packages/core/src/token.test.ts` que corren con `vi.stubGlobal('Buffer', undefined)`: el token cumple el patrón y tiene 47 caracteres, el hash de `abc` es el vector conocido de SHA-256, el hash y el base64url coinciden con `node:crypto` y `Buffer` reales (usados solo en la prueba) para 100 entradas al azar, y el código fuente de `token.ts` no contiene `Buffer` ni `node:`; y hacer que `apps/portal/scripts/seed-local.ts` los importe de `@avances/core` sin cambiar su comportamiento (su prueba `scripts/seed-local.test.ts` sigue pasando)
- [X] T013 Implementar `diffSpec(prev, next)`, `diffStageDates(prevConfig, nextConfig)` y `projectStatusChange(prevConfig, nextConfig)` en `packages/core/src/events.ts` según data-model.md §4 (tabla de `events`: type, detail_json con from/to) y §5 (tabla de estado del proyecto, T41), con pruebas en `packages/core/src/events.test.ts`: 10→12 genera `tasks_added`, 0→15 y sin fila→15 no (T22), 10→8 `tasks_removed`, cambio de estado con y sin fila previa, fecha X→Y y X→sin fecha generan `date_changed`, sin fecha→X no (T42), primera config sin eventos de fecha, primera config `activo` → `reopen` (caso límite de data-model.md §5), `estado` igual al guardado → sin cambio
- [X] T014 Implementar `checkCoverage(config, specDirs)` y `specEntries(config)` en `packages/core/src/coverage.ts` (data-model.md §1, cobertura), con pruebas en `packages/core/src/coverage.test.ts` (faltantes ordenados, entradas sin carpeta como aviso)
- [X] T015 Reexportar todos los módulos desde `packages/core/src/index.ts` según contracts/core-api.md y confirmar `pnpm --filter @avances/core check` y `test` en verde

**Checkpoint**: `@avances/core` completo y probado; el CLI y el portal pueden empezar en paralelo.

---

## Phase 3: User Story 1 - Validar que la configuración cubre todos los specs (Priority: P1) 🎯 MVP

**Goal**: `avances validar` y `avances --version` funcionan en cualquier repo con `specs/` y `.avances.yml`.

**Independent Test**: escenarios 1 a 5 de US1 en repos temporales (contracts/cli.md: códigos de salida y mensajes).

- [X] T016 [US1] Implementar el análisis de argumentos con `node:util.parseArgs` en `packages/cli/src/args.ts` (`--version`/`-v`, `validar`, `push` con `--all`, `--base <sha>`, `--dry-run`; comando o flag desconocido → uso en español y código 1), con pruebas en `packages/cli/src/args.test.ts`
- [X] T017 [US1] Implementar `packages/cli/src/repo.ts`: leer `.avances.yml` con `parseDocument` de `yaml` (errores de sintaxis con línea, research R2) y validarlo con `avancesConfigSchema`; listar los directorios directos de `specs/` sin los que empiezan con `.`; leer `spec.md`/`plan.md`/`tasks.md` de un spec; con pruebas en `packages/cli/src/repo.test.ts` (archivo ausente, YAML roto, clave duplicada)
- [X] T018 [US1] Implementar el comando `validar` en `packages/cli/src/validar.ts` con `checkCoverage` y los mensajes y códigos de contracts/cli.md ("Configuración válida: N specs en M etapas.", "Faltan en .avances.yml: ...", avisos de entradas sin carpeta)
- [X] T019 [US1] Reescribir `run(args, deps)` en `packages/cli/src/index.ts` con `deps = { cwd, env, fetch, sleep, now }` inyectables y `isMain()` de 001, despachando a `validar` (y a `push` en US2), y actualizar `packages/cli/src/index.test.ts`
- [X] T020 [US1] Pruebas de `validar` en `packages/cli/src/validar.test.ts` sobre repos temporales en `os.tmpdir()`: spec faltante (código 1, lista), entrada sin carpeta (código 0, aviso), id repetido/fecha inválida/`proyecto` con mayúsculas/etapa sin specs (código 1, ruta del campo), sin `.avances.yml` (código 1), `--version` imprime `0.1.0`

**Checkpoint**: US1 se puede demostrar sola (SC-006 para `validar`).

---

## Phase 4: User Story 2 - Enviar solo lo que cambió en cada push (Priority: P1)

**Goal**: `avances push` con la lógica de ramas de §4.1, el principio III y los reintentos de T40.

**Independent Test**: escenarios 1 a 12 de US2 con `--dry-run` y con un `fetch` falso.

- [X] T021 [US2] Crear el helper de pruebas `packages/cli/src/git-repo.test-helper.ts` (crea repos temporales con `git init -b main`, commits con `GIT_AUTHOR_*`/`GIT_COMMITTER_*` fijos, ramas y un remoto `origin` local para `origin/main` y `origin/HEAD`) y documentar en él que CI tiene git
- [X] T022 [US2] Implementar `packages/cli/src/git.ts` (research R7): cadena de base de §4.1 (`--base`, `GITHUB_EVENT_BEFORE` si no son ceros y `git cat-file -e` lo encuentra, `merge-base` con `AVANCES_DEFAULT_BRANCH` → `origin/HEAD` → `main`, sin base = todos), `git diff --name-only --no-renames <base> HEAD -- specs/ .avances.yml` → ids cambiados y si cambió la config, rama (`GITHUB_REF_NAME` o `rev-parse --abbrev-ref`) y commit completo; con pruebas en `packages/cli/src/git.test.ts` (rama nueva con before en ceros, commit base inexistente, sin remoto, rama principal `master`, primer push a `main` con before en ceros → base = `HEAD` y diff vacío)
- [X] T023 [US2] Implementar la construcción del payload en `packages/cli/src/push.ts` con `readSpec` y `ingestPayloadSchema`: solo specs cambiados (o todos con `--all`), `config` solo si `.avances.yml` cambió o con `--all` (T14), sin `items` en specs con `detalle: false` (incluye técnicos), carpeta borrada del diff → aviso y no se envía, nada cambió → no envía y código 0 (incluido el primer push a `main` de un repo nuevo, caso límite del spec); con pruebas en `packages/cli/src/push.test.ts` (escenarios 1–7 y 10 de US2)
- [X] T024 [P] [US2] Implementar `packages/cli/src/http.ts`: `POST ${AVANCES_URL}/api/ingest` con `content-type: application/json` y `Authorization: Bearer`, `AbortSignal.timeout(30_000)`, reintentos 1 s y 3 s ante red/`429`/`5xx` (incluido `500 internal_error`) y ninguno ante otros `4xx` (T40, contracts/cli.md), con pruebas en `packages/cli/src/http.test.ts` con `fetch` y `sleep` falsos
- [X] T025 [US2] Completar el flujo de `push` en `packages/cli/src/push.ts` e `index.ts`: valida primero (mismos errores que `validar`), sin `AVANCES_TOKEN` avisa y sale con 0, `--dry-run` imprime el payload en stdout y la base elegida en stderr sin contactar al portal, éxito imprime el resumen, `400 missing_config` sugiere `push --all`, otros rechazos muestran `error` y `message`; pruebas de los escenarios 8, 9, 11 y 12 de US2 en `packages/cli/src/push.test.ts`

**Checkpoint**: US1 y US2 funcionan; `push --dry-run` produce payloads válidos contra `ingestPayloadSchema`.

---

## Phase 5: User Story 3 - El portal recibe el avance y guarda el estado vigente y sus cambios (Priority: P1)

**Goal**: `POST /api/ingest` completo según contracts/ingest-api.md.

**Independent Test**: escenarios 1 a 19 de US3 contra la D1 local del arnés compartido; ningún rechazo cambia la base (SC-005).

- [X] T026 [US3] Crear el arnés compartido `apps/portal/src/lib/server/testing/d1.ts` (acuerdo A1, solo pruebas): `createTestD1(): Promise<{ db: D1Database; dispose(): Promise<void> }>` con `getPlatformProxy({ persist: false, remoteBindings: false })`, que aplica `apps/portal/migrations/*.sql` partidas por `--> statement-breakpoint` con `d1.batch()` y no inserta datos; con `apps/portal/src/lib/server/testing/d1.test.ts` que lo abre dentro del proyecto `server` de Vitest, consulta una tabla de §6 y lo cierra. Si 002 ya lo dejó en `main`, solo confirmar la interfaz. Primer riesgo del plan: si no corre dentro de Vitest, avisar al orquestador antes de cambiar `vite.config.ts` (afecta a 002)
- [X] T027 [P] [US3] Crear `apps/portal/src/lib/server/testing/cloudflare-workers.ts` (acuerdo A2: `env` mutable y `waitUntil` que guarda las promesas para que la prueba las espere) y su alias de `cloudflare:workers` solo en el proyecto `server` de `test.projects` de `apps/portal/vite.config.ts`, en un bloque mínimo (A5; sin `vi.mock`), con `apps/portal/src/lib/server/testing/cloudflare-workers.test.ts` que importa `env` desde `cloudflare:workers` y comprueba que es el mismo objeto del módulo falso. Si 002 ya lo dejó en `main`, solo confirmar la interfaz
- [X] T028 [US3] Crear el helper de datos de la ingesta `apps/portal/src/lib/server/ingest/test-fixtures.ts` (solo pruebas, encima de `createTestD1`, nunca dentro de `d1.ts`): `seedIngestFixtures(db)` inserta un cliente, el proyecto `demo`, un segundo proyecto `otro` y un token de cada uno con `createIngestToken`/`hashIngestToken`, y devuelve sus ids y tokens en claro; `resetIngestTables(db)` borra `snapshots`, `spec_states` y `events` y devuelve `projects` (`config_json`, `config_received_at`, `status`, `closed_at`) e `ingest_tokens` (`last_used_at`, `revoked_at`) a como quedaron al sembrar, entre pruebas; `countIngestRows(db)` devuelve los conteos que usa SC-005
- [X] T029 [P] [US3] Implementar `apps/portal/src/lib/server/ingest/errors.ts` (códigos y mensajes de contracts/ingest-api.md, incluidos `method_not_allowed` e `internal_error`, y `errorResponse()` en JSON) y `apps/portal/src/lib/server/ingest/body.ts` (`declaredLengthTooLarge(request)` por la cabecera `content-length`, y `readBodyLimited(request, 1_048_576)` por bytes leídos del stream, research R5), con pruebas en `apps/portal/src/lib/server/ingest/body.test.ts` (sin `content-length`, `content-length` falso menor que el cuerpo, exactamente 1 MB, 1 MB + 1)
- [X] T030 [P] [US3] Implementar `apps/portal/src/lib/server/ingest/auth.ts`: `Authorization: Bearer`, `INGEST_TOKEN_PATTERN`, `hashIngestToken` y una consulta con join a `projects` filtrando `revoked_at IS NULL` → `{ tokenId, projectId, projectSlug, configJson, status }` o `null` (research R6)
- [X] T031 [US3] Implementar el cálculo puro en `apps/portal/src/lib/server/ingest/plan.ts`: config efectiva (FR-023), saneado del payload (quitar `items` según SpecEntry.detalle de la config efectiva, `cleanTaskText` en cada TaskItem.text y `cleanPhase` en cada TaskItem.phase, research R11), `deriveSpecStatus` recalculado, eventos con `diffSpec` y `diffStageDates`, cambio de estado con `projectStatusChange`, y las filas de data-model.md §4 (snapshots.payload_json saneado, spec_states.items_json `NULL` si el spec no muestra detalle, events.detail_json, projects.config_json/config_received_at/status/closed_at, ingest_tokens.last_used_at); con pruebas sin base en `apps/portal/src/lib/server/ingest/plan.test.ts` (texto de un spec técnico que llega se descarta del snapshot y del estado; orden de eventos)
- [X] T032 [US3] Implementar `handleIngest({ db, rateLimiter, request, now })` en `apps/portal/src/lib/server/ingest/service.ts` con el orden de comprobaciones de contracts/ingest-api.md (T45: `413` por `Content-Length`, `401`, `429`, lectura con tope y `413`, `400 invalid_payload` con `detail` de `formatIssues`, `403` por `payload.project`, `400 missing_config`, `403` por la config, `400 unknown_spec`), lecturas de `spec_states` con `inArray`, un solo `db.batch([...])` con upsert `onConflictDoUpdate` en `spec_states` (plan, decisión 8) y la respuesta `200 { snapshotId, updatedSpecs, events }`; todo dentro de un `try/catch` que responde `500 internal_error` en JSON
- [X] T033 [US3] Crear la ruta `apps/portal/src/routes/api/ingest/+server.ts` que exporta `POST` (toma `env` de `cloudflare:workers` y llama a `handleIngest` con `getDb(env.DB)`, `env.INGEST_RATE_LIMITER` y `Date.now()`) y `fallback` (`405 method_not_allowed` en JSON con `Allow: POST`), con una prueba en `apps/portal/src/routes/api/ingest/server.test.ts` que llena `env` del módulo falso de A2 con la D1 de `createTestD1` y `seedIngestFixtures`, y un rate limiter doble: un `POST` válido responde `200` y deja la fila en `snapshots`; `GET` y `PUT` responden `405` en JSON con `Allow: POST`
- [X] T034 [US3] Pruebas de integración en `apps/portal/src/lib/server/ingest/service.test.ts` sobre `createTestD1` y `test-fixtures.ts`: escenarios 1 a 19 de US3 (incluye `401` sin token, revocado y con formato inválido; `413` por cabecera sin token válido y `413` por bytes leídos con token válido; `429` con un rate limiter doble; `unknown_spec` con `detail.specs`; `missing_config`; `project_mismatch` por `payload.project` (con y sin config) y por la config; límites de 500 specs, 10 000 tareas e `items` incoherentes; `500 internal_error` con una envoltura de la D1 cuyo `batch` lanza; T22; T41 cerrar, reabrir, no deshacer un cierre de admin y la primera config `activo` que reabre un proyecto cerrado sin config; T42; `last_used_at`; una tarea de 1050 caracteres guardada con 500), comprobando con `countIngestRows` en cada rechazo que `snapshots`, `spec_states`, `events` y `projects.config_json` no cambian (SC-005)
- [X] T035 [P] [US3] Agregar en `apps/portal/src/lib/server/db/schema.test.ts` una prueba que compara `SPEC_STATUSES` de `schema.ts` con el de `@avances/core` (contracts/core-api.md), sin cambiar `schema.ts`

**Checkpoint**: US3 se puede demostrar sola con `curl` y el seed local (quickstart §5).

---

## Phase 6: User Story 4 - El avance de una rama no retrocede al pasar por `main` (Priority: P1)

**Goal**: prueba de punta a punta del criterio central de `docs/plan/specs-v1.md`.

**Independent Test**: los dos escenarios de US4 en una sola prueba.

- [X] T036 [US4] Agregar `@avances/cli` (`workspace:*`) a `devDependencies` de `apps/portal/package.json` (bloque mínimo, A5) y escribir `apps/portal/src/lib/server/ingest/branches.test.ts`: con el helper de repos de T021, `createTestD1` (T026) y `seedIngestFixtures` (T028), correr `run(['push'], deps)` del CLI con un `fetch` falso que entrega la petición a `handleIngest`; push de la rama `003-carrito` con 12/20, push de `main` sin tocar ese spec (no lo envía; estado sigue 12/20 en la rama `003-carrito`), merge a `main` con 20/20 (estado `done`, rama `main`) (SC-003)

**Checkpoint**: US1 a US4 completas; el flujo de datos de la v1 funciona en local.

---

## Phase 7: User Story 5 - Un repo de cliente adopta el portal en minutos (Priority: P2)

**Goal**: archivo único del CLI, plantillas y guía de adopción.

**Independent Test**: escenarios 1 a 5 de US5 (quickstart §2 y §4).

- [X] T037 [US5] Implementar `packages/cli/scripts/bundle.ts` con `buildBundle()` (esbuild `platform: 'node'`, `format: 'esm'`, `target: 'node24'`, `minifySyntax`, `minifyWhitespace`, `legalComments: 'none'`, `write: false`, banner con la cabecera de §4 con la versión de `packages/cli/package.json` y `createRequire`, research R3) y el script `bundle` en `packages/cli/package.json` que escribe `templates/avances.mjs`
- [X] T038 [US5] Generar `templates/avances.mjs` con `pnpm bundle` y versionarlo
- [X] T039 [US5] Escribir `packages/cli/src/bundle.test.ts`: (a) `buildBundle()` es idéntico a `templates/avances.mjs`, si no falla con "templates/avances.mjs está desactualizado. Corre pnpm bundle"; (b) copia el archivo a un directorio temporal sin `node_modules` ni `package.json` y comprueba la primera línea, `--version`, `validar` y `push --dry-run` sobre un repo de prueba (FR-017, FR-018)
- [X] T040 [P] [US5] Crear `templates/github-workflow.yml` igual a §4.2 de la especificación técnica (con `actions/checkout@v7` y `actions/setup-node@v7`, research R9)
- [X] T041 [US5] Crear `templates/avances.yml` con un ejemplo de todos los campos de §2 comentado en español, y una prueba en `packages/cli/src/templates.test.ts` que lo valida con `avancesConfigSchema` y comprueba que `templates/github-workflow.yml` (T040) corre `node .github/avances.mjs push` con `fetch-depth: 0`, Node 24 y las tres variables de §4.2
- [X] T042 [P] [US5] Reescribir `templates/README.md` en español: qué copiar y dónde (`.github/avances.mjs`, `.github/workflows/avances.yml`, `.avances.yml`), secreto `AVANCES_TOKEN`, arranque sin token, "usa `push --all` la primera vez" desde "Run workflow" (el primer push a `main` de un repo nuevo no envía nada, caso límite del spec), cómo actualizar `avances.mjs` (FR-019)

**Checkpoint**: un repo de cliente puede adoptar el portal sin instalar nada (SC-001).

---

## Phase 8: User Story 6 - El portal reporta su propio avance (Priority: P3)

**Goal**: el repo del portal usa su propio CLI en cada push.

**Independent Test**: escenarios 1 y 2 de US6.

- [X] T043 [US6] Crear `.github/workflows/avances.yml` del portal: la plantilla de §4.2 con `run: node templates/avances.mjs push ...` (FR-028)
- [X] T044 [US6] Agregar a `packages/cli/src/templates.test.ts` dos pruebas sobre la raíz del repo del portal (FR-029): `validar` termina con código 0, y `push --all --dry-run` termina con código 0 con un payload que cumple `ingestPayloadSchema` y ningún `items[].text` de más de 500 (cierra el riesgo de líneas largas de `plan.md`: `specs/001-base/tasks.md` tiene una de 1050); ajustar el `.avances.yml` de la raíz si algún título o spec cambió

**Checkpoint**: todas las historias completas.

---

## Phase 9: Polish & Cross-Cutting Concerns

- [X] T045 Revisar que `docs/contexto/especificacion-tecnica.md` (§3.1, §3.2, §4.1, §4.2, §5, §5.1, §6) coincide con lo implementado y corregir en este PR cualquier diferencia, anotándola como desviación para el handoff
- [X] T046 Regenerar `templates/avances.mjs` como último cambio de código y correr `pnpm check`, `pnpm test` y `pnpm lint` en verde desde un clon limpio, midiendo tiempos de las pruebas de ingesta
- [X] T047 Recorrer `specs/003-ingesta/quickstart.md` de punta a punta (§1 a §6, incluido el envío real con `pnpm dev` y el seed) y corregirlo donde no coincida
- [X] T048 Escribir `docs/handoff/003-ingesta.md` desde `docs/handoff/_plantilla.md` (resolución de cada riesgo del plan, desviaciones, lo que 004 y 005 necesitan: `progress.ts`, `token.ts`, formas de `detail_json`; para 005, que la primera config `activo` reabre un proyecto cerrado sin config; para 006, que un `push --all` inicial genera un `status_changed` por spec; cómo quedaron `testing/d1.ts`, el alias de `cloudflare:workers` y los choques con 002 según A1, A2 y A5; pendiente fuera de alcance: `.github/workflows/ci.yml` sigue en `checkout@v4`/`setup-node@v4`) y actualizar la fila de 003 y la bitácora en `docs/ESTADO.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: sin dependencias.
- **Foundational (Phase 2)**: depende de Setup; bloquea todas las historias.
- **US1 (Phase 3)**: depende de Foundational.
- **US2 (Phase 4)**: depende de US1 (`repo.ts`, `run`, validación previa).
- **US3 (Phase 5)**: depende solo de Foundational; puede ir en paralelo con US1 y US2.
- **US4 (Phase 6)**: depende de US2 (T021, T025) y US3 (T026, T028, T032).
- **US5 (Phase 7)**: depende de US2 (el bundle debe incluir `push`).
- **US6 (Phase 8)**: depende de US5 (usa `templates/avances.mjs` y `templates.test.ts`).
- **Polish (Phase 9)**: depende de todo lo anterior.

### Within Phases

- Phase 2: T004 antes de T005 y T010; T006–T008 antes de T009; T005 antes de T010, T011, T013 y
  T014; T008 antes de T011 y T013; T007 antes de T009 y T010; T015 al final.
- US3: T026 primero (cierra el riesgo principal), T027 en paralelo con ella; T028 después de T026;
  T029 y T030 en paralelo; T031 → T032 → T033 → T034; T035 en cualquier momento.
- US5: T037 → T038 → T039; T040 → T041; T042 en paralelo con todas.

### Parallel Opportunities

```text
Phase 2:  T004 · T006 · T007 · T008 · T012   (archivos distintos de core, sin dependencias entre sí)
US1 ∥ US3 tras Phase 2: un agente en packages/cli, otro en apps/portal
US3:      T026 · T027 · T029 · T030 · T035
US5:      T040 · T042 (en paralelo con T037–T039)
```

---

## Implementation Strategy

### MVP

Phase 1 + Phase 2 + US1: el repo del primer cliente ya puede copiar el CLI (aunque sea sin bundle
final) y validar su `.avances.yml` mientras el resto avanza. Con US2 + US3 + US4 el flujo de datos de
la v1 queda completo; US5 lo hace adoptable sin instalar nada (necesario para el 14 de diciembre);
US6 es el cierre.

### Incremental Delivery

1. Setup + Foundational → core probado.
2. US1 → `validar`.
3. US2 y US3 (en paralelo) → envío y recepción.
4. US4 → prueba de ramas de punta a punta.
5. US5 → `templates/` listo para repos de cliente.
6. US6 + Polish → auto-reporte, handoff y PR.
