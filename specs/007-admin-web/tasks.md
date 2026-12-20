---

description: "Lista de tareas de 007-admin-web"
---

# Tasks: Página de administración del portal

**Input**: Documentos de diseño en `specs/007-admin-web/`

**Prerequisites**: plan.md, spec.md, research.md (R1 a R16), data-model.md,
contracts/admin-pages.md, contracts/page-helpers.md, quickstart.md

**Implementa**: Antigravity (worker de Orca, el modelo más capaz disponible en razonamiento medio);
respaldo Sonnet 5.5 · `medium`. Lee `AGENTS.md`, `docs/handoff/005-admin.md`,
`docs/handoff/002-acceso.md` y `docs/handoff/004-portal.md` antes de empezar.

**Tests**: incluidos. La constitución (VIII) pide pruebas de integración de la frontera de acceso, y
el plan pide pruebas de cada action contra D1 local, de componentes (`renderHtml`), la prueba de
navegador (`e2e/admin.e2e.ts`) y Lighthouse local (SC-007).

**Organization**: por historia de usuario del spec (US1 a US6), después de una fase de base con el
adaptador `page.ts` y el guardia de la sección, que todas necesitan.

**Regla del repo (obligatoria)**: **una tarea por commit**, marcada en `tasks.md` **en el mismo commit
que la implementa** (`AGENTS.md`). No agrupes varias tareas en un commit. Las tareas que solo verifican
se marcan en un commit propio con lo que se anotó. El portal lee estos checkboxes: marcarlas tarde o en
bloque falsea el avance. Mensaje: `feat(007): …`, `test(007): …`, `docs(007): …`, terminado con la
línea `Co-Authored-By` que use tu agente.

**Tareas de prueba separadas**: la prueba va en el mismo commit que el código que prueba (y ese commit
marca las dos tareas, única excepción a la regla anterior) o en el commit inmediatamente anterior a ese
código. Nunca se deja para después.

**Lint**: ESLint aplica las reglas estrictas de tipos también a las pruebas. Nada de `async` sin
`await`, ni `String(x)` sobre valores que no son texto, ni aserciones de tipo innecesarias. Cada fase
termina con un checkpoint de `pnpm lint`.

**Pruebas y RAM (acuerdo D6)**: mientras implementas, corre **solo** el archivo que tocaste, por
ejemplo `pnpm --filter @avances/portal exec vitest --run src/lib/server/admin/page.test.ts`. La suite
completa, Playwright, Lighthouse y el build van al final (T052 a T055), **uno a la vez**. Antes de
cualquiera de ellos, `pgrep -af "(bin/vitest|playwright|lighthouse)"`; si hay algo de otro worktree,
espera a que termine.

**006 ya está en `main`** (integrado en esta rama). Del acuerdo D1 a D9 solo siguen vigentes D5
(puertos: 5173 y 4173; Playwright y Lighthouse en 5174) y D6 (una suite pesada a la vez). Puedes editar
`routes/p/[slug]/**` (T016). En `messages/es.json`, el bloque `admin_*` nuevo va justo después de
`admin_error_internal_error`, sin reordenar claves ajenas.

**Prohibido**: migraciones remotas, `pnpm ci:deploy`, `wrangler deploy`, push y PR (los hace el
orquestador). Sin dependencias nuevas.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes)
- **[Story]**: historia del spec (US1 a US6)
- Rutas relativas a `apps/portal/` salvo que digan otra cosa

---

## Phase 1: Setup

**Purpose**: dejar el worktree listo para trabajar.

- [X] T001 Verifica el entorno y anota el punto de partida.
  - `pnpm install --frozen-lockfile`.
  - Crea `apps/portal/.dev.vars` desde `.dev.vars.example`: `BETTER_AUTH_SECRET` y `ADMIN_TOKEN` con
    `openssl rand -base64 32`, y `PUBLIC_ORIGIN=http://localhost:5173` (D5).
  - `pnpm db:migrate:local && pnpm db:seed:local`.
  - Comprobación D6 y luego `pnpm check` en verde.
  - Anota los resultados para el handoff; este commit solo marca la tarea.

---

## Phase 2: Foundational (bloquea todas las historias)

**Purpose**: el adaptador entre las form actions y los servicios de 005, el guardia de la sección y
las piezas visuales comunes. Ver `contracts/page-helpers.md` y research R2, R3, R4, R7, R8, R11 y R13.

- [X] T002 Agrega a `messages/es.json` el bloque base `admin_*`, justo después de
  `admin_error_internal_error`.
  - Título de la sección ("Administración") y enlaces ("Volver a la administración", "Tus
    proyectos").
  - Mensajes de campo `admin_field_slug`, `admin_field_name`, `admin_field_email` y
    `admin_field_status` (research R8; por ejemplo, "Usa solo minúsculas, números y guiones simples,
    hasta 64 caracteres").
  - Etiquetas "ya entró" y "todavía no entra".
  - Corre `pnpm --filter @avances/portal paraglide`.
- [X] T003 Crea `src/lib/server/admin/page.ts` con `adminDeps()`, `adminAction()`, `readFields()`,
  `parseOrFail()` e `isConfirmed()`, según `contracts/page-helpers.md`.
  - `adminAction` llama a `requireAdmin` con la URL sin query (R13) antes de cualquier lectura.
  - Vuelve a lanzar `redirect` y `error` de SvelteKit (`isRedirect`, `isHttpError`).
  - Convierte `AdminError` en `fail(ADMIN_ERROR_STATUS[code], …)` con el campo de la tabla del
    contrato.
  - Ante cualquier otra excepción, `console.error` con `describeError` sin datos del formulario, y
    `fail(500)`.
  - La forma de los resultados es `AdminActionResult` (`data-model.md`).
- [X] T004 Agrega a `src/lib/server/admin/test-fixtures.ts` una ayuda `adminPageEvent({ user, path,
  action, fields, params })` que arme el `RequestEvent` falso de una action o de un `load`.
  - `user` puede ser admin, viewer o `null`; también admite `authUnavailable`.
  - Usa el patrón de `routes/login/page.server.test.ts`.
  - Agrega también `adminUser()` y `viewerUser()` sobre `insertUser` de `testing/access-fixtures.ts`
    (sin editar ese archivo).
- [X] T005 Escribe `src/lib/server/admin/page.test.ts` (integración con `createTestD1()` y
  `fillTestEnv()`). Casos con un handler de prueba:
  - sin sesión: 303 a `/login?redirectTo=%2Fadmin` aunque la URL traiga `?/accion`, y el handler no
    corre;
  - viewer: `error(404, 'Not found')` y el handler no corre;
  - `authUnavailable`: 503;
  - `AdminError('client_exists')`: 409 con `errors.slug`;
  - un `Error` común: 500 con mensaje genérico, y `console.error` sin el correo ni el valor de los
    campos;
  - `readFields` ignora campos extra;
  - `parseOrFail` con `createClientBodySchema` da errores por campo y conserva `values`.
- [X] T006 Crea `src/routes/admin/+layout.server.ts` según `contracts/admin-pages.md`.
  - `export const csr = false`.
  - En el `load`: `requireAdmin(event)`, `setHeaders({ 'cache-control': 'private, no-store' })` y
    `return { adminEmail }`.
  - **No** crees `src/routes/admin/+layout.svelte` ni `+error.svelte` (research R3); deja un
    comentario que explique por qué.
- [X] T007 Escribe `src/routes/admin/layout.server.test.ts` para el `load` del layout:
  - admin: devuelve `adminEmail` y fija `cache-control`;
  - viewer: 404 con el mensaje fijo;
  - sin sesión: 303 a `/login?redirectTo=…`.
- [X] T008 [P] Crea `src/lib/components/AdminLink.svelte` y, en `src/lib/components/admin/`,
  `AdminHeader.svelte`, `ActionMessage.svelte` y `FieldError.svelte` (contrato, sección Componentes).
  - `AdminLink` recibe `href` y pinta "Administración" (T84).
  - `AdminHeader` usa `AdminLink` y `LogoutButton` de 002 y recibe los enlaces ya resueltos (sin
    `$app/*`).
  - `ActionMessage` usa `role="status"` para éxito y `role="alert"` para error.
- [X] T009 [P] Escribe `src/lib/components/admin/components.test.ts` con `renderHtml` (de
  `lib/components/project/render-html.ts`, solo importado):
  - cabecera con correo y enlaces, incluido "Administración";
  - `AdminLink` con su `href` y su texto;
  - mensaje solo cuando `result.action` coincide, con el `role` correcto;
  - `FieldError` con su `id`;
  - ningún `style=` en el HTML.

**Checkpoint**: `pnpm --filter @avances/portal exec vitest --run src/lib/server/admin/page.test.ts
src/routes/admin/layout.server.test.ts src/lib/components/admin/components.test.ts` y `pnpm lint` en
verde.

---

## Phase 3: User Story 1 · Entrar a la administración y ver lo que existe (P1) 🎯 MVP

**Goal**: un admin ve todos los clientes con sus proyectos; un viewer recibe el 404 de siempre; un admin
encuentra el enlace "Administración" en la cabecera de todas las páginas con sesión (T84).

**Independent Test**: con el seed local, `/admin` como `admin@example.com` muestra "Cliente de ejemplo"
con `demo`. Como `cliente@example.com`, `/admin` da el mismo estado 404 y texto visible que
`/p/no-existe` (quickstart §3).

- [X] T010 [P] [US1] Agrega a `messages/es.json`, al final del bloque `admin_*`, los textos de la
  lista de `/admin`.
  - Título de sección, "Identificador", "Alta: {date}", "{count} miembros" (plural) y "Sin proyectos
    todavía".
  - Estado vacío: "Todavía no hay clientes. Empieza por crear uno."
- [X] T011 [P] [US1] Crea `src/lib/components/admin/ProjectStatusText.svelte`: "Activo" o "Terminado ·
  {fecha}", con `project_status_*` (sin editarlos) y `formatDate`. Agrega casos a
  `components.test.ts`.
- [X] T012 [US1] Crea `src/routes/admin/+page.server.ts` con el `load`.
  - Primera línea: `requireAdmin(event)`, antes de cualquier consulta. La guardia del layout no basta:
    SvelteKit corre las dos `load` en paralelo.
  - Después, `listClients(adminDeps())`. Devuelve `{ clients }` con los campos de `data-model.md`
    (`/admin`.clients).
  - Deja `actions` vacío por ahora, como objeto exportado.
- [X] T013 [US1] Crea `src/routes/admin/+page.svelte` según `contracts/admin-pages.md` (`/admin`,
  puntos 1 a 3).
  - `AdminHeader`, `ActionMessage`, la lista por cliente con sus proyectos (enlace a
    `/admin/proyectos/[slug]` con `resolve`) y el estado vacío.
  - `<title>` con `m.page_title`; textos largos con `wrap-anywhere`.
- [X] T014 [US1] Escribe `src/routes/admin/page.server.test.ts` (`load`):
  - clientes en orden por nombre, con sus proyectos y `memberCount`;
  - portal vacío: lista vacía;
  - viewer: 404 sin consultar la base; sin sesión: 303 a `/login`.
  - Va en el mismo commit que T012 o inmediatamente antes.
- [X] T015 [US1] Muestra el enlace "Administración" en la cabecera de `/` (FR-005, T84, research
  R15).
  - `src/routes/+page.server.ts` agrega `isAdmin: true` **solo** si la persona es admin; para un viewer
    el campo no existe. La redirección con un solo proyecto no cambia.
  - `src/routes/+page.svelte` pinta `AdminLink` con `resolve('/admin')` junto a "Cerrar sesión".
  - En el mismo commit, en `src/routes/page.server.test.ts`: un viewer (con 0 y con 2 proyectos) no
    recibe `isAdmin` y un admin sí.
- [X] T016 [US1] Muestra el mismo enlace en la cabecera de `/p/[slug]` (T84).
  - `src/routes/p/[slug]/+page.server.ts` agrega `isAdmin: true` solo si la persona es admin, después de
    `requireProjectMember`.
  - `src/routes/p/[slug]/+page.svelte` pinta `AdminLink` junto a "Cerrar sesión".
  - En el mismo commit, en su `page.server.test.ts`: el miembro no recibe `isAdmin` y el admin sí.
- [X] T017 [US1] Verificación manual (quickstart §3) con `pnpm dev` en 5173.
  - Como viewer, `/admin` y `/admin/proyectos/demo` dan el mismo estado 404 y texto visible que
    `/p/no-existe`.
  - Sin sesión: `Location` a `/login?redirectTo=%2Fadmin`.
  - El enlace "Administración" sale para el admin en `/p/demo` y no para el viewer.
  - Anota el resultado en el handoff (borrador) y marca la tarea.

**Checkpoint**: archivos de US1 en verde y `pnpm lint`.

---

## Phase 4: User Story 2 · Dar de alta un proyecto completo desde la página (P1)

**Goal**: crear cliente y proyecto, invitar y generar el token (mostrado una sola vez), y que el
invitado vea el avance enviado con ese token.

**Independent Test**: la prueba de flujo de T029 (SC-002) y quickstart §2, pasos 2 a 6.

- [X] T018 [P] [US2] Agrega a `messages/es.json` (bloque `admin_*`) los textos de los formularios
  "Nuevo cliente" y "Nuevo proyecto".
  - Etiquetas, botones y "Primero crea un cliente".
  - Éxitos: "Cliente {name} creado." y "Proyecto {name} creado.", con el texto del enlace "Abrir
    proyecto".
- [X] T019 [US2] Agrega la action `crearCliente` en `src/routes/admin/+page.server.ts` con
  `adminAction`.
  - `readFields(['slug','name'])`, `parseOrFail(createClientBodySchema)` y `createClient`.
  - Resultado según `contracts/admin-pages.md` (tabla de actions de `/admin`).
- [X] T020 [US2] Agrega la action `crearProyecto` (campos `clientSlug`, `slug` y `name`;
  `createProjectBodySchema` y `createProject`). `client_not_found` marca `clientSlug` y
  `project_exists` marca `slug`.
- [X] T021 [US2] En `src/routes/admin/+page.svelte`, agrega los formularios "Nuevo cliente" y "Nuevo
  proyecto" (contrato, `/admin` puntos 4 y 5).
  - `<label>` en cada campo; `aria-invalid` y `aria-describedby` con `FieldError`; valores
    conservados desde `form.values`.
  - Sin clientes: solo la nota "Primero crea un cliente".
- [X] T022 [US2] Amplía `src/routes/admin/page.server.test.ts` con las actions:
  - crear cliente y proyecto válidos;
  - identificador duplicado (409, campo marcado, nada creado);
  - formato inválido (400, `values` conservados);
  - cliente inexistente al crear proyecto;
  - un campo extra en el formulario no rompe el esquema estricto.
- [X] T023 [P] [US2] Agrega a `messages/es.json` los textos de la página del proyecto para miembros,
  invitación y tokens.
  - Encabezados, "Ver como cliente", "miembro desde {date}" y "Admin".
  - Formulario "Invitar"; resultados de `invitar` (contrato); estados vacíos.
  - Lista de tokens: "creado {date}", "último uso {date}", "nunca usado", "Vigente" y "Revocado el
    {date}".
  - Botón "Generar token"; textos de `TokenReveal` con el plural de `otherActive` (`declarations` y
    `match`, como `project_*`).
- [X] T024 [US2] Crea `src/routes/admin/proyectos/[slug]/+page.server.ts` con el `load`.
  - Primera línea: `const admin = requireAdmin(event)`, antes de cualquier consulta.
  - `findProjectAccess(db, admin, params.slug)`; si devuelve `null`, `error(404, 'Not found')`.
  - Lee `listMembers` y `listTokens` en paralelo y devuelve `{ project, members, tokens }`
    (`data-model.md`, `/admin/proyectos/[slug]`). Deja `specs: []` hasta T046.
- [X] T025 [US2] Agrega la action `invitar` en la página del proyecto (`readFields(['email'])` y
  `addMember` con `params.slug`). El mensaje depende de `userCreated`, `membershipCreated` y
  `notified`, según la tabla del contrato.
- [X] T026 [US2] Crea `src/lib/components/admin/TokenReveal.svelte` y agrega la action `generarToken`
  en la página del proyecto.
  - `createToken`; devuelve `{ action, ok: true, message, reveal }` (`data-model.md`, TokenReveal) y
    nunca pone el token en `values`.
  - El componente sigue el contrato ("Token recién generado"), con `wrap-anywhere`.
- [X] T027 [US2] Crea `src/routes/admin/proyectos/[slug]/+page.svelte`, puntos 1 a 4, 6 y 7 del
  contrato.
  - Encabezado y "Ver como cliente".
  - `TokenReveal` arriba si `form.reveal`.
  - Miembros con formulario "Invitar"; tokens con prefijo, fechas (`formatDate` y `formatTime`) y
    estado, más el botón "Generar token".
- [X] T028 [US2] Escribe `src/routes/admin/proyectos/[slug]/page.server.test.ts`:
  - `load` como viewer (404 sin consultar la base) y sin sesión (303);
  - `load` con proyecto inexistente y con slug inválido: 404;
  - `invitar` con cuenta nueva, con miembro existente y con correo inválido (400 en `email`);
  - `invitar` con el aviso fallido: `notified: false` con `sendEmail` que lanza, y mensaje de alerta;
  - `generarToken`: el token sirve con `findIngestToken` o `handleIngest`, `otherActive` correcto y un
    `load` posterior sin el token en ningún campo;
  - `generarToken` con `createToken` que falla: `console.error` sin el token.
- [X] T029 [US2] Escribe `src/routes/admin/flow.integration.test.ts` (SC-002), con las actions reales:
  1. Crear cliente y proyecto, invitar a `cliente@example.com` y generar token.
  2. Enviar un payload válido con `handleIngest` de 003 usando el token devuelto (patrón de
     `lib/server/admin/e2e.integration.test.ts`).
  3. Entrar como el invitado con `createLoginHarness`.
  4. Comprobar que `requireProjectMember` le da el proyecto con el avance.
- [X] T030 [US2] Escribe `src/routes/admin/boundary.test.ts`, que importa los `actions` de
  `routes/admin/+page.server.ts` y de `routes/admin/proyectos/[slug]/+page.server.ts` y recorre
  **todas** sus claves (`Object.keys`, sin lista fija).
  - Viewer: 404.
  - Sin sesión: 303 a `/login?redirectTo=<ruta sin query>`.
  - En los dos casos, una lectura de las tablas antes y después da lo mismo.
  - Cubre FR-001, FR-002 y SC-003, y vale para las actions que se agreguen después.

**Checkpoint**: archivos de US2 en verde y `pnpm lint`. MVP listo: alta completa desde la página.

---

## Phase 5: User Story 3 · Mantener miembros y tokens (P2)

**Goal**: quitar miembros y revocar tokens, con la pantalla de confirmación de T81.

**Independent Test**: quickstart §2 paso 7 (revocar y quitar), y las pruebas de T036.

- [X] T031 [P] [US3] Agrega a `messages/es.json` los textos de la confirmación de quitar y revocar.
  - Títulos y consecuencias del contrato, incluido el aviso de "único token vigente".
  - Botones "Quitar", "Revocar", "Sí, quitar", "Sí, revocar" y "Cancelar".
  - Éxitos, más "Ese token ya estaba revocado."
- [X] T032 [P] [US3] Crea `src/lib/components/admin/ConfirmPanel.svelte` (contrato, "Pantalla de
  confirmación").
  - `h2`, consecuencia y formulario `POST ?/<action>` con los campos ocultos más `confirmar=si`.
  - Enlace "Cancelar"; botón de peligro con texto.
  - Agrega casos a `components.test.ts`.
- [X] T033 [US3] Agrega la action `quitarMiembro` (`email`, `confirmar?`) en la página del proyecto.
  - Sin `confirmar=si`: comprueba con `listMembers` y devuelve `{ action, confirm }` sin cambiar nada.
  - Con `confirmar=si`: `removeMember`.
  - Persona que no es miembro: `member_not_found` (research R6 y R9).
- [X] T034 [US3] Agrega la action `revocarToken` (`tokenId`, `confirmar?`).
  - Comprueba que el id esté en `listTokens(params.slug)`; si no, `token_not_found`. La comprobación
    se hace en los **dos** pasos, también cuando llega `confirmar=si`: `revokeToken` no filtra por
    proyecto.
  - El paso 1 calcula si es el único vigente para la consecuencia.
  - El paso 2 llama a `revokeToken` y responde "ya estaba revocado" si `changed` es `false`.
- [X] T035 [US3] En `src/routes/admin/proyectos/[slug]/+page.svelte`, agrega los botones "Quitar"
  (por miembro) y "Revocar" (por token vigente). Si llega `form.confirm`, muestra **solo**
  `ConfirmPanel` en lugar del resto de la página.
- [X] T036 [US3] Amplía `src/routes/admin/proyectos/[slug]/page.server.test.ts`:
  - paso 1 sin cambios en la base para las dos actions;
  - paso 2 quita o revoca; después, el ex miembro recibe 404 en `requireProjectMember` y el token
    revocado da 401 en `handleIngest`;
  - aviso de "único token vigente" con uno y con dos tokens;
  - `tokenId` de **otro** proyecto, sin `confirmar` y con `confirmar=si`: `token_not_found`, y el
    token sigue vigente;
  - revocar dos veces: "ya estaba revocado";
  - quitar a quien no es miembro: 404 `member_not_found`.

**Checkpoint**: archivos de US3 en verde y `pnpm lint`.

---

## Phase 6: User Story 4 · Corregir nombres y cerrar o reabrir un proyecto (P2)

**Goal**: renombrar cliente y proyecto (nunca el identificador) y cambiar el estado según T41.

**Independent Test**: quickstart §2, pasos 2 (renombrar cliente), 3 y 8.

- [X] T037 [P] [US4] Agrega a `messages/es.json` los textos para renombrar y cambiar el estado.
  - "Cambiar nombre", "Guardar nombre", "Nombre cambiado: antes {previous}." y "El nombre ya era ese;
    no hubo cambios."
  - "Marcar como terminado", "Reabrir", "Proyecto marcado como terminado." y "Proyecto reabierto."
- [X] T038 [US4] Agrega la action `renombrarCliente` en `src/routes/admin/+page.server.ts` (`slug`
  oculto, `name`; `renameBodySchema` y `renameClient`).
- [X] T039 [US4] Prueba `renombrarCliente` en `src/routes/admin/page.server.test.ts` (mismo commit que
  T038 o inmediatamente antes):
  - nombre nuevo;
  - mismo nombre ("sin cambios");
  - nombre inválido;
  - cliente inexistente.
- [X] T040 [US4] En `src/routes/admin/+page.svelte`, agrega por cliente un `<details>` cerrado
  "Cambiar nombre" con el formulario de `renombrarCliente`, su mensaje y su error por campo.
- [X] T041 [US4] Agrega las actions `renombrarProyecto` (`name`) y `cambiarEstado` (`status` `active`
  o `finished`, `updateProjectBodySchema` y `updateProject`) en la página del proyecto.
- [X] T042 [US4] Prueba las dos actions en el `page.server.test.ts` del proyecto (mismo commit que
  T041 o inmediatamente antes): renombrar, sin cambios, terminar (`closedAt` fijado), reabrir
  (`closedAt` nulo, regla T41) y `status` inválido (400 en `status`).
- [X] T043 [US4] En la página del proyecto (`+page.svelte`), agrega los formularios del punto 5 del
  contrato: "Cambiar nombre" y un botón de estado según el estado actual.

**Checkpoint**: archivos de US4 en verde y `pnpm lint`.

---

## Phase 7: User Story 5 · Reiniciar el estado de un spec (P3)

**Goal**: ver los specs con avance guardado y reiniciar uno, con confirmación.

**Independent Test**: quickstart §2 paso 7 (reiniciar) y las pruebas de T047.

- [X] T044 [US5] Agrega `listSpecStates(deps, projectSlug)` a `src/lib/server/admin/specs.ts`
  (`contracts/page-helpers.md`; campos en `data-model.md`, SpecStateEntry).
  - Proyecto inexistente o slug inválido: `project_not_found`.
  - Pruebas en `src/lib/server/admin/specs.integration.test.ts`: orden por id, solo el proyecto pedido
    y proyecto inexistente.
- [X] T045 [P] [US5] Agrega a `messages/es.json` los textos de la sección de specs.
  - Encabezado, "{done} de {total} tareas", "rama {branch}", "actualizado {date}" y el estado vacío.
  - Botón "Reiniciar", consecuencia, "Sí, reiniciar" y el éxito. Las etiquetas de estado salen de
    `project_spec_status_*` (sin editarlas).
- [X] T046 [US5] En `src/routes/admin/proyectos/[slug]/+page.server.ts`, haz que el `load` devuelva
  `specs` con `listSpecStates` y agrega la action `reiniciarSpec` (`specId`, `confirmar?`): comprueba
  con la lista; `spec_state_not_found` si no está; el paso 2 llama a `resetSpec`.
- [X] T047 [US5] Prueba en su `page.server.test.ts` (mismo commit que T046 o inmediatamente antes):
  - el `load` devuelve los specs del proyecto;
  - el paso 1 no cambia nada;
  - el paso 2 borra solo esa fila de `spec_states` y conserva `snapshots` y `events`;
  - un spec inexistente da 404.
- [X] T048 [US5] Agrega la sección 8 del contrato a `+page.svelte`: lista de specs, botón "Reiniciar"
  y su `ConfirmPanel`.

**Checkpoint**: archivos de US5 en verde y `pnpm lint`.

---

## Phase 8: User Story 6 · Ver quiénes son administradores (P3)

**Goal**: lista de administradores de solo lectura con el comando del CLI (T82).

**Independent Test**: con dos admins y un viewer en la base, `/admin` lista a los dos y ninguna action
cambia `is_admin`.

- [X] T049 [US6] Agrega `listAdmins(deps)` a `src/lib/server/admin/admins.ts` (`data-model.md`,
  AdminListEntry), con sus pruebas en `people.integration.test.ts` en el mismo commit: solo admins,
  ordenados por correo, con `verified`.
- [X] T050 [US6] Muestra la lista de administradores, de solo lectura (T82).
  - El `load` de `/admin` devuelve `admins` (después de `requireAdmin`).
  - En `+page.svelte`, la sección "Administradores" (contrato, punto 6) con sus textos en
    `messages/es.json`, incluida la nota con `node templates/avances.mjs admin usuario admin --email
    <correo> [--quitar]`.
  - En el mismo commit, un caso en `src/routes/admin/page.server.test.ts`: el `load` devuelve los
    admins y no a los viewers.
- [X] T051 [US6] En `src/routes/admin/boundary.test.ts`, agrega un caso: ninguna action de las dos
  páginas, con ningún campo, cambia `user.is_admin` (FR-018). Va en el mismo commit que T050 o
  inmediatamente antes.

**Checkpoint**: archivos de US6 en verde y `pnpm lint`.

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: navegador, accesibilidad, verificación completa y cierre.

- [X] T052 Prueba de navegador.
  - Agrega `loginAsAdmin(page, redirectTo)` **al final** de `e2e/login.ts`, sin cambiar lo existente.
  - Crea `e2e/admin.e2e.ts` con la configuración de Playwright sin cambios. Usa slugs únicos por
    corrida (por ejemplo, con la hora).
  - El job `navegador` del CI (de 006) correrá este archivo en el PR: no debe depender de nada que
    solo exista en tu máquina ni romper `project-view.e2e.ts`.
  - Casos:
    - un admin crea cliente y proyecto y genera token; el token se ve una vez, y al volver a abrir la
      página solo queda el prefijo;
    - revocar: "Cancelar" no cambia nada y "Sí, revocar" revoca;
    - como `cliente@example.com`, `/admin` da el mismo estado 404 y texto visible que
      `/p/no-existe`;
    - el enlace "Administración": un admin lo ve en `/` y en `/p/demo` (en `/` cuando ya hay dos
      proyectos); el viewer no lo ve en `/p/demo` (su `/` redirige ahí; el caso de viewer en `/` lo
      cubre T015);
    - a 360 px, `document.documentElement.scrollWidth <= 360` en `/admin` y en el proyecto;
    - un contexto con `javaScriptEnabled: false` crea un cliente.
  - Antes de correrla: comprobación D6 y `PUBLIC_ORIGIN=http://localhost:5174` en `.dev.vars`
    (vuelve a 5173 al terminar, D5). Corre `pnpm test:e2e`.
- [X] T053 En `e2e/lighthouse.ts`, agrega la medición de `/admin` y de `/admin/proyectos/demo` con la
  sesión de `admin@example.com` (un navegador a la vez, como lo existente; umbral 95, SC-007).
  - Con comprobación D6, `pnpm dev --port 5174 --strictPort` y `pnpm test:a11y`.
  - Corrige lo que baje de 95 y anota las puntuaciones.
- [X] T054 Comprobación D6 y luego `pnpm check`, `pnpm test` y `pnpm lint` completos en verde. Anota
  los números de pruebas (core, cli y portal) para el handoff.
- [X] T055 Verificación manual con `pnpm dev` en 5173 (quickstart §2 a §4) y `pnpm build && pnpm
  --filter @avances/portal preview` (quickstart §5: POST con `Origin` ajeno → 403).
  - Comprueba también: sin JavaScript, 360 px con nombres de 120 caracteres, `cache-control: private,
    no-store` en `/admin` y en la respuesta de "Generar token", y el `push` con el token generado.
  - Anota el resultado.
- [X] T056 Revisa que `docs/contexto/especificacion-tecnica.md` (§10 y §5.2) coincida con lo
  implementado. Si algo cambió, actualízalo en este commit y regístralo como desviación.
- [X] T057 Escribe `docs/handoff/007-admin-web.md` desde `docs/handoff/_plantilla.md`.
  - Qué quedó hecho y cómo probarlo, con los resultados de T001, T017 y T052 a T055.
  - Decisiones, desviaciones y riesgos. Incluye como riesgos aceptados (research R5): si una `load`
    falla después de crear el token, queda vivo sin mostrarse (se puede revocar); y algunos
    navegadores pueden volver a mostrar la página del token con "Atrás" (bfcache) pese a `no-store`.
  - "Experiencia del agente".
- [X] T058 Actualiza `docs/ESTADO.md`: la fila de 007 en "Terminado (pendiente de revisión)" con el
  conteo de tareas y una línea en la bitácora (fecha, 007, agente y modelo, dónde quedó). Solo la fila
  y la línea de 007.

---

## Dependencies & Execution Order

- **Setup (T001)** → **Foundational (T002 a T009)** → historias.
- **US1 (T010 a T017)** primero: crea `/admin` y su `+page.server.ts`, que usan US2, US4 y US6.
- **US2 (T018 a T030)** depende de US1 (formularios en `/admin`) y crea la página del proyecto, que
  usan US3, US4 y US5.
- **US3 (T031 a T036)**, **US4 (T037 a T043)** y **US5 (T044 a T048)** dependen de US2. Son
  independientes entre sí en lógica, pero editan los mismos `+page.server.ts` y `+page.svelte`: en un
  solo agente, hazlas en orden.
- **US6 (T049 a T051)** depende de US1 y de `boundary.test.ts` (T030).
- **Polish (T052 a T058)** al final, en orden. T052 a T055 son las suites pesadas: una a la vez (D6).

### Parallel Opportunities

- T008 y T009 (componentes base) en paralelo con T003 a T007.
- Los textos de cada historia (T010, T018, T023, T031, T037 y T045) en paralelo con el código de la
  misma historia, si se respeta el lugar del bloque en `es.json`.
- T011 (componente) en paralelo con T012.
- T032 (`ConfirmPanel`) en paralelo con T033 y T034.

### Parallel Example: User Story 2

```text
T018 textos de formularios de /admin     ┐
T023 textos de la página del proyecto    ┘ en paralelo
T019 → T020 → T021 → T022                  (/admin, en orden: mismo archivo)
T024 → T025 → T026 → T027 → T028           (página del proyecto)
T029, T030                                 (cuando las dos páginas existen)
```

## Implementation Strategy

- **MVP (US1 más US2):** entrar, ver y dar de alta un proyecto completo desde la página. Cumple la
  aceptación del plan de specs (el flujo de 005 desde `/admin` y el 404 del viewer).
- Después: US3 (seguridad del día a día), US4, US5 y US6.
- Cada fase cierra con sus pruebas por archivo y `pnpm lint`. La suite completa va solo al final (D6).
