---

description: "Lista de tareas de 009-conexion-github"
---

# Tasks: Conexión del repositorio con GitHub

**Input**: Documentos de diseño en `specs/009-conexion-github/`

**Prerequisites**: plan.md, spec.md, research.md (V1 a V19, R1 a R17), data-model.md,
contracts/webhook.md, contracts/github-reading.md, contracts/admin-github.md,
contracts/github-app.md, quickstart.md. Decisiones T100 a T130 en `docs/contexto/decisiones.md`.

**Implementa**: Claude Code, Opus 5.5 · `high` (decidido por el dueño). Lee `AGENTS.md`,
`docs/handoff/003-ingesta.md`, `docs/handoff/005-admin.md`, `docs/handoff/007-admin-web.md` y
`docs/handoff/008-ayuda-admin.md` antes de empezar.

**Tests**: incluidos. Es un spec de seguridad: la constitución (VIII) pide pruebas de core y de la
frontera (firma, admin, aislamiento), y el spec pide pruebas de SC-003 a SC-007. Sin red: GitHub se
simula con el falso de T011 (R14).

**Organization**: base compartida y luego una fase por historia (US1 y US2 son P1; US3, US4 y US6
son P2; US5 es P3).

**Regla del repo (obligatoria)**: **una tarea por commit**, marcada en `tasks.md` **en el mismo commit
que la implementa** (`AGENTS.md`). Las tareas que solo verifican se marcan en un commit propio con lo
que se anotó. Mensaje: `feat(009): …`, `test(009): …`, `refactor(009): …`, `docs(009): …`, terminado
con la línea `Co-Authored-By` de tu agente. Cada tarea lleva sus pruebas en el mismo commit, salvo que
diga otra cosa.

**Lint**: ESLint aplica las reglas estrictas de tipos también a las pruebas (nada de `async` sin
`await`, ni `String(x)` sobre valores que no son texto, ni aserciones innecesarias). Cada fase termina
con `pnpm lint`.

**Pruebas y RAM**: la laptop tiene 14 GB. Mientras implementas, corre solo el archivo que tocaste
(`pnpm --filter @avances/portal exec vitest --run <ruta>`; en core y cli, `pnpm --filter
@avances/core exec vitest --run <ruta>`). La suite completa, Playwright, Lighthouse y el build van al
final (T048 a T052), uno a la vez y con `VITEST_MAX_WORKERS=2`. Antes de cualquiera,
`pgrep -af "(bin/vitest|playwright|lighthouse)"`; si hay algo de otro worktree, espera.

**Seguridad (no negociable)**: nunca escribas en código, pruebas, registros ni commits una llave, un
token o un secreto real. Las pruebas generan su propia llave RSA y su propio secreto. Los secretos de
la App real los carga el dueño en su terminal (`contracts/github-app.md`); no los pidas por el chat.

**Prohibido**: migraciones remotas, `pnpm ci:deploy`, `wrangler deploy`, push y PR. La única
dependencia nueva es `yaml` 2.9.1 en `packages/core` (ya está en el lockfile por el CLI).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes)
- **[Story]**: historia del spec (US1 a US6)
- Rutas relativas a la raíz del repo

---

## Phase 1: Setup

- [X] T001 Verifica el entorno y anota el punto de partida para el handoff:
  - `pnpm install --frozen-lockfile`.
  - `apps/portal/.dev.vars` desde `.dev.vars.example`, **solo si no existe** (si existe, no lo abras ni
    lo sobrescribas) (`BETTER_AUTH_SECRET` y `ADMIN_TOKEN` con
    `openssl rand -base64 32`, `PUBLIC_ORIGIN=http://localhost:5173`).
  - `pnpm db:migrate:local && pnpm db:seed:local`, `pnpm check` y el conteo de pruebas de core, cli y
    portal.
  - Este commit solo marca la tarea.
- [X] T002 Configuración de la App (R6, T111, T129):
  - `GITHUB_APP_CLIENT_ID` y `GITHUB_APP_SLUG` como `""` en `vars` de `apps/portal/wrangler.jsonc`, sin
    tocar `secrets.required`.
  - Las cuatro piezas comentadas en `apps/portal/.dev.vars.example`, con la nota de que las secretas
    no van al repo.
  - Script `apps/portal/scripts/local-config.ts`: genera `wrangler.local.jsonc` a partir de
    `wrangler.jsonc` agregando solo los nombres `GITHUB_APP_PRIVATE_KEY` y `GITHUB_WEBHOOK_SECRET` a
    `secrets.required`; nunca lee ni copia valores de secretos. El archivo va en `.gitignore`.
  - `dev` y `preview` lo generan y lo usan (en `dev`, `platformProxy.configPath` del adapter, solo si
    el archivo existe); `platformProxy.envFiles` sale de una variable de entorno que solo ponen las
    pruebas (`.dev.vars.e2e`). `build`, `gen`, `ci:deploy` y Workers Builds siguen con
    `wrangler.jsonc`.
  - Prueba del script (solo cambia `secrets.required`). Comprueba con un valor falso en
    `.dev.vars.e2e` que `dev` y `preview` exponen las dos secretas y usan la misma D1 local de
    `.wrangler/`; anótalo.
  - `pnpm gen` y `pnpm check` en verde.

---

## Phase 2: Foundational (bloquea todas las historias)

- [X] T003 Esquema y migración aditiva (R13, T117):
  - En `apps/portal/src/lib/server/db/schema.ts`, las tablas `github_installations`,
    `github_repositories`, `github_connections` y `github_deliveries`, y la columna `snapshots.source`,
    con exactamente las columnas, tipos, unicidades e índices de `data-model.md`. En particular:
    `github_connections.project_id` y `github_connections.repo_id` únicos,
    `github_connections.needs_full_read` con default false, `github_connections.connected_by` con
    `set null`, `github_connections.project_id` con `onDelete: 'cascade'`,
    `github_connections.owner_id`, `github_connections.read_started_at`,
    `github_installations.account_id`, `github_repositories.installation_id` indexado, `github_deliveries.received_at`
    indexado y `snapshots.source` not null con default `'token'`.
  - `pnpm db:generate --name conexion_github` → `apps/portal/migrations/0001_conexion_github.sql`. Revisa que solo tenga
    `CREATE TABLE`, `CREATE INDEX` y `ALTER TABLE … ADD COLUMN`.
  - `pnpm db:migrate:local` y amplía la prueba del esquema
    (`apps/portal/src/lib/server/db/schema.test.ts` o la existente) para las tablas nuevas.
- [X] T004 [P] `parseAvancesYaml(text)` en `packages/core/src/yaml.ts`, con `yaml` 2.9.1 en
  `packages/core/package.json` (`contracts/github-reading.md`):
  - Devuelve las mismas líneas de error que hoy arma `readConfig` en `packages/cli/src/repo.ts`, para
    YAML roto y para la config fuera del esquema, y `declaredIds` cuando falla (pasa `declaredIdsOf`
    a core; la salida del CLI no cambia).
  - Exporta desde `packages/core/src/index.ts` y actualiza `index.test.ts`.
  - Prueba en `packages/core/src/yaml.test.ts` con los casos de `readConfig`. La regla de `index.test.ts`
    (sin `node:`, `Buffer` ni `process.`) sigue en verde.
- [X] T005 [P] `toPayloadSpec(reading, entry)` en `packages/core/src/payload-spec.ts`:
  - `items` solo con `entry?.detalle === true` (principio III).
  - Exporta desde `index.ts`.
  - Prueba en `payload-spec.test.ts`: técnico, `detalle: false`, sin entrada y normal.
- [X] T006 El CLI usa core:
  - `packages/cli/src/repo.ts` (`readConfig`) llama a `parseAvancesYaml`.
  - `packages/cli/src/push.ts` llama a `toPayloadSpec`.
  - Salida y mensajes idénticos: las pruebas del CLI no cambian.
  - `pnpm bundle` regenera `templates/avances.mjs`. Si `bundle.test.ts` o las pruebas de versión lo
    exigen, sube la versión de parche y anótalo para el handoff.
- [X] T007 `applyIngest` (R1, T106) en `apps/portal/src/lib/server/ingest/service.ts`:
  - Corrección heredada de 003 (T130): D1 admite 100 parámetros por consulta. Trocea el insert de
    `events` y la consulta de `spec_states` (`inArray`), dentro del mismo `db.batch` atómico y sin
    cambiar respuestas de `/api/ingest`; pruebas con más de 100 specs y con 13 o más eventos. Anótalo
    para el handoff.
  - Pasos 6 a 9 de §5.1, lectura de `spec_states`, `planIngest` y un solo `db.batch`, con `IngestSource`
    (`token` o `github`).
  - `handleIngest` delega en ella y conserva firma, orden y respuestas.
  - En `plan.ts`, la actualización de `ingest_tokens.last_used_at` solo existe con origen `token`, y
    `snapshots.source` (`data-model.md` → `snapshots.source`) sale del origen.
  - Las pruebas de 003 (`service.test.ts`, `server.test.ts`) pasan **sin cambios**. Agrega pruebas de
    `applyIngest` con origen `github`: no toca `ingest_tokens`, `source = 'github'` y mismos eventos.
- [X] T008 [P] `isTokenRoute` en `apps/portal/src/lib/server/auth/hook.ts` reconoce la ruta exacta
  `^/api/github/webhook$`, no el prefijo (sin sesión ni Better Auth), con su prueba junto a las
  existentes del hook (`/api/github/otra` y `/api/github/webhook/x` sí leen sesión).
- [X] T009 [P] `readGithubAppConfig(env)` en `apps/portal/src/lib/server/github/config.ts`: devuelve
  `null` si falta o está vacía cualquiera de las cuatro piezas (R6). Declara su propio tipo de entrada
  con las piezas opcionales (las secretas no salen en `worker-configuration.d.ts`, T129). Prueba en
  `config.test.ts`.
- [X] T010 [P] `importAppKey` y `createAppJwt` en `apps/portal/src/lib/server/github/jwt.ts` (R6, V1,
  V6):
  - Conversión de PKCS#1 a PKCS#8 y PEM con `\n` escritos.
  - JWT RS256 con `iat` = ahora − 60 s, `exp` = ahora + 9 min, `iss` = client ID.
  - Prueba en `jwt.test.ts` con llaves generadas en la prueba (`generateKeyPairSync`, en PKCS#1 y
    PKCS#8): la firma se verifica con la llave pública y una llave inválida da un error tipado.
- [X] T011 Falso de GitHub para pruebas en `apps/portal/src/lib/server/github/fake-github.ts` (R14):
  - Un `fetch` en memoria con repos (árbol por commit, blobs, commits, comparación,
    `GET /repos/{o}/{r}`), instalaciones, repos por instalación y emisión de tokens.
  - Registra cada petición y falla si falta una cabecera obligatoria (`Authorization`, `User-Agent`,
    `X-GitHub-Api-Version: 2026-03-10`).
  - Permite simular `404`, `403` con `retry-after`, `5xx` y `truncated`.
  - Helper para armar un repo desde un objeto `{ ruta: contenido }`.
- [X] T012 Cliente REST en `apps/portal/src/lib/server/github/client.ts` (`contracts/github-reading.md`,
  R6):
  - Cabeceras de R6 y URL base fija.
  - `GithubError` con `kind`.
  - `installationToken(installationId, repoId?)` con `repository_ids` y
    `permissions: { contents: 'read', metadata: 'read' }` cuando hay repo, y solo
    `{ metadata: 'read' }` sin repo (sincronización), sin validar el largo del token (V7).
  - `GithubError` no guarda cabeceras ni cuerpo de la respuesta (T127).
  - `listInstallations` y `listInstallationRepos` paginados de 100.
  - Prueba en `client.test.ts` contra el falso: cabeceras, cuerpo del token, paginación y cada tipo
    de error.
- [X] T013 `getGithubDeps()` en `apps/portal/src/lib/server/platform.ts`: `db`, config de la App,
  `fetch`, `waitUntil` y `now`. Es el único lugar nuevo que importa `cloudflare:workers`.
- [X] T014 [P] Códigos de error nuevos de administración:
  - En `apps/portal/src/lib/server/admin/errors.ts`: `repo_not_available`, `repo_already_connected`,
    `project_already_connected` y `github_not_configured`, con su estado HTTP.
  - Claves `admin_error_*` en `apps/portal/messages/es.json` con los textos de
    `contracts/admin-github.md`, junto al bloque `admin_error_*` existente.

**Checkpoint**: archivos de la fase en verde, pruebas de 003 sin cambios en verde y `pnpm lint`.

---

## Phase 3: User Story 1 · Conectar un repo a un proyecto (P1) 🎯 MVP

**Goal**: el admin conecta un repo disponible y el portal lee la rama principal completa.

**Independent Test**: con el falso de GitHub, sincronizar, conectar un repo con dos specs al proyecto
`demo` y ver los dos specs en `loadProjectView`.

- [X] T015 [US1] Lector en `apps/portal/src/lib/server/github/reader.ts` (R4, R5, T109, T122):
  - `readCommit` sigue commit → árbol raíz → árbol de `specs` recursivo y devuelve la entrada de
    `.avances.yml`, cada carpeta con su SHA, `hasSpec`, `hasPlan` y la entrada de `tasks.md`, y las
    entradas no admitidas. `truncated` da el error `tree_truncated`.
  - `readBlob(reading, 'config' | { specId })`: ruta y SHA salen del árbol leído; exige `blob` con modo
    `100644` o `100755`; tipo raw; tope de 1 MB (`file_too_large`). No acepta rutas de quien llama.
  - `unsupported_entry`: `.avances.yml` o `specs/<id>/tasks.md` como enlace simbólico (`120000`),
    `specs/<id>` como submódulo (`160000`) o enlace, y `specs` como enlace o submódulo.
  - Prueba en `reader.test.ts`: solo se piden los blobs de `.avances.yml` y `tasks.md` del árbol
    (spec inexistente da error sin pedir nada), tope, cada caso de `unsupported_entry`, modo
    ejecutable admitido y árbol truncado.
- [X] T016 [US1] `readRepo(deps, connection, { kind: 'full' })` en
  `apps/portal/src/lib/server/github/read-repo.ts` (`contracts/github-reading.md`):
  - Token limitado al repo.
  - `GET /repos/{o}/{r}` para la rama principal y el nombre vigente
    (`data-model.md` → `github_connections.default_branch`, `github_connections.repo_full_name`). Si
    el `id` devuelto no es `repo_id` → `no_access` sin leer más; si `owner.id` no es `owner_id` →
    `no_access` con `owner_changed` (T123, T127).
  - Lectura del commit, validaciones 1 a 5 en orden, `IngestPayload` con los campos de la tabla final
    de `data-model.md` y `applyIngest` con origen `github`.
  - Estado de la conexión según R11 (`github_connections.last_attempt_at`, `last_read_at`,
    `read_started_at`, `last_read_branch`, `last_read_commit`, `last_error_code`, `last_error_detail`
    ≤ 2 KB sin contenido de archivos, `last_error_at`, `needs_full_read`). La marca de T120 vive aquí:
    empezar no pone `needs_full_read`; una marca de más de 45 s cuenta como `timeout`.
  - A lo más 6 peticiones simultáneas a GitHub.
  - Pruebas de integración en `read-repo.integration.test.ts` con `createTestD1` y el falso: lectura
    correcta, `config_missing`, `config_invalid`, `coverage_missing`, `project_mismatch`,
    `limits_exceeded`, `unsupported_entry`, `id` de repo distinto, `owner_changed`. Ninguna falla
    escribe avance.
- [X] T017 [US1] Prueba de la regla 3 (SC-005, R9) en `read-repo.integration.test.ts`:
  - Repo con un spec `tecnico: true` y otro con `detalle: false`, cada uno con una frase única en una
    tarea.
  - Tras la lectura, la frase no aparece en ninguna columna de ninguna tabla (recorre
    `spec_states.items_json`, `snapshots.payload_json`, `events.detail_json` y
    `github_connections.last_error_detail`).
- [X] T018 [US1] `syncInstallations(deps)` en `apps/portal/src/lib/server/github/sync.ts` (R7, T112):
  - Lista instalaciones y sus repos y hace upsert en `github_installations` y `github_repositories`
    (`data-model.md` → `github_repositories.available`, `github_installations.status`,
    `github_installations.account_id`), con token de solo `metadata`.
  - Regla del mismo dueño (T123): un repo conectado que aparece bajo otra cuenta deja la conexión en
    `no_access` con `owner_changed`; bajo la misma, reactiva con `needs_full_read`.
  - Marca no disponibles los que ya no aparecen y pasa a `no_access` las conexiones afectadas.
  - Usa lotes que respetan los 100 parámetros de D1.
  - Pruebas en `sync.integration.test.ts`.
- [X] T019 [US1] Servicios en `apps/portal/src/lib/server/github/connections.ts`:
  - `listAvailableRepos` (disponibles y sin conexión), `getConnection(projectId)`,
    `connectRepo(deps, projectSlug, repoId, userId)` y `disconnectRepo(deps, projectSlug)`.
  - `connectRepo` guarda `owner_id` (T123); `listAvailableRepos` devuelve cuenta y tipo (T124).
  - Unicidad de `data-model.md` → `github_connections.project_id` y `github_connections.repo_id`, con
    los errores `repo_not_available`, `repo_already_connected` y `project_already_connected`.
  - Desconectar borra solo la fila de la conexión (T103).
  - Pruebas en `connections.integration.test.ts`, incluido que desconectar conserva `spec_states`.
- [X] T020 [US1] Textos `admin_github_*` y `admin_guide_method_*` / `admin_guide_app_files` en
  `apps/portal/messages/es.json`:
  - Exactamente los de `contracts/admin-github.md`, en un bloque propio después de las claves
    `admin_howto_*`, sin reordenar claves ajenas.
  - Plurales de `{count}` con la sintaxis de Paraglide.
- [X] T021 [US1] Página del proyecto, servidor, en
  `apps/portal/src/routes/admin/proyectos/[slug]/+page.server.ts`:
  - `load` agrega `github` (forma de `contracts/admin-github.md`; `null` sin configuración) leyendo
    solo D1.
  - Actions `conectarRepo` (conecta y lee en la misma action, R3) y `actualizarRepos`, con
    `adminAction`.
  - Pruebas en `page.server.test.ts`.
- [X] T022 [US1] Componente `apps/portal/src/lib/components/admin/GithubSection.svelte`:
  - Estados sin conexión (pasos, enlace de instalación, lista con la cuenta dueña y su tipo destacados
    antes del nombre, «Conectar»,
    «Actualizar lista», lista vacía) y conectado (repo y última lectura con `format.ts`, T52/T55).
  - Errores de formulario con `FieldError` y `describedBy`. Sin `style=`.
  - Prueba con `renderHtml` en `components.test.ts`.
- [X] T023 [US1] `apps/portal/src/routes/admin/proyectos/[slug]/+page.svelte` pinta `GithubSection`
  antes de "Tokens de ingesta" cuando `github` no es `null`. `boundary.test.ts` sigue en verde y cubre
  las actions nuevas (viewer → 404 sin escribir; sin sesión → 303).
- [X] T024 [US1] Flujo completo en `apps/portal/src/lib/server/github/flow.integration.test.ts`:
  sincronizar → conectar → `loadProjectView` del proyecto muestra los specs con su porcentaje, y un
  viewer miembro los ve en `/p/[slug]` (aceptación US1).

**Checkpoint**: archivos de US1 en verde y `pnpm lint`. MVP: conectar y leer funciona sin avisos.

---

## Phase 4: User Story 2 · El avance se actualiza solo con cada push (P1)

**Goal**: un push firmado actualiza solo los specs que cambiaron, con la lógica de ramas de §4.1.

**Independent Test**: aviso de push firmado al manejador con el falso; `spec_states` cambia solo en el
spec tocado.

- [X] T025 [US2] `handleGithubWebhook` en `apps/portal/src/lib/server/github/webhook.ts`, pasos 1 a 6
  de `contracts/webhook.md` (T107):
  - Lectura del cuerpo con tope de 25 MB.
  - Firma con `crypto.subtle.verify` sobre el cuerpo crudo.
  - Esquemas zod de `push`, `installation` e `installation_repositories`.
  - Pruebas en `webhook.test.ts` (SC-003): sin cabeceras, firma de otro secreto, un byte cambiado,
    formato de firma inválido, cuerpo grande y JSON roto. En cada caso, cero filas nuevas en todas
    las tablas y ninguna petición al falso.
- [X] T026 [US2] Entregas repetidas (R8, T113) en `webhook.ts`:
  - `INSERT … ON CONFLICT DO NOTHING` en `github_deliveries` (`data-model.md` →
    `github_deliveries.delivery_id`); `200 duplicate`.
  - Borra las de más de 7 días.
  - Pruebas: la misma entrega dos veces lee una sola vez.
- [X] T027 [US2] Ruta `apps/portal/src/routes/api/github/webhook/+server.ts`:
  - `POST` con `getGithubDeps()`; `fallback` → `405` JSON con `Allow: POST`; `500 internal_error` ante
    excepciones.
  - Prueba en `server.test.ts`: cabeceras de seguridad y `x-robots-tag: noindex` en todas las
    respuestas.
- [X] T028 [US2] `chooseBase` en `reader.ts` con la tabla de R4 y T102:
  - Push normal, `created`, `forced`, `before` que da `404`, comparación con `404`/`422` (lectura
    completa de la rama), rama principal sin cambios, etiqueta y rama borrada.
  - Prueba de cada caso en `reader.test.ts`.
- [X] T029 [US2] `readRepo` en modo push en `read-repo.ts`:
  - Compara los SHA de las carpetas de `specs/` y del blob de `.avances.yml` entre la base y `after`.
  - Ignora carpetas que ya no existen (como el CLI) y no guarda ni baja nada si no hay cambios.
  - Si hay cambios, baja el `.avances.yml` de `after` y lo usa para `checkCoverage`, `toPayloadSpec` y
    `project` (T121); el payload lleva `config` solo si su blob cambió respecto de la base.
  - Pruebas: un `tasks.md` cambiado solo actualiza su spec (aceptación US2-1); cambios fuera de
    `specs/` no guardan nada (US2-2); `.avances.yml` con fecha nueva genera `date_changed` (US2-3);
    rama nueva (US2-4); push forzado (US2-5).
- [X] T030 [US2] Despacho del push en `webhook.ts` (`contracts/webhook.md`, "Lectura de un push"):
  - `202` siempre, con la lectura en `waitUntil`.
  - Búsqueda de la conexión por `repo_id`; etiquetas y ramas borradas se ignoran;
    `repository.owner.id` distinto de `owner_id` → `no_access` con `owner_changed`.
  - Actualiza `github_connections.repo_full_name` y `github_connections.installation_id` desde el
    aviso.
  - Al empezar solo marca `read_started_at` (pasos 3 y 4 del contrato, T120).
  - Pruebas: la misma respuesta para un repo conectado y uno sin conectar (FR-013), un repo
    `no_access` no se lee, y **dos pushes casi simultáneos** a ramas distintas (el segundo llega con
    la primera lectura sin terminar): el segundo no hace lectura completa y no pisa el avance de la
    rama del primero con la copia de la principal.
- [X] T031 [US2] Prueba comparativa CLI/App (SC-004) en
  `apps/portal/src/lib/server/github/parity.integration.test.ts`:
  - Arma un repo git temporal con specs (uno técnico).
  - Caso incremental con config divergente: la rama pone `detalle: false` en un spec y la config
    guardada dice `true` (el push no cambia `.avances.yml` respecto de su base); por los dos caminos no
    se guarda texto de ese spec en ninguna tabla.
  - Corre `buildPush` del CLI con `--all` y entrega su payload a `applyIngest` con origen `token`.
  - En otra D1, sirve el mismo contenido con el falso y corre `readRepo` completo.
  - Compara `spec_states`, `events` y `payload_json`, ignorando ids, fechas, `sentAt` y `source`.

**Checkpoint**: archivos de US2 en verde y `pnpm lint`.

---

## Phase 5: User Story 3 · Estado de la conexión y corrección de problemas (P2)

**Goal**: el admin ve la última lectura o el último error en español y puede volver a leer todo.

**Independent Test**: romper `.avances.yml` en el falso, push, ver el error en el `load`; arreglarlo y
«Volver a leer todo» → correcto.

- [X] T032 [US3] Errores de GitHub en `read-repo.ts` (`contracts/github-reading.md`, R11):
  - `404` → `no_access` (la conexión pasa a `no_access` solo si tampoco se puede crear el token).
  - Una prueba espía `console.*` en lectura correcta, cada falla y un aviso rechazado: nunca aparecen
    el token de instalación, el JWT, el PEM, el secreto del webhook ni el cuerpo del aviso; y
    `GithubError` no lleva cabeceras ni cuerpo de respuesta (T127).
  - `403`/`429` → `github_rate_limited`; `5xx` o red → `github_unavailable`; `401` o llave inválida →
    `app_misconfigured`; cualquier otra cosa → `internal_error`.
  - Pruebas de cada uno con el falso.
- [X] T033 [US3] Autocurado (T104, R8) en `webhook.ts` y `read-repo.ts`:
  - Si `github_connections.needs_full_read` estaba en true (falla, `timeout` detectado o
    reactivación), primero la lectura completa y luego el push.
  - Qué borra cada final según R11 (una incremental no borra `needs_full_read`; solo se borra la marca
    propia).
  - Con más de 150 specs en el árbol, la completa no corre en `waitUntil`: `limits_exceeded` y queda
    pendiente para «Volver a leer todo» (T125).
  - Una lectura fallida borra la fila de su entrega para que un reenvío manual se procese.
  - Pruebas: falla → `needs_full_read`; siguiente push → lectura completa (aceptación del edge case
    "GitHub no responde"); marca de más de 45 s → `timeout` y completa; marca reciente → incremental;
    151 specs → `limits_exceeded` en el push y correcto con la action.
- [X] T034 [US3] Action `releerRepo` en `+page.server.ts` (`adminAction`; con `no_access` responde
  `repo_not_available`) y botón «Volver a leer todo» con su ayuda en `GithubSection.svelte`. Pruebas
  en `page.server.test.ts`.
- [X] T035 [US3] Errores en `GithubSection.svelte`:
  - Título con fecha, texto del código y detalle como lista cuando aplica (specs sin entrada, líneas
    de YAML, archivo).
  - Línea "El avance guardado antes no cambió…".
  - "Todavía no hay una lectura correcta" cuando aplica.
  - El `load` muestra `timeout` si `read_started_at` tiene más de 45 s, sin escribir (T120).
  - Pruebas con `renderHtml` para cada código de R11.

**Checkpoint**: archivos de US3 en verde y `pnpm lint`.

---

## Phase 6: User Story 4 · Desconectar y cambios de acceso en GitHub (P2)

**Goal**: desconectar con confirmación; los cambios de acceso en GitHub se reflejan sin perder avance.

**Independent Test**: aviso `installation_repositories.removed` → `no_access`; `added` → `active` con
lectura completa pendiente; desconectar conserva `spec_states`.

- [X] T036 [US4] `applyInstallationEvent(deps, event)` en `sync.ts` con la tabla de R10 (T114):
  `created`, `deleted`, `suspend`, `unsuspend`, `new_permissions_accepted`, `added` y `removed`.
  Incluye la reactivación por id del repo en otra instalación (`github_connections.installation_id`),
  solo si la cuenta es la de `owner_id`; si no, `no_access` con `owner_changed` (T123).
  Pruebas en `sync.integration.test.ts`.
- [X] T037 [US4] Despacho de `installation`, `installation_repositories`, `ping` y otros eventos en
  `webhook.ts`: se aplican antes de responder `200` (`contracts/webhook.md`). Pruebas en
  `webhook.test.ts`.
- [X] T038 [US4] Action `desconectarRepo` en `+page.server.ts` con la confirmación en dos pasos de
  T81: primer envío → `ConfirmPanel` con `admin_github_confirm_disconnect_*`; con `confirmar=si` →
  `disconnectRepo`. Pruebas: el primer envío no cambia nada; confirmar borra la conexión y conserva el
  avance.
- [X] T039 [US4] Estado `no_access` en `GithubSection.svelte` (`admin_github_no_access`; sin «Volver a
  leer todo» activo) y botón «Desconectar». Prueba con `renderHtml`.

**Checkpoint**: archivos de US4 en verde y `pnpm lint`.

---

## Phase 7: User Story 6 · Instancia propia (P2)

**Goal**: sin App configurada todo funciona como antes; con la guía, otra persona registra su App.

**Independent Test**: sin las cuatro piezas, la sección no aparece y el webhook responde `404`.

- [X] T040 [US6] Pruebas de "sin configurar" (FR-008):
  - `load` devuelve `github: null` y la página no pinta la sección (`page.server.test.ts`).
  - Las actions nuevas responden `github_not_configured`.
  - `POST /api/github/webhook` → `404` JSON sin tocar D1 (`server.test.ts`).
- [X] T041 [US6] Guía `docs/guias/github-app.md` en español, a partir de `contracts/github-app.md`:
  - Valores exactos, carga de secretos por el dueño, `.dev.vars` local, rotación y la alternativa de
    la llave en una línea.
  - Al principio, en lenguaje simple, qué es la App y qué puede leer.
- [X] T042 [P] [US6] `templates/README.md`:
  - "Conectar con la App de GitHub" como camino principal, con la guía para el desarrollador (instalar
    la App, elegir repos, qué necesita el repo: `.avances.yml` y `specs/`).
  - El workflow con token queda como alternativa, sin cambiar sus instrucciones.

**Checkpoint**: archivos de US6 en verde y `pnpm lint`.

---

## Phase 8: User Story 5 · El método con token sigue funcionando (P3)

**Goal**: el token sigue igual y la página avisa cuando hay dos caminos.

**Independent Test**: proyecto con token vigente y repo conectado → aviso visible; sin tokens → sin
aviso.

- [X] T043 [US5] Aviso de dos caminos (T103):
  - `activeTokens` en el `load`.
  - `admin_github_two_paths` en `GithubSection.svelte` solo con conexión y tokens vigentes.
  - Pruebas en `page.server.test.ts` y `components.test.ts`.
- [X] T044 [US5] Guía "Conectar el repo" (`apps/portal/src/lib/components/admin/RepoGuide.svelte`,
  008):
  - Con la App configurada, primero "Con la App de GitHub (recomendado)" y luego, plegado, "Con token
    y workflow (alternativa)" con los pasos actuales (`contracts/admin-github.md`).
  - Sin la App, la guía queda exactamente igual que hoy.
  - Pruebas con `renderHtml` en los dos casos.
- [X] T045 [US5] Verificación de compatibilidad (FR-023, SC-006). Corre por separado, con la
  comprobación de RAM:
  - Las pruebas de `apps/portal/src/lib/server/ingest/`, `routes/api/ingest/`,
    `lib/server/admin/` y `routes/admin/`.
  - Toda la suite de `packages/cli`.
  - Confirma que ningún archivo de prueba de 003, 005 o 007 cambió (`git diff main --stat --`
    sobre esos archivos) salvo los que este plan nombra, y anota el resultado. Commit solo de marca.

**Checkpoint**: `pnpm lint`.

---

## Phase 9: Polish & Cross-Cutting Concerns

- [X] T046 Prueba de navegador en `apps/portal/e2e/admin.e2e.ts` (`contracts/admin-github.md`,
  "Pruebas obligatorias"):
  - Siembra en la D1 local una instalación, repos y una conexión con error.
  - Las pruebas de navegador usan su propio archivo, `apps/portal/.dev.vars.e2e` (ignorado por git),
    con `BETTER_AUTH_SECRET`, `ADMIN_TOKEN`, `PUBLIC_ORIGIN=http://localhost:5174` y una App de prueba
    (llave generada, nunca real); `playwright.config.ts` pasa la variable de T002 al servidor. **No
    abras, leas ni sobrescribas `.dev.vars`** (T127, T129).
  - El job `navegador` de `.github/workflows/ci.yml` escribe `.dev.vars.e2e` en vez de `.dev.vars`.
  - La sección se ve con el error traducido, «Desconectar» pide confirmación y cancelar no cambia
    nada; sin JavaScript y a 360 px.
  - Actualiza `e2e/lighthouse.ts` si hace falta para medir `/admin/proyectos/demo` con la sección
    visible.
- [X] T047 Actualiza la documentación:
  - Regla 4 de `AGENTS.md` y principio IV de `.specify/memory/constitution.md`: "un token o un repo
    conectado solo escribe en su proyecto" (anota la enmienda en `decisiones.md` y sube la versión de la
    constitución).
  - `AGENTS.md`: Stack, "App de GitHub
    opcional por instancia (spec 009)"; estructura, `lib/server/github/`.
  - Revisa que `docs/contexto/especificacion-tecnica.md` (§1, §4.3, §5.4, §6, §9, §10, §11)
    coincida con lo implementado. Si algo cambió, corrígelo aquí y regístralo como desviación.
- [X] T048 Comprobación de RAM y luego `pnpm check`, `VITEST_MAX_WORKERS=2 pnpm test` y `pnpm lint`
  completos en verde. `pnpm bundle && git status --short` sin cambios. Anota los números de pruebas
  (core, cli y portal).
- [X] T049 `pnpm test:e2e` (con `PUBLIC_ORIGIN=http://localhost:5174`) en verde. Anota el resultado.
- [X] T050 `pnpm test:a11y`: accesibilidad ≥ 95 en todos los perfiles, incluida
  `/admin/proyectos/demo` con la sección de GitHub. Corrige lo que baje y anota las puntuaciones.
  Vuelve `PUBLIC_ORIGIN` a 5173.
- [X] T051 Verificación manual (quickstart §1), con `.dev.vars.e2e` para la configuración de prueba
  (no toques `.dev.vars`). Anota todo para el handoff:
  - `pnpm dev` sin configuración de App: sin sección y webhook `404`.
  - Con la configuración de prueba, un `curl` con un cuerpo de `ping` firmado con el secreto de
    prueba (calculado con `openssl dgst -sha256 -hmac`) → `200`; con la firma alterada → `401`.
  - `pnpm build && pnpm --filter @avances/portal preview`: el mismo `curl` con
    `Content-Type: application/json` y sin `Origin` no recibe el `403` de CSRF (V9).
- [X] T052 Prueba con la App real (quickstart §4). **Depende del dueño**:
  - Pídele que registre la App de `avances.astel.mx` con `docs/guias/github-app.md` y que cargue las
    piezas secretas en su `.dev.vars`; no pidas ni escribas secretos. **Después de que el dueño ponga
    secretos reales en `.dev.vars`, ningún agente abre, lee ni sobrescribe ese archivo** (T127): solo
    se arranca `pnpm dev` y se mira el resultado.
  - Pon el client ID y el nombre corto que te dé en `vars` de `apps/portal/wrangler.jsonc` y regenera
    los tipos.
  - Recorre quickstart §4 y anota los resultados, en especial V1, V13 y V14.
  - Si el dueño no puede en esta sesión, deja la tarea sin marcar, explícalo en el handoff y avisa
    por `ask`/`worker_done`.
- [X] T053 Escribe `docs/handoff/009-conexion-github.md` desde `docs/handoff/_plantilla.md`:
  - Qué quedó hecho y cómo probarlo, con los resultados de T001, T045 y T048 a T052.
  - La corrección heredada de 003 (T130).
  - Decisiones, desviaciones y riesgos, incluidos los de `plan.md` y los de §5 del quickstart, que
    quedan para el dueño después del merge.
  - "Experiencia del agente".
- [X] T054 Actualiza `docs/ESTADO.md`: la fila de 009 en "Terminado (pendiente de revisión)" con el
  conteo de tareas, y una línea en la bitácora (fecha, 009, agente y modelo, dónde quedó). Solo la
  fila y la línea de 009.

---

## Dependencies & Execution Order

- **Setup (T001, T002)** → **Foundational (T003 a T014)** → historias.
- Dentro de Foundational: T007 depende de T003 (`snapshots.source`); T006 de T004 y T005; T012 de T010
  y T011; T013 de T009 y T012.
- **US1 (T015 a T024)** depende de toda la base. Es el MVP.
- **US2 (T025 a T031)** depende de US1 (`reader.ts`, `read-repo.ts`). T031 necesita T006 (el CLI sobre
  core).
- **US3 (T032 a T035)** depende de US1 y US2 (autocurado en el webhook).
- **US4 (T036 a T039)** depende de US1 (`sync.ts`, sección) y de T025 a T027 (webhook).
- **US6 (T040 a T042)** depende de US1 y de T027.
- **US5 (T043 a T045)** depende de US1. T045 va después de todas las historias.
- **Polish (T046 a T054)** al final, en orden. T048 a T050 son las suites pesadas: una a la vez.

### Parallel Opportunities

- T004 y T005 (core), T008, T009, T010 y T014 en paralelo entre sí.
- T020 (textos) en paralelo con T015 a T019.
- T041 y T042 (documentos) en paralelo con el código de US6.
- En un solo agente, hazlas en orden: varias tareas tocan `webhook.ts`, `read-repo.ts`,
  `+page.server.ts` y `GithubSection.svelte`.

### Parallel Example: Foundational

```text
T004 parseAvancesYaml (core)   ┐
T005 toPayloadSpec (core)      │
T008 isTokenRoute              │ en paralelo
T009 config.ts                 │
T010 jwt.ts                    │
T014 códigos de error          ┘
T006 (CLI sobre core) → T007 (applyIngest) → T011 → T012 → T013
```

## Implementation Strategy

- **MVP (US1):** conectar un repo y leer la rama principal completa desde `/admin`. Funciona sin
  avisos; se puede revisar antes de seguir.
- **Después US2:** los avisos de push, que dan la actualización automática que pidió el dueño.
- Luego US3 y US4 (fallas y bajas visibles), US6 (instancias propias) y US5 (convivencia con el token).
- Cada fase cierra con sus pruebas por archivo y `pnpm lint`. La suite completa va solo al final.
