---

description: "Lista de tareas de 005-admin"
---

# Tasks: Alta de clientes, proyectos, invitaciones y tokens por línea de comandos

**Input**: Documentos de diseño en `specs/005-admin/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ (admin-api.md,
cli-admin.md, services.md), quickstart.md

**Implementa**: Antigravity (decisión W2); respaldo Sonnet 5.5 · `medium`.

**Tests**: incluidos. La constitución (VIII) exige pruebas en todo cambio a `packages/core` y pruebas
de integración en la frontera de autenticación; el spec pide pruebas de cada escenario de US1 a US8
(SC-007) y el flujo de punta a punta (SC-002).

**Organization**: por historia de usuario del spec, en orden de prioridad: US1, US2, US3, US4, US7
(P1), US5, US8 (P2), US6 (P3).

## Antes de empezar (si no conoces el repo)

1. Lee, en este orden: `AGENTS.md`, `docs/ESTADO.md`, `docs/handoff/002-acceso.md`,
   `docs/handoff/003-ingesta.md`, `specs/005-admin/plan.md` y los tres archivos de
   `specs/005-admin/contracts/`.
2. Trabaja en este worktree, en la rama `005-admin` (`git branch --show-current`). Corre
   `pnpm install` una vez.
3. Haz las tareas en el orden de sus números. Cada una nombra su archivo y termina con **Hecho:**, la
   condición que debe cumplirse antes de marcarla.
4. Marca la tarea (`- [x]`) en el mismo commit que la implementa. El portal lee estos checkboxes: no
   marques en bloque, ni reescribas o reordenes tareas ya marcadas.
5. Commits en español: `feat(005): ...`, `test(005): ...`, `docs(005): ...`.
6. No hagas push ni merge. No corras `pnpm db:migrate:remote`, `pnpm ci:deploy` ni `wrangler deploy`.
7. Si algo del plan no se puede cumplir, no improvises en silencio: anótalo para la sección
   "Desviaciones" del handoff (T083).

## Pruebas y memoria (acuerdo C5)

La máquina tiene 14 GB de RAM y la comparten este worktree y el de 004. Mientras implementas, corre
**solo** las pruebas del paquete que tocas:

- core: `pnpm --filter @avances/core test`
- cli: `pnpm --filter @avances/cli test`
- portal, un archivo o carpeta: `pnpm --filter @avances/portal exec vitest --run <ruta relativa a
  apps/portal>` (si cambiaste `messages/es.json`, antes `pnpm --filter @avances/portal paraglide`).
  **No** uses `pnpm --filter @avances/portal test -- <archivo>`: no filtra y corre toda la suite.

`pnpm check`, `pnpm test` y `pnpm lint` completos solo en los checkpoints marcados "suite completa" y
en la fase final.

**Comprobación C5**, antes de cada checkpoint y de cada suite completa:

```sh
pgrep -af "vitest|playwright|lighthouse"
```

Si aparece un proceso del otro worktree (su ruta contiene `004-portal`), espera a que termine y repite.
Ignora la línea del propio comando `pgrep` o del shell que lo lanzó.

## Bundle

Todo commit que toque `packages/core` o `packages/cli` incluye `templates/avances.mjs` regenerado con
`pnpm bundle`; si no, `pnpm --filter @avances/cli test` falla ("Corre pnpm bundle").

## Coordinación con 004

Aplica el acuerdo C1 a C7 de la sección "Coordinación con 004" de `plan.md`. Lo que más afecta aquí:
el bloque de `es.json` va justo después de `"page_title"` (C1); no se tocan
`apps/portal/scripts/seed-local.ts`, `apps/portal/src/lib/server/projects.ts`,
`apps/portal/src/lib/server/testing/*` ni `apps/portal/src/hooks.server.ts` (C6; se pueden importar);
solo 005 regenera `templates/avances.mjs` (C7).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes)
- **[Story]**: historia a la que pertenece (US1 a US8)

## Path Conventions

Monorepo: `packages/core/`, `packages/cli/`, `apps/portal/`, `templates/`. Imports internos de core y
cli con extensión `.ts`; en el portal, alias `#lib/...` con extensión `.js` (handoff 001).
`packages/core/src` no usa `node:*` fuera de los `*.test.ts`. Los servicios de
`apps/portal/src/lib/server/admin/` no importan `cloudflare:workers`, `$app` ni `$env`
(contracts/services.md). Los mensajes se importan con
`import { m } from '#lib/paraglide/messages.js';`.

Ojo: `apps/portal/src/lib/server/admin/projects.ts` es un archivo nuevo de 005; no es
`apps/portal/src/lib/server/projects.ts`, que no se toca.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: textos y configuración local

- [x] T001 Agregar a `apps/portal/messages/es.json` el bloque `admin_error_*`, un mensaje en español por cada código de la tabla "Códigos de error" de contracts/admin-api.md, insertado justo después de la clave `"page_title"` (acuerdo C1: nunca al final del archivo)
  - El texto de `admin_error_not_found` es fijo y no depende de la causa (llave o ruta).
  - Hecho: los 14 códigos tienen clave y `pnpm --filter @avances/portal paraglide` termina sin errores.
- [x] T002 [P] En `apps/portal/.dev.vars.example`, agregar sobre `ADMIN_TOKEN=` un comentario: se genera con `openssl rand -base64 32` y en producción es el secreto del Worker que usa `avances admin` (quickstart §2)
  - Hecho: el comentario está y `ADMIN_TOKEN=` sigue sin valor.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: esquemas compartidos, frontera de la llave, despachador sin rutas y la base del CLI admin

**⚠️ CRITICAL**: ninguna historia empieza antes de terminar esta fase

### Esquemas en core

- [x] T003 Crear `packages/core/src/admin.ts` con los esquemas zod: `displayNameSchema`, `clientSlugSchema` (= `projectSlugSchema` de `config.ts`), `PROJECT_STATUS_VALUES` y los cuerpos `createClientBodySchema`, `renameBodySchema`, `createProjectBodySchema`, `updateProjectBodySchema` (al menos uno de `status` o `name`), `memberBodySchema` y `emptyBodySchema` (acepta `{}`), todos objetos estrictos (data-model.md, "Reglas de validación")
  - Exporta también el tipo inferido de cada cuerpo (`CreateClientBody`, etc.).
  - Hecho: `pnpm --filter @avances/core check` sin errores.
- [x] T004 Agregar a `packages/core/src/admin.ts` los tipos `AdminClient`, `AdminProjectSummary`, `AdminProject`, `AdminMember`, `AdminToken`, `AdminUser`, `AdminErrorCode` y `AdminErrorBody` (data-model.md, "Formas compartidas")
  - `AdminErrorCode` incluye los 14 códigos de contracts/admin-api.md.
  - Hecho: `pnpm --filter @avances/core check` sin errores.
- [x] T005 Pruebas de los esquemas en `packages/core/src/admin.test.ts`
  - Casos: nombre con espacios al borde se recorta; 0 y 121 caracteres fallan; salto de línea falla; slug con mayúscula o de 65 caracteres falla; `updateProjectBodySchema` con `{}` falla; clave desconocida falla.
  - Hecho: `pnpm --filter @avances/core test` en verde.
- [x] T006 Exportar todo `admin.ts` desde `packages/core/src/index.ts`, en un bloque nuevo al final del archivo, y agregar los nombres a `packages/core/src/index.test.ts` si comprueba la lista de exports
  - Hecho: `pnpm --filter @avances/core test` en verde y `pnpm bundle` corrido.

### Servicios base del portal

- [x] T007 [P] Crear `apps/portal/src/lib/server/admin/deps.ts` con la interfaz `AdminDeps` (`db`, `sendEmail`, `origin`, `now`) de contracts/services.md
  - Hecho: el archivo no importa `cloudflare:workers`, `$app` ni `$env`.
- [x] T008 [P] Crear `apps/portal/src/lib/server/admin/errors.ts` con la clase `AdminError` (`code`), `ADMIN_ERROR_STATUS` (cada código de contracts/admin-api.md con su HTTP) y `adminErrorMessage(code)`, que devuelve el mensaje de T001
  - Hecho: cada código de `AdminErrorCode` tiene estado y mensaje (TypeScript lo exige con `Record<AdminErrorCode, ...>`).
- [x] T009 [P] Implementar `isAdminAuthorized(request, adminToken)` en `apps/portal/src/lib/server/admin/auth.ts` (research R4)
  - `Bearer` sin importar mayúsculas; SHA-256 de ambos valores con Web Crypto; comparación XOR sin salida temprana; `adminToken` ausente, vacío o solo espacios → `false`.
  - Hecho: la función cumple la firma de contracts/services.md.
- [x] T010 [P] Pruebas en `apps/portal/src/lib/server/admin/auth.test.ts`
  - Casos: llave correcta; incorrecta del mismo largo; incorrecta de otro largo; sin cabecera; `Basic`; llave configurada vacía con cabecera `Bearer ` vacía → `false`.
  - Hecho: `pnpm --filter @avances/portal exec vitest --run src/lib/server/admin/auth.test.ts` en verde.

### Despachador de la API (un solo archivo, `api.ts`)

- [x] T011 Crear `apps/portal/src/lib/server/admin/api.ts` con el despachador: la tabla exportada `ADMIN_ROUTES` (método, patrón de segmentos, esquema de cuerpo, manejador), vacía por ahora, y `handleAdminRequest(deps, request)`, que busca la ruta que coincide con método y segmentos
  - `deps` es `AdminDeps & { adminToken: string | undefined }`. Los segmentos se decodifican con `decodeURIComponent`; uno mal codificado → `404`.
  - Cada historia agrega sus rutas a `ADMIN_ROUTES`; el despachador no se vuelve a tocar.
  - Hecho: `pnpm --filter @avances/portal check` sin errores.
- [x] T012 Implementar en `apps/portal/src/lib/server/admin/api.ts` el orden de comprobaciones de contracts/admin-api.md ("Orden"): llave → ruta → método → tamaño → JSON y esquema → servicio
  - Llave inválida (`isAdminAuthorized`) → `404 not_found`; ruta desconocida → `404 not_found`; método no admitido → `405` con cabecera `Allow`; cuerpo leído con `readBodyLimited` de `#lib/server/ingest/body.js` con tope de 16 KiB → `413`; en rutas sin datos se acepta cuerpo vacío o `{}`.
  - Hecho: ningún manejador se ejecuta si falla una comprobación anterior.
- [x] T013 Implementar en `apps/portal/src/lib/server/admin/api.ts` la conversión de errores
  - JSON inválido o fuera del esquema → `400 invalid_body` con `detail` de `formatIssues` (core); `AdminError` → su HTTP y mensaje; cualquier otra excepción → `500 internal_error`, registrada con `describeError` (`#lib/server/auth/index.js`), sin la cabecera `Authorization`.
  - Hecho: todo error responde `{ error, message, detail? }`.
- [x] T014 Implementar en `apps/portal/src/lib/server/admin/api.ts` el formato de las respuestas
  - JSON con `content-type: application/json; charset=utf-8`; fechas `Date` serializadas con `toISOString()`; `204` sin cuerpo; el `404` por llave y el de ruta inexistente salen de la misma función.
  - Hecho: `pnpm --filter @avances/portal check` sin errores.
- [x] T015 Crear `apps/portal/src/lib/server/admin/test-fixtures.ts` (solo para pruebas) con `resetAdminTables(db)`, `adminRequest(method, path, { token, body, headers })`, `ADMIN_TEST_TOKEN` y `adminDeps(d1, mailbox, now)`
  - `resetAdminTables` vacía, en este orden: `spec_states`, `events`, `snapshots`, `ingest_tokens`, `project_members`, `session`, `verification`, `user`, `projects`, `clients`.
  - `adminRequest` arma un `Request` hacia `http://portal.test/api/admin/...` con JSON por defecto.
  - Se apoya en `createTestD1()` (`testing/d1.ts`) y `createMailbox()` (`testing/mailbox.ts`) sin modificarlos (C6).
  - Hecho: `pnpm --filter @avances/portal check` sin errores.
- [x] T016 Pruebas del despachador en `apps/portal/src/lib/server/admin/api.integration.test.ts` (un solo `createTestD1()` en `beforeAll`, timeout de 30 s)
  - Casos: sin llave, llave incorrecta y ruta inexistente dan el mismo `404` byte a byte; cuerpo de 17 KiB → `413`; la respuesta es JSON; el `console.error` de un `500` provocado no contiene la llave. Para probar `413` y `500`, agrega en la prueba una ruta temporal a `ADMIN_ROUTES` y quítala al terminar.
  - Hecho: `pnpm --filter @avances/portal exec vitest --run src/lib/server/admin/api.integration.test.ts` en verde.
- [x] T017 Crear `apps/portal/src/routes/api/admin/[...path]/+server.ts`, que exporta solo `fallback` y llama a `handleAdminRequest`
  - Dependencias desde `env` de `cloudflare:workers`: `getDb(env.DB)`, `createSendEmail(env.EMAIL, env.MAIL_FROM)`, `env.PUBLIC_ORIGIN`, `env.ADMIN_TOKEN`, `now: () => new Date()` (research R8). No tocar `platform.ts`. Patrón: `routes/api/ingest/+server.ts`.
  - Hecho: `pnpm --filter @avances/portal check` sin errores.
- [x] T018 Pruebas de cableado en `apps/portal/src/routes/api/admin/server.test.ts`
  - Con el `env` falso de `testing/cloudflare-workers.ts` (patrón: `routes/api/ingest/server.test.ts`): con `ADMIN_TOKEN` vacío toda petición da `404`; con llave válida a una ruta inexistente, `404` JSON con mensaje en español; la respuesta pasada por `handleSecurityHeaders` lleva las tres cabeceras de §11.
  - Hecho: `pnpm --filter @avances/portal exec vitest --run src/routes/api/admin` en verde.

### Base del CLI

- [x] T019 [P] Implementar `adminRequest(deps, method, path, body?)` en `packages/cli/src/admin/http.ts` (research R9; contracts/cli-admin.md, "Peticiones")
  - Un solo intento; `AbortSignal.timeout(30_000)`; cabeceras `authorization: Bearer` y `accept: application/json`; en todo método que no sea `GET`, `content-type: application/json` y cuerpo JSON (`{}` si no hay datos; research R2). URL desde `AVANCES_URL`, o `DEFAULT_URL` de `../http.ts`.
  - Devuelve `{ ok, status, body }`, `{ kind: 'network', cause }` o `{ kind: 'unexpected', status }`.
  - Hecho: `pnpm --filter @avances/cli check` sin errores.
- [x] T020 Pruebas con `fetch` falso en `packages/cli/src/admin/http.test.ts`
  - Casos: cada método que no es `GET` lleva `content-type` y cuerpo; un `503` hace una sola llamada; timeout y error de red dan `network`; ningún mensaje contiene la llave.
  - Hecho: `pnpm --filter @avances/cli test` en verde y `pnpm bundle` corrido.
- [x] T021 [P] Implementar `packages/cli/src/admin/format.ts` y sus pruebas en `packages/cli/src/admin/format.test.ts`
  - Fechas `YYYY-MM-DD HH:mm` en `America/Mexico_City` con `Intl.DateTimeFormat`; `null` → "nunca"; estado `active`/`finished` → "activo"/"terminado".
  - Hecho: `pnpm --filter @avances/cli test` en verde y `pnpm bundle` corrido.
- [x] T022 Crear `packages/cli/src/admin/args.ts` con `parseAdminCli(args)`, el tipo `AdminCommand` y el texto `ADMIN_USAGE` con los 14 comandos de contracts/cli-admin.md
  - `node:util.parseArgs` con `strict: true`. Subcomando desconocido, opción faltante u opción de más → `{ kind: 'usage-error', message }`. Cada historia agrega el análisis de sus comandos. Patrón: `packages/cli/src/args.ts`.
  - Hecho: `pnpm --filter @avances/cli check` sin errores.
- [x] T023 Crear `packages/cli/src/admin/commands.ts` con `runAdmin(deps, command)`, que devuelve `RunResult` (`../result.ts`), y el manejo común de errores
  - Sin `AVANCES_ADMIN_TOKEN` (o vacía): código 1, "Falta AVANCES_ADMIN_TOKEN", sin llamar a `fetch`.
  - Error del portal: código 1 y `Error (<código>): <message>` por stderr, más una línea por cada `detail`; `404 not_found` agrega "Revisa AVANCES_ADMIN_TOKEN y AVANCES_URL (<url>)".
  - Red caída o respuesta inesperada: textos de contracts/cli-admin.md, "Salida y códigos".
  - Hecho: `pnpm --filter @avances/cli check` sin errores.
- [x] T024 En `packages/cli/src/args.ts`, desviar a `parseAdminCli(args.slice(1))` cuando el primer argumento es `admin`, antes del `parseArgs` actual, y agregar la variante `{ kind: 'admin', ... }` al tipo `Command`
  - `push`, `validar` y `--version` no cambian. Se commitea junto con T025 (por separado, TypeScript falla).
  - Hecho: las pruebas existentes de `args.test.ts` siguen en verde.
- [x] T025 Agregar `case 'admin'` al `switch` de `run` en `packages/cli/src/index.ts`, que llama a `runAdmin` con las mismas `Deps`
  - Actualiza el comentario de cabecera del archivo ("Los comandos `admin` llegan en 005").
  - Hecho: `pnpm --filter @avances/cli check` sin errores y `pnpm bundle` corrido.
- [x] T026 Pruebas del análisis de argumentos en `packages/cli/src/admin/args.test.ts`
  - Casos: subcomando desconocido, opción faltante y opción de más → código 1 con la ayuda de `admin` y sin llamar a `fetch`.
  - Hecho: `pnpm --filter @avances/cli test` en verde.
- [x] T027 Pruebas del manejo común en `packages/cli/src/admin/commands.test.ts`
  - Casos: sin llave no hay red; formato de un error del portal con `detail`; la línea extra de `404 not_found`; las pruebas de `push` y `validar` siguen en verde.
  - Hecho: `pnpm --filter @avances/cli test` en verde.

**Checkpoint (suite completa)**: primero la comprobación C5 (`pgrep -af "vitest|playwright|lighthouse"`); luego `pnpm --filter @avances/core test`, `pnpm --filter @avances/cli test`, `pnpm --filter @avances/portal exec vitest --run src/lib/server/admin src/routes/api/admin` y `pnpm check` en verde.

---

## Phase 3: User Story 1 - El administrador se da de alta y entra por primera vez (Priority: P1) 🎯 MVP

**Goal**: dar y quitar el permiso de administrador por correo, creando la cuenta si no existe (T28)

**Independent Test**: con la base vacía, `admin usuario admin --email` crea la cuenta con permiso; ese correo pide código y entra; `--quitar` le retira el permiso en la siguiente petición

- [x] T028 [US1] Implementar `grantAdmin` y `revokeAdmin` en `apps/portal/src/lib/server/admin/admins.ts` (data-model.md, "Administradores")
  - Correo validado con `normalizeEmail` + `emailSchema` de core; si no cumple, `AdminError('invalid_email')`.
  - Hecho: `pnpm --filter @avances/portal check` sin errores.
- [x] T029 [US1] Pruebas del alta en `apps/portal/src/lib/server/admin/people.integration.test.ts` (un solo `createTestD1()` en `beforeAll`)
  - Casos: correo nuevo → cuenta con `is_admin`, `email_verified = false`, `name = ''` y ningún correo en el buzón (US1.1, US1.6); correo existente con membresías → no se duplica y las conserva (US1.3); repetir → `changed: false`; `  Ana@Example.COM ` → `ana@example.com` (US1.5).
  - Hecho: `pnpm --filter @avances/portal exec vitest --run src/lib/server/admin/people.integration.test.ts` en verde.
- [x] T030 [US1] Prueba de entrada con login real en `apps/portal/src/lib/server/admin/people.integration.test.ts`
  - Con `createLoginHarness` (`testing/login-helpers.ts`), el admin nuevo pide código y entra (US1.2).
  - Hecho: el mismo archivo en verde.
- [x] T031 [US1] Pruebas de quitar el permiso en `apps/portal/src/lib/server/admin/people.integration.test.ts`
  - Tras `revokeAdmin`, la siguiente lectura de sesión trae `isAdmin: false` y `listProjectsForUser` ya no muestra proyectos ajenos (US1.4, research R11); `revokeAdmin` de un correo inexistente → `user_not_found`.
  - Hecho: el mismo archivo en verde.
- [x] T032 [US1] Agregar `PUT /admins/:email` y `DELETE /admins/:email` a `ADMIN_ROUTES` en `apps/portal/src/lib/server/admin/api.ts`, con pruebas en `api.integration.test.ts`
  - Casos: correo con `+` codificado en la ruta; correo inválido → `400 invalid_email`; `DELETE` de un correo inexistente → `404 user_not_found`.
  - Hecho: `api.integration.test.ts` en verde.
- [x] T033 [US1] Implementar `admin usuario admin --email <correo> [--quitar]` en `packages/cli/src/admin/args.ts` y `commands.ts`, con pruebas en `commands.test.ts`
  - Resúmenes de contracts/cli-admin.md, incluida la línea "Para entrar: abre <url>/login y pide tu código."
  - Casos: ruta y método; correo con `encodeURIComponent`; "ya era administrador" → código 0; correo inválido → error de uso sin red.
  - Hecho: `pnpm --filter @avances/cli test` en verde y `pnpm bundle` corrido.

**Checkpoint**: comprobación C5; luego las pruebas de `src/lib/server/admin` y del CLI. US1 funciona sola: crear el primer admin y entrar.

---

## Phase 4: User Story 2 - Dar de alta un cliente y su proyecto (Priority: P1)

**Goal**: crear clientes y proyectos y corregir sus nombres (T63)

**Independent Test**: crear un cliente y un proyecto; repetir el identificador falla con "ya existe"; renombrar cambia solo el nombre

- [x] T034 [P] [US2] Implementar `createClient` y `renameClient` en `apps/portal/src/lib/server/admin/clients.ts` (data-model.md, "Clientes" y "Reglas de validación")
  - Hecho: `pnpm --filter @avances/portal check` sin errores.
- [x] T035 [P] [US2] Implementar `createProject` y la parte de nombre de `updateProject` en `apps/portal/src/lib/server/admin/projects.ts` (data-model.md, "Proyectos" y "Reglas de validación")
  - El proyecto nace `active`, sin `closed_at` ni config.
  - Hecho: `pnpm --filter @avances/portal check` sin errores.
- [x] T036 [US2] Pruebas de US2.1 a US2.7 en `apps/portal/src/lib/server/admin/catalog.integration.test.ts` (un solo `createTestD1()` en `beforeAll`)
  - Casos: crear; `client_exists`; `project_exists`; `client_not_found`; slug y nombre inválidos sin escribir nada; renombrar con `previousName`; mismo nombre → `changed: false`; renombrar inexistente; el slug nunca cambia.
  - Hecho: `pnpm --filter @avances/portal exec vitest --run src/lib/server/admin/catalog.integration.test.ts` en verde.
- [x] T037 [US2] Agregar `POST /clients`, `PATCH /clients/:slug`, `POST /projects` y `PATCH /projects/:slug` (por ahora solo `name`; `status` llega en US5) a `ADMIN_ROUTES` en `apps/portal/src/lib/server/admin/api.ts`, con pruebas en `api.integration.test.ts`
  - Casos: `201`; `409`; `400 invalid_body` con `detail` en español.
  - Hecho: `api.integration.test.ts` en verde.
- [x] T038 [US2] Implementar `admin cliente crear` y `admin cliente renombrar` en `packages/cli/src/admin/args.ts` y `commands.ts`, con pruebas en `commands.test.ts`
  - Slug y nombre se validan con los esquemas de core antes de llamar. Resúmenes de contracts/cli-admin.md.
  - Hecho: `pnpm --filter @avances/cli test` en verde y `pnpm bundle` corrido.
- [x] T039 [US2] Implementar `admin proyecto crear` y `admin proyecto renombrar` en `packages/cli/src/admin/args.ts` y `commands.ts`, con pruebas en `commands.test.ts`
  - El resumen de crear incluye "Siguiente: `admin invitar` y `admin token crear`".
  - Hecho: `pnpm --filter @avances/cli test` en verde y `pnpm bundle` corrido.

**Checkpoint**: comprobación C5; luego las pruebas de `src/lib/server/admin` y del CLI. US1 y US2 funcionan.

---

## Phase 5: User Story 3 - Invitar a una persona a un proyecto y quitarla (Priority: P1)

**Goal**: invitar con `inviteMember` de 002 (sin duplicar su lógica) y quitar miembros

**Independent Test**: invitar un correo nuevo, leer el aviso simulado, entrar y ver el proyecto; quitarlo y recibir 404

- [x] T040 [US3] Implementar `addMember` en `apps/portal/src/lib/server/admin/members.ts` (data-model.md, "Miembros")
  - Delega en `inviteMember({ db, sendEmail, origin }, slug, email)` de `apps/portal/src/lib/server/members/invite.ts` y traduce `InviteError.code` a `AdminError` con el mismo código. No se modifica `invite.ts` ni se reimplementa la inserción.
  - Hecho: `pnpm --filter @avances/portal check` sin errores.
- [x] T041 [US3] Implementar `removeMember` en `apps/portal/src/lib/server/admin/members.ts`
  - Borra solo la fila de `project_members`; la cuenta y sus sesiones no se tocan. Errores: `project_not_found`, `invalid_email`, `member_not_found`.
  - Hecho: `pnpm --filter @avances/portal check` sin errores.
- [x] T042 [US3] Pruebas de invitar en `apps/portal/src/lib/server/admin/people.integration.test.ts`
  - Casos: US3.1 (cuenta nueva, aviso en el buzón, flags); US3.2 (ya miembro, sin segundo aviso); US3.3 (`sendEmail` que lanza → membresía creada y `notified: false`); US3.4 (`project_not_found` e `invalid_email` sin escribir).
  - Hecho: `people.integration.test.ts` en verde.
- [x] T043 [US3] Pruebas de quitar en `apps/portal/src/lib/server/admin/people.integration.test.ts`
  - Casos: US3.5 (tras quitar, `findProjectAccess` del invitado es `null` y la cuenta sigue); US3.6 (`member_not_found`).
  - Hecho: `people.integration.test.ts` en verde.
- [x] T044 [US3] Agregar `POST /projects/:slug/members` (`201` si la membresía es nueva, `200` si no) y `DELETE /projects/:slug/members/:email` (`204`) a `ADMIN_ROUTES` en `apps/portal/src/lib/server/admin/api.ts`, con pruebas en `api.integration.test.ts`
  - Incluye los mensajes en español de `project_not_found` e `invalid_email`.
  - Hecho: `api.integration.test.ts` en verde.
- [x] T045 [US3] Implementar `admin invitar` y `admin quitar` en `packages/cli/src/admin/args.ts` y `commands.ts`, con pruebas en `commands.test.ts`
  - Resúmenes de contracts/cli-admin.md, con la advertencia cuando la membresía es nueva y `notified` es `false`.
  - Hecho: `pnpm --filter @avances/cli test` en verde y `pnpm bundle` corrido.

**Checkpoint (suite completa)**: comprobación C5 (`pgrep -af "vitest|playwright|lighthouse"`); luego `pnpm check` y `pnpm test`. US1 a US3 funcionan.

---

## Phase 6: User Story 4 - Generar y revocar el token de un proyecto, y ver llegar el avance (Priority: P1)

**Goal**: tokens que se muestran una vez, conviven al rotar (T62) y se revocan; el flujo de aceptación del plan de punta a punta (SC-002)

**Independent Test**: generar un token, enviar con él (aceptado), revocarlo y reenviar (`401`)

- [x] T046 [US4] Implementar `createToken` en `apps/portal/src/lib/server/admin/tokens.ts` (data-model.md, "Tokens")
  - Usa `createIngestToken()` de core; el token en claro solo existe en el valor devuelto y nunca se registra.
  - Hecho: `pnpm --filter @avances/portal check` sin errores.
- [x] T047 [US4] Implementar `revokeToken` en `apps/portal/src/lib/server/admin/tokens.ts`
  - Revocar un token ya revocado devuelve `changed: false` con su `revokedAt` original; id inexistente → `token_not_found`.
  - Hecho: `pnpm --filter @avances/portal check` sin errores.
- [x] T048 [US4] Pruebas de creación en `apps/portal/src/lib/server/admin/tokens.integration.test.ts` (un solo `createTestD1()` en `beforeAll`)
  - Casos: la fila guarda `hashIngestToken(token)` y un `prefix` de 6, no el token (US4.1); `otherActive` cuenta solo los vigentes de ese proyecto (US4.6).
  - Hecho: `pnpm --filter @avances/portal exec vitest --run src/lib/server/admin/tokens.integration.test.ts` en verde.
- [x] T049 [US4] Pruebas contra la ingesta en `apps/portal/src/lib/server/admin/tokens.integration.test.ts`
  - Con `handleIngest` (`ingest/service.ts`; patrón: `ingest/service.test.ts`): el token nuevo acepta un envío `full` (US4.2); tras `revokeToken` responde `401` con los datos previos intactos (US4.4); el token de otro proyecto da `403 project_mismatch` (US4.3).
  - Hecho: `tokens.integration.test.ts` en verde.
- [x] T050 [US4] Pruebas de revocación en `apps/portal/src/lib/server/admin/tokens.integration.test.ts`
  - Revocar dos veces conserva el primer `revokedAt` (`changed: false`); id inexistente → `token_not_found` (US4.5).
  - Hecho: `tokens.integration.test.ts` en verde.
- [x] T051 [US4] Agregar `POST /projects/:slug/tokens` (`201`) y `DELETE /tokens/:id` (`200 { token, changed }`) a `ADMIN_ROUTES` en `apps/portal/src/lib/server/admin/api.ts`, con pruebas en `api.integration.test.ts`
  - Hecho: `api.integration.test.ts` en verde.
- [x] T052 [US4] Implementar `admin token crear` en `packages/cli/src/admin/args.ts` y `commands.ts`, con pruebas en `commands.test.ts`
  - El token en su propia línea; id y prefijo; recordatorio de `AVANCES_TOKEN` y de `push --all`; aviso de revocar el anterior si `otherActive > 0`; ante error de red, la nota de `admin token listar`.
  - Hecho: `pnpm --filter @avances/cli test` en verde y `pnpm bundle` corrido.
- [x] T053 [US4] Implementar `admin token revocar --id <id>` en `packages/cli/src/admin/args.ts` y `commands.ts`, con pruebas en `commands.test.ts`
  - "Token revocado" o "Ya estaba revocado desde <fecha>", código 0 en ambos.
  - Hecho: `pnpm --filter @avances/cli test` en verde y `pnpm bundle` corrido.
- [x] T054 [US4] Crear `apps/portal/src/lib/server/admin/e2e.integration.test.ts` con el puente: el `run` real del CLI y un `fetch` que entrega `/api/admin/*` a `handleAdminRequest` y `/api/ingest` a `handleIngest` sobre la misma D1
  - Patrón: `apps/portal/src/lib/server/ingest/branches.test.ts` (importa `run` y `TempRepo` desde `@avances/cli/src/...`).
  - Hecho: en la prueba, `run(['admin', 'cliente', 'crear', ...])` termina con código 0.
- [x] T055 [US4] Agregar a `e2e.integration.test.ts` el flujo completo de SC-002
  - `usuario admin`, `cliente crear`, `proyecto crear`, `invitar`, `token crear` (leer el token de stdout) y `push --all` desde un `TempRepo` con ese proyecto; la persona invitada entra con `createLoginHarness` y `findProjectAccess` le devuelve el proyecto, con su avance en `spec_states`.
  - Hecho: `pnpm --filter @avances/portal exec vitest --run src/lib/server/admin/e2e.integration.test.ts` en verde.

**Checkpoint**: comprobación C5; luego las pruebas de `src/lib/server/admin` y del CLI. Aceptación del plan de specs cubierta.

---

## Phase 7: User Story 7 - Nadie más que el administrador usa la administración (Priority: P1)

**Goal**: la frontera de la llave, probada sobre todas las rutas (las de historias posteriores también entran solas, porque la prueba recorre `ADMIN_ROUTES`)

**Independent Test**: cada ruta sin llave, con llave incorrecta, con `ADMIN_TOKEN` vacío y con la cookie de sesión de un cliente da el mismo 404 y no cambia nada

- [x] T056 [US7] En `apps/portal/src/lib/server/admin/api.integration.test.ts`, prueba que recorre `ADMIN_ROUTES` con parámetros de ejemplo válidos y, para cada ruta, pide sin `Authorization`, con llave incorrecta y con `adminToken` vacío
  - Todas dan un `404` idéntico al de una ruta inexistente y el conteo de filas de todas las tablas no cambia (US7.1, US7.2, SC-003).
  - Hecho: `api.integration.test.ts` en verde.
- [x] T057 [US7] En el mismo archivo, repetir el recorrido con la cookie de sesión de un miembro que no es admin (obtenida con `createLoginHarness`)
  - Mismo `404`, sin cambios en la base (US7.3).
  - Hecho: `api.integration.test.ts` en verde.
- [x] T058 [US7] Prueba de registros en `apps/portal/src/lib/server/admin/api.integration.test.ts`
  - Con `console.error` y `console.log` espiados durante una creación de token, una invitación con aviso fallido y un `500` provocado, ningún mensaje contiene la llave, el token en claro ni el correo completo (FR-022, US7.5).
  - Hecho: `api.integration.test.ts` en verde.
- [x] T059 [US7] Prueba en `packages/cli/src/admin/commands.test.ts` que recorre los comandos implementados hasta aquí sin `AVANCES_ADMIN_TOKEN`
  - Ninguno llama a `fetch` (US7.4). Escribe la lista de comandos como una tabla, para que T065, T070, T071, T072 y T076 agreguen filas hasta completar los 14.
  - Hecho: `pnpm --filter @avances/cli test` en verde.
- [x] T060 [US7] Prueba en `packages/cli/src/admin/commands.test.ts` que usa la misma tabla con llave, ante error de red y ante `404`
  - Ni stdout ni stderr contienen la llave.
  - Hecho: `pnpm --filter @avances/cli test` en verde.

**Checkpoint (suite completa)**: comprobación C5 (`pgrep -af "vitest|playwright|lighthouse"`); luego `pnpm check`, `pnpm test` y `pnpm lint`. Frontera de la llave cubierta.

---

## Phase 8: User Story 5 - Marcar un proyecto como terminado o reabrirlo (Priority: P2)

**Goal**: el estado del proyecto desde el CLI, con la misma regla que la config del repo (T41)

**Independent Test**: terminar y reabrir un proyecto; revisar `status` y `closed_at` en cada paso

- [x] T061 [US5] Completar `updateProject` en `apps/portal/src/lib/server/admin/projects.ts` con el cambio de estado (data-model.md, "Proyectos", tabla de transiciones)
  - Hecho: `pnpm --filter @avances/portal check` sin errores.
- [x] T062 [US5] Pruebas de US5.1 a US5.3 y US5.5 en `apps/portal/src/lib/server/admin/catalog.integration.test.ts`
  - Hecho: `catalog.integration.test.ts` en verde.
- [x] T063 [US5] Prueba de US5.4 con `handleIngest` en `apps/portal/src/lib/server/admin/catalog.integration.test.ts`
  - Proyecto cerrado por admin + config reenviada con el mismo `estado` → sigue cerrado; con un `estado` distinto → cambia.
  - Hecho: `catalog.integration.test.ts` en verde.
- [x] T064 [US5] Aceptar `status` en `PATCH /projects/:slug` de `apps/portal/src/lib/server/admin/api.ts`, con una prueba en `api.integration.test.ts`
  - Hecho: `api.integration.test.ts` en verde.
- [x] T065 [US5] Implementar `admin proyecto estado --proyecto <slug> --estado activo|terminado` en `packages/cli/src/admin/args.ts` y `commands.ts`, con pruebas en `commands.test.ts`
  - Traduce a `active`/`finished`; otro valor → error de uso con los valores válidos, sin red. Agrega el comando a la tabla de T059.
  - Hecho: `pnpm --filter @avances/cli test` en verde y `pnpm bundle` corrido.

**Checkpoint**: comprobación C5; luego las pruebas de `src/lib/server/admin` y del CLI.

---

## Phase 9: User Story 8 - Consultar lo que existe sin tocar la base de datos (Priority: P2)

**Goal**: las tres consultas de solo lectura (T61)

**Independent Test**: con datos variados, las tres consultas muestran todo en orden y nunca un token completo

- [x] T066 [P] [US8] Implementar `listClients` en `apps/portal/src/lib/server/admin/clients.ts` (data-model.md, "Clientes") con sus pruebas en `catalog.integration.test.ts`
  - Casos: clientes y proyectos en orden con número de miembros; cliente sin proyectos; portal vacío.
  - Hecho: `catalog.integration.test.ts` en verde.
- [x] T067 [P] [US8] Implementar `listMembers` en `apps/portal/src/lib/server/admin/members.ts` (data-model.md, "Miembros") con sus pruebas en `people.integration.test.ts`
  - Casos: orden por correo, `verified`, `isAdmin`, `project_not_found`.
  - Hecho: `people.integration.test.ts` en verde.
- [x] T068 [P] [US8] Implementar `listTokens` en `apps/portal/src/lib/server/admin/tokens.ts` (data-model.md, "Tokens"; sin `token_hash`) con sus pruebas en `tokens.integration.test.ts`
  - Casos: del más nuevo al más viejo; el JSON de la lista no contiene ningún token ni hash.
  - Hecho: `tokens.integration.test.ts` en verde; entre T066, T067 y T068 quedan cubiertos US8.1 a US8.5.
- [x] T069 [US8] Agregar `GET /clients`, `GET /projects/:slug/members` y `GET /projects/:slug/tokens` a `ADMIN_ROUTES` en `apps/portal/src/lib/server/admin/api.ts`, con pruebas en `api.integration.test.ts`
  - Hecho: `api.integration.test.ts` en verde (incluido el recorrido de T056).
- [x] T070 [US8] Implementar `admin proyecto listar` en `packages/cli/src/admin/args.ts` y `commands.ts`, con pruebas en `commands.test.ts`
  - Formato de contracts/cli-admin.md; sin datos: "No hay clientes todavía". Agrega el comando a la tabla de T059.
  - Hecho: `pnpm --filter @avances/cli test` en verde y `pnpm bundle` corrido.
- [x] T071 [US8] Implementar `admin miembros --proyecto <slug>` en `packages/cli/src/admin/args.ts` y `commands.ts`, con pruebas en `commands.test.ts`
  - Una línea por persona con `format.ts`; sin miembros: "El proyecto no tiene miembros". Agrega el comando a la tabla de T059.
  - Hecho: `pnpm --filter @avances/cli test` en verde y `pnpm bundle` corrido.
- [x] T072 [US8] Implementar `admin token listar --proyecto <slug>` en `packages/cli/src/admin/args.ts` y `commands.ts`, con pruebas en `commands.test.ts`
  - Una línea por token con `format.ts`. Agrega el comando a la tabla de T059.
  - Hecho: `pnpm --filter @avances/cli test` en verde y `pnpm bundle` corrido.

**Checkpoint**: comprobación C5; luego las pruebas de `src/lib/server/admin` y del CLI.

---

## Phase 10: User Story 6 - Reiniciar el avance de un spec (Priority: P3)

**Goal**: borrar el estado guardado de un spec sin tocar el historial

**Independent Test**: con un spec con estado, reiniciarlo; su fila desaparece y lo demás no cambia

- [x] T073 [US6] Implementar `resetSpec` en `apps/portal/src/lib/server/admin/specs.ts` (data-model.md, "Specs")
  - Hecho: `pnpm --filter @avances/portal check` sin errores.
- [x] T074 [US6] Pruebas en `apps/portal/src/lib/server/admin/tokens.integration.test.ts`
  - Casos: US6.1 (fila borrada; `snapshots`, `events` y otros specs intactos); US6.2 (`spec_state_not_found`); US6.3 (`project_not_found`).
  - Hecho: `tokens.integration.test.ts` en verde.
- [x] T075 [US6] Agregar `POST /projects/:slug/specs/:specId/reset` (`204`) a `ADMIN_ROUTES` en `apps/portal/src/lib/server/admin/api.ts`, con una prueba en `api.integration.test.ts`
  - Hecho: `api.integration.test.ts` en verde.
- [x] T076 [US6] Implementar `admin spec reiniciar --proyecto <slug> --spec <id>` en `packages/cli/src/admin/args.ts` y `commands.ts`, con pruebas en `commands.test.ts`
  - Agrega el comando a la tabla de T059, que queda con los 14.
  - Hecho: `pnpm --filter @avances/cli test` en verde y `pnpm bundle` corrido.

**Checkpoint (suite completa)**: comprobación C5 (`pgrep -af "vitest|playwright|lighthouse"`); luego `pnpm check` y `pnpm test`. Las ocho historias funcionan.

---

## Phase 11: Polish & Cross-Cutting Concerns

**Purpose**: bundle, verificaciones manuales, contrato y cierre

- [x] T077 Subir `version` de `packages/cli/package.json` a `0.2.0`, correr `pnpm bundle` y versionar `templates/avances.mjs` (research R9; acuerdo C7)
  - Hecho: `pnpm --filter @avances/cli test` en verde (`bundle.test.ts`) y `node templates/avances.mjs --version` imprime `0.2.0`.
- [x] T078 Verificación manual en local con `pnpm dev` (puerto 5173) según quickstart §2: todos los comandos, aviso de invitación en `apps/portal/.wrangler/tmp/email/`, `push --all` con el token, entrar como invitado, ver `/p/tienda` y los tres casos negativos
  - Hecho: cada paso dio el resultado esperado y está anotado para el handoff.
- [x] T079 Verificación de la protección CSRF de producción según quickstart §3: `pnpm build && pnpm --filter @avances/portal preview` (puerto 4173) y correr contra él un comando de cada método: `POST` (`token crear`), `PATCH` (`proyecto renombrar`), `PUT` (`usuario admin`) y `DELETE` (`token revocar`, `quitar`, `usuario admin --quitar`)
  - Si alguno da `403`, corregir el CLI antes de seguir.
  - Hecho: ninguno responde `403` y el resultado está anotado para el handoff.
- [x] T080 Comparar `docs/contexto/especificacion-tecnica.md` §4 y §5.2 con lo implementado (rutas, códigos, `changed`, `otherActive`) y corregir el contrato si difiere (acuerdo C3: la línea de cabecera la edita solo 005)
  - Hecho: coinciden, y cada diferencia corregida está anotada para "Desviaciones".
- [x] T081 Suite completa final: comprobación C5 (`pgrep -af "vitest|playwright|lighthouse"`) y luego `pnpm check`, `pnpm test` y `pnpm lint`
  - Hecho: los tres en verde y los conteos por paquete anotados para el handoff.
- [x] T082 Si 004 ya hizo merge a `main`: integrar `main`, correr `pnpm install` y `pnpm bundle`, repetir T081 y comprobar que `pnpm demo:local` de 004 funciona con el bundle nuevo (acuerdo C7)
  - Si 004 no ha hecho merge, márcala y anota en el handoff que esta comprobación le toca a 004.
  - Hecho: resultado anotado para el handoff.
- [x] T083 Escribir `docs/handoff/005-admin.md` desde `docs/handoff/_plantilla.md`
  - Incluye: qué quedó hecho y cómo probarlo; agente usado (Antigravity o el respaldo) y cómo resultó la prueba (decisión W2); resultados de T078, T079 y T082; desviaciones (también cualquier archivo de la lista C6 que se haya tenido que tocar); riesgos de plan.md con cómo quedaron; el comando para crear el primer admin en producción (quickstart §4.1); la nota para 007 (contracts/services.md: llamar los servicios desde form actions con `requireAdmin`); pendientes del dueño tras el merge (quickstart §4: primer admin, SC-006 de 002 con correo real en Gmail y Outlook, SC-002 en producción).
  - Hecho: todas las secciones de la plantilla llenas.
- [x] T084 Actualizar `docs/ESTADO.md`: fila de 005-admin (estado, tareas, handoff) y una línea de bitácora, sin tocar la fila de 004
  - Hecho: la fila apunta al handoff.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (T001, T002)**: sin dependencias.
- **Foundational (T003 a T027)**: depende de Setup; bloquea todas las historias. Core: T003 → T004 → T005 → T006. Portal: T007 a T010 → T011 → T012 → T013 → T014 → T015 → T016 → T017 → T018. CLI: T019 → T020, T021 y T022 → T023 → T024 + T025 → T026 → T027.
- **US1 (T028 a T033)**: depende de Foundational. Es el MVP: permite entrar al portal en producción.
- **US2 (T034 a T039)**: depende de Foundational; independiente de US1.
- **US3 (T040 a T045)**: depende de Foundational; las pruebas pueden sembrar datos con `testing/access-fixtures.ts`.
- **US4 (T046 a T055)**: T046 a T053 tras Foundational; T054 y T055 necesitan US1 a US4.
- **US7 (T056 a T060)**: tras US1 a US4.
- **US5 (T061 a T065), US8 (T066 a T072), US6 (T073 a T076)**: tras US7 (agregan filas a su tabla de comandos); independientes entre sí.
- **Polish (T077 a T084)**: tras todas las historias.

### Within Each User Story

- Servicio → pruebas del servicio → ruta en `ADMIN_ROUTES` con su prueba → comando del CLI con su prueba.
- Los archivos de pruebas de integración se comparten entre historias (`catalog`, `people`, `tokens`, `api`): no se editan dos a la vez.

### Parallel Opportunities

- Foundational: T007 a T010, T019 y T021 (archivos distintos).
- US2: T034 y T035.
- US8: T066, T067 y T068.
- "En paralelo" se refiere a archivos independientes, no a correr varias suites a la vez (C5).

---

## Implementation Strategy

### MVP First (User Story 1)

1. Setup y Foundational.
2. US1: con esto el dueño puede darse de alta en producción y entrar (T28, SC-006 de 002).
3. Validar US1 por separado (`people.integration.test.ts` y las pruebas del CLI).

### Incremental Delivery

1. US1 → US2 → US3 → US4: el portal queda listo para el primer proyecto real.
2. US7: frontera probada sobre todas las rutas.
3. US5, US8, US6: estado, consultas y reinicio.
4. Polish: bundle 0.2.0, verificaciones manuales (incluida la de CSRF con `pnpm preview`), handoff y ESTADO.
