---

description: "Lista de tareas de 006-detalle-cliente"
---

# Tasks: Pendientes, avisos de cambios y detalle de tareas en la vista del cliente

**Input**: Documentos de diseño en `specs/006-detalle-cliente/`

**Prerequisites**: plan.md, spec.md, research.md (R1 a R12), data-model.md,
contracts/project-view.md, quickstart.md

**Implementa**: Sonnet 5.5 · `high`, worker de Orca en el worktree `006-detalle-cliente`.

**Tests**: incluidos. El plan pide pruebas de core (reglas de los avisos, principio VIII), de
integración con D1 (ventana de 30 días y aislamiento), de componentes (`renderHtml`), la prueba de
navegador (local y en CI, T74) y Lighthouse local (SC-004).

**Organization**: por historia de usuario del spec (US1 a US4), después de una fase de base con los
datos de la vista, que las cuatro necesitan.

**Regla del repo**: marca cada tarea en el **mismo commit que la implementa** (`AGENTS.md`), una tarea
por commit. Las tareas que solo verifican se marcan en un commit propio con lo que se anotó. El portal
lee estos checkboxes.

**Pruebas y RAM (acuerdo D6)**: mientras implementas, corre **solo** el archivo que tocaste, por
ejemplo `pnpm --filter @avances/core exec vitest --run src/notices.test.ts` o
`pnpm --filter @avances/portal exec vitest --run src/lib/format.test.ts`. La suite completa,
Playwright, la simulación del CI y Lighthouse van al final (T029 a T032), **uno a la vez**. Antes de
cualquiera de ellos (también en T012), comprueba con `pgrep -af "vitest|playwright|lighthouse"` que el
worktree de 007 no tenga otra corriendo; si la hay, espera a que termine. Nunca Playwright y
`pnpm test` al mismo tiempo.

**Coordinación con 007 (acuerdo D1 a D9 en `plan.md`)**: no toques `hooks.server.ts`,
`routes/+layout.svelte`, `routes/layout.css`, `routes/+error.svelte`, `app.d.ts`, `vite.config.ts`,
`wrangler.jsonc`, `package.json` ni `pnpm-lock.yaml` (D3), ni `routes/admin/**`,
`lib/server/admin/**`, `routes/+page.*` o `scripts/seed-local.ts` (D2). En `messages/es.json`,
`lib/format.ts` y `e2e/login.ts`, solo en los lugares de D4. Si algo de esto se vuelve necesario,
regístralo como desviación en el handoff y avisa al orquestador antes.

**Puertos (D5)**: `pnpm dev --port 5174 --strictPort`, preview en 4174 y
`PUBLIC_ORIGIN=http://localhost:5174` en `apps/portal/.dev.vars`. 5173 y 4173 son de 007.

**Nunca**: migraciones remotas, `pnpm ci:deploy`, `wrangler deploy`, push ni PR (los hace el
orquestador).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes)
- **[Story]**: historia del spec (US1 a US4)
- Rutas relativas a la raíz del repo

---

## Phase 1: Setup

**Purpose**: dejar el worktree listo y comprobar el punto de partida.

- [X] T001 Preparar el entorno según quickstart §1: `pnpm install --frozen-lockfile`, `apps/portal/.dev.vars` desde `.dev.vars.example` con `PUBLIC_ORIGIN=http://localhost:5174`, y Chromium de Playwright 1.65.2; con `pgrep` libre (D6), correr `pnpm --filter @avances/core test` y `pnpm --filter @avances/portal test` una vez y anotar los totales de partida en el mensaje del commit (sin cambios de código: el commit solo marca esta tarea)

---

## Phase 2: Foundational (datos de la vista)

**Purpose**: las reglas de los avisos en core y la vista con pendientes, avisos y tareas ya calculados.
Ninguna historia puede pintar nada sin esto.

**⚠️ CRITICAL**: ninguna historia empieza antes de terminar esta fase.

- [X] T002 Exportar `taskItemSchema` desde `packages/core/src/payload.ts` (sin cambiar su forma) para que lo use `notices.ts` (R1)
- [X] T003 Escribir `packages/core/src/notices.test.ts` con cada fila de las tablas de casos de data-model.md §2 (`StageDateNotice.kind`, `StageDateNotice.before`, `TaskChangeNotice.count`, `TaskChangeNotice.at`, `VisibleTask` sin `phase`) más detalles inválidos (JSON roto, tipos cambiados, enteros negativos, fechas mal formadas), `items_json` `null`, vacío e inválido; deben fallar antes de T004
- [X] T004 Implementar `packages/core/src/notices.ts` (`parseStoredItems`, `stageDateNotice`, `specTaskNotices` y los tipos `StoredEvent`, `StageDateNotice`, `TaskChangeNotice`, `SpecTaskNotices`, `VisibleTask` de data-model.md §2; reglas de R4 y R5, T70 a T72; ninguna lanza) y exportarlos en `packages/core/src/index.ts` en un bloque nuevo después del de `events.ts` (D9); T003 en verde
- [X] T005 Correr `pnpm bundle` y `git status --short`: si `templates/avances.mjs` cambió, versionarlo en este commit y anotarlo para el handoff; si no, el commit solo marca la tarea (R1)
- [X] T006 [P] Ampliar `apps/portal/src/lib/server/project-view-fixtures.ts`: `setSpecState` acepta `itemsJson`, una función para insertar eventos con `createdAt` explícito (`tasks_added`, `tasks_removed`, `date_changed`, `status_changed`) y tareas de ejemplo; sin cambiar `SAMPLE_STATES` ni `sampleConfig()` existentes (sus números los usa la prueba de navegador)
- [X] T007 Ampliar `apps/portal/src/lib/server/project-view.ts` según data-model.md §3 y contracts/project-view.md: `loadProjectView(db, project, user, now)` con 4 consultas en un solo `db.batch()` (R2: `items_json` en `spec_states` y `events` de la ventana `created_at >= now − 30 × 24 h`, tipos `tasks_added`/`tasks_removed`/`date_changed`, orden `created_at, id` ascendente, todo filtrado por `project.id`); `buildProjectView` con `events` y `now` llena `ProjectView.pending` (`PendingItemView.what`, `PendingItemView.since`), `StageView.dateNotice`, `SpecView.taskNotices` y `SpecView.tasks` (regla de R6: config vigente con `detalle: true`, estado `in_progress` o `done`, arreglo no vacío)
- [X] T008 Pruebas puras en `apps/portal/src/lib/server/project-view.test.ts`: pendientes en orden y `[]` sin pendientes; `tasks` `null` en técnico, en `detalle: false` con `items_json` guardado (FR-012), en `not_started`/`defining`/`planned`, con `items_json` inválido; avisos por etapa (por nombre) y por spec; eventos de specs o etapas fuera de la config ignorados
- [X] T009 Pruebas con D1 local en `apps/portal/src/lib/server/project-view.integration.test.ts`: el `batch` pasa de 3 a **4** consultas; con `now` fijo, eventos de hace 29 días y exactamente 30 días se ven y de 30 días + 1 minuto y 31 días no (SC-002, FR-016); eventos e `items_json` de **otro** proyecto nunca aparecen (FR-015); `status_changed` no produce aviso (FR-017)
- [X] T010 `apps/portal/src/routes/p/[slug]/+page.server.ts`: `export const csr = false` (T76, R3), `now` tomado una vez por petición, pasado a `loadProjectView` y devuelto en `data`; `requireProjectMember` sigue siendo la primera línea; en `page.server.test.ts`, afirmar `csr === false`, `now` en `data` y el 404 de 002 sin cambios. Ajustar `+page.svelte` lo mínimo para que compile (las secciones nuevas llegan en las historias)
- [X] T011 [P] Agregar las 10 claves `project_*` de contracts/project-view.md · Mensajes nuevos a `apps/portal/messages/es.json`, juntas después de `project_spec_technical_note` (D4), con plurales en la forma de `project_stage_pending` (R8); `pnpm --filter @avances/portal paraglide` compila
- [X] T012 Datos de ejemplo con avisos (R11): `pendientes_cliente` con dos elementos de `desde` fija en `apps/portal/e2e/fixtures/demo-repo/.avances.yml`; nuevo `apps/portal/e2e/fixtures/demo-repo-antes/` (`.avances.yml` con otra `fecha_estimada` en "Base del sitio", `specs/003-carrito/tasks.md` con menos tareas y `specs/004-pagos/tasks.md` con más); `apps/portal/e2e/demo-data.ts` envía "antes", borra los `events` del proyecto `demo` en la D1 local y envía el estado final. Con `pgrep` libre (D6) y `pnpm dev --port 5174 --strictPort`, correr `pnpm demo:local` dos veces: la segunda deja los mismos eventos y el proyecto sigue en `55% · 16 de 29 tareas`

**Checkpoint**: la vista trae todo calculado; las historias solo pintan.

---

## Phase 3: User Story 1 - El cliente ve lo que el proyecto espera de él (Priority: P1) 🎯 MVP

**Goal**: sección "Lo que necesitamos de ti" entre el encabezado y las etapas, con texto, días y fecha
de cada pendiente (FR-001 a FR-003, T73).

**Independent Test**: con dos pendientes (de hace 12 días y de hoy) la sección aparece con su
antigüedad; sin pendientes, no aparece.

- [X] T013 [P] [US1] `calendarDaysSince(isoDate, now)` en `apps/portal/src/lib/format.ts`, después de `formatCalendarDate` (D4, R7), con los casos de data-model.md §4 en `apps/portal/src/lib/format.test.ts` (incluido el cambio de día por zona horaria y el `desde` futuro)
- [X] T014 [US1] Componente `apps/portal/src/lib/components/project/ClientPending.svelte` (props `items`, `now`; `<section aria-labelledby>` con `h2` `project_pending_heading` y `<ul>`; antigüedad con `project_pending_since` o `project_pending_since_today` y la fecha con `formatCalendarDate`; `wrap-anywhere`; sin `style=` ni `{@html}`) y `client-pending.test.ts` con `renderHtml`: 0, 1, 2 y 10,000 días, orden, escape de `<script>` y `&` (FR-013)
- [X] T015 [US1] Mostrar `ClientPending` en `apps/portal/src/routes/p/[slug]/+page.svelte` entre `ProjectHeader` y la lista de etapas, solo si `view.pending.length > 0` (FR-003); nada en `kind: 'empty'`
- [X] T016 [US1] En `apps/portal/e2e/project-view.e2e.ts`: la lista exacta de `h2` empieza con "Lo que necesitamos de ti"; cada pendiente del repo de ejemplo con su texto y la antigüedad por expresión regular (`desde hace \d+ días? \(…\)` o `desde hoy (…)`). Escribir ahora; se corre en T030

**Checkpoint**: US1 se puede revisar a mano con `pnpm demo:local` (quickstart §3).

---

## Phase 4: User Story 2 - El cliente entiende por qué cambió una fecha estimada (Priority: P2)

**Goal**: "Fecha ajustada · antes X" junto a la fecha estimada, o "Sin fecha estimada · antes X" si se
quitó (FR-004 a FR-006, FR-009, T70).

**Independent Test**: con un `date_changed` de hace 5 días la etapa muestra el aviso; de hace 31 días,
no.

- [X] T017 [US2] `apps/portal/src/lib/components/project/StageSection.svelte`: con `StageView.dateNotice` (data-model.md §3) `adjusted`, después de "Fecha estimada: …" el texto `project_stage_date_adjusted` con `formatCalendarDate(before)`; con `removed`, `project_stage_date_removed` en lugar de la línea de fecha estimada; en `stage-section.test.ts`, los dos casos, sin aviso con `dateNotice` `null`, y que `removed` no pinta "Fecha estimada"
- [X] T018 [US2] En `apps/portal/e2e/project-view.e2e.ts`: "Base del sitio" muestra "Fecha estimada: 20 de diciembre de 2026" y "Fecha ajustada · antes [fecha de `demo-repo-antes`]"; las otras etapas, sin aviso. Se corre en T030

**Checkpoint**: US2 visible en `/p/demo` tras `pnpm demo:local`.

---

## Phase 5: User Story 3 - El cliente entiende por qué cambió el porcentaje sin trabajo nuevo (Priority: P2)

**Goal**: "Se agregaron N tareas · fecha" y "Se quitaron N tareas · fecha" en cada spec, también en los
técnicos (FR-007, FR-008, FR-008a, T71, T72).

**Independent Test**: con un `tasks_added` de 10 a 14 de hace 2 días el spec muestra "Se agregaron 4
tareas · [fecha]"; de hace 31 días, nada; con un `tasks_removed` de 20 a 16, "Se quitaron 4 tareas".

- [X] T019 [US3] `apps/portal/src/lib/components/project/SpecItem.svelte`: después del resumen de avance, aviso de agregadas y luego de quitadas desde `SpecView.taskNotices` (`TaskChangeNotice.count` con `formatCount`, `TaskChangeNotice.at` con `formatDate`; data-model.md §2), antes de la nota técnica; en `spec-item.test.ts`: singular y plural, los dos avisos juntos en ese orden, un spec técnico con aviso, sin avisos si los dos son `null`
- [X] T020 [US3] En `apps/portal/e2e/project-view.e2e.ts`: `003-carrito` muestra "Se agregaron N tareas · [hoy]" y `004-pagos` "Se quitaron N tareas · [hoy]" con los N de `demo-repo-antes`; los demás specs, sin avisos de tareas. Se corre en T030

**Checkpoint**: US3 visible en `/p/demo`.

---

## Phase 6: User Story 4 - Quien quiere más detalle abre la lista de tareas de un spec (Priority: P3)

**Goal**: `<details>` cerrado con todas las tareas de los specs con detalle; nada en técnicos ni en
`detalle: false` (FR-010 a FR-014, R6, R9).

**Independent Test**: `002-catalogo` tiene "Ver las 5 tareas" cerrado y al abrirlo cada tarea dice
"Hecha" o "Pendiente"; `001-base` (técnico) no tiene control ni tareas en el HTML.

- [X] T021 [P] [US4] Componente `apps/portal/src/lib/components/project/SpecTasks.svelte` (prop `tasks: VisibleTask[]`, data-model.md §2 `VisibleTask.text` y `VisibleTask.done`): `<details>` sin `open`, `<summary>` con `project_spec_tasks_toggle`, `<ul>` con un `<li>` por tarea en orden, marca `aria-hidden="true"`, estado en texto (`project_task_done`/`project_task_pending`) y `{task.text}`; sin tachado, sin `style=`, sin `{@html}`; `spec-tasks.test.ts` con 1 y 20 tareas, orden, estado en texto, `details` cerrado y escape de `<script>` y `&`
- [X] T022 [US4] Integrar `SpecTasks` al final de `apps/portal/src/lib/components/project/SpecItem.svelte` solo si `spec.tasks` no es `null`; cambiar la afirmación de 004 en `spec-item.test.ts` ("un spec no pinta `ul`, `ol`, `li` ni `details`") para que siga valiendo en técnicos, `detalle: false` y specs sin tareas, y afirmar lo contrario con `tasks`
- [X] T023 [US4] En `apps/portal/e2e/project-view.e2e.ts`: el desplegable de `002-catalogo` se abre con el teclado (foco en el `summary` y `Enter`), expone su estado expandido y muestra las tareas con "Hecha"/"Pendiente"; `001-base` no tiene `details`; en el contexto sin JavaScript, el desplegable abre y cierra; a 360 px y 1280 px sin desplazamiento horizontal con un desplegable abierto. Se corre en T030

**Checkpoint**: las cuatro historias completas.

---

## Phase 7: Prueba de navegador en CI (FR-022, T74)

**Purpose**: que una vista rota ponga el CI en rojo sin que nadie corra pruebas a mano.

- [X] T024 `apps/portal/playwright.config.ts`: `forbidOnly: !!process.env.CI`, `use.trace: 'retain-on-failure'`, y el comentario de cabecera actualizado (corre en local y en CI, T74; Lighthouse sigue local); un worker, un navegador y `reuseExistingServer: false` sin cambios (D5)
- [X] T025 Job `navegador` en `.github/workflows/ci.yml` según R10: en paralelo a `verificar`, mismas acciones que él (`checkout@v4`, `pnpm/action-setup@v6`, `setup-node@v4`, caché de inlang), caché de `~/.cache/ms-playwright` por versión de Playwright, `playwright install --with-deps chromium`, `.dev.vars` con valores generados (`openssl rand -base64 32`) y `PUBLIC_ORIGIN=http://localhost:5174`, `pnpm test:e2e` con `CI=true`, y `apps/portal/test-results/` como artefacto si falla (`actions/upload-artifact@v4`, 7 días). Sin secretos del repo ni de Cloudflare; comentario de cabecera del archivo actualizado (T29 y T74)

---

## Phase 8: Polish y cierre

**Purpose**: verificaciones finales, mediciones y documentos. Una suite pesada a la vez (D6).

- [X] T026 [P] Revisión de reglas transversales con `grep` sobre lo que tocó 006: ningún texto fijo en `.svelte` fuera de Paraglide, ningún `style=` ni `{@html}`, ningún `$app/*` en `lib/components/project/`, y todos los números y fechas por `#lib/format.js` (FR-018, FR-019); corregir lo que aparezca en este mismo commit
- [X] T027 Medir SC-005 con `pnpm dev --port 5174 --strictPort`: un proyecto local de 15 etapas y 80 specs con listas de 100 tareas y avisos (datos insertados en la D1 local, nunca en remoto); anotar tiempo de respuesta (< 1 s) y peso del HTML, y comprobar con `curl` que la página no trae los `<script>` de arranque de SvelteKit (T76). Resultados al handoff
- [X] T028 Revisión a mano de quickstart §3 sobre `pnpm demo:local`: cada fila de la tabla, JavaScript desactivado, 360 px, y con `curl -sI` (cookie de sesión) `cache-control: private, no-store` y `x-robots-tag: noindex`; `/p/ajeno` y `/p/no-existe` siguen dando el mismo 404. Resultados al handoff
- [X] T029 Con `pgrep` libre (D6): `pnpm check`, `pnpm test` y `pnpm lint` en verde, y `pnpm bundle && git status --short` sin cambios (o el cambio ya versionado en T005); anotar totales por paquete
- [X] T030 Con `pgrep` libre (D6) y sin otra suite corriendo: `pnpm test:e2e` en verde (las pruebas de 004 y las de T016, T018, T020 y T023); anotar número de pruebas y tiempo
- [X] T031 Con `pgrep` libre (D6): simular el job de CI desde un clon limpio según quickstart §5 (sin `.wrangler/` ni datos previos, `.dev.vars` generado, `CI=true pnpm test:e2e`); anotar resultado y tiempo. Borrar el clon al terminar
- [X] T032 Con `pgrep` libre (D6) y `pnpm dev --port 5174 --strictPort` levantado: `pnpm test:a11y` con 95 o más en teléfono y escritorio (SC-004, R12); anotar puntuaciones
- [X] T033 Escribir `docs/handoff/006-detalle-cliente.md` desde `docs/handoff/_plantilla.md`: qué quedó, cómo probarlo, resultados de T027 a T032, decisiones y desviaciones (con actualización de `docs/contexto/especificacion-tecnica.md` si alguna cambia un contrato), riesgos de R3 y R10 cerrados o abiertos (la primera corrida real del job `navegador` queda pendiente del PR), deuda, cumplimiento de D1 a D9 y qué debe saber 007 si hace merge segundo (D7, D8, D9)
- [X] T034 Actualizar `docs/ESTADO.md`: fila de 006 a "En revisión" con el total de tareas y el handoff enlazado, y una línea de bitácora con fecha, agente y dónde quedó (solo la fila y las líneas de 006, D7)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: sin dependencias.
- **Foundational (Phase 2)**: depende de Setup; bloquea todas las historias. Orden interno: T002 → T003 → T004 → T005; T006 y T011 en paralelo con T002 a T005; T007 después de T004 y T006; T008 y T009 después de T007; T010 después de T007; T012 solo depende de Setup (usa `/api/ingest`, no la página), pero conviene hacerla al final de la fase para revisar a mano lo que ya calcula la vista.
- **US1 (Phase 3)**: después de Phase 2. T013 en paralelo con T014 hasta que T014 la necesite; T015 después de T014; T016 después de T012.
- **US2 (Phase 4)**, **US3 (Phase 5)**: después de Phase 2; independientes de US1 entre sí (componentes distintos), pero T019 y T022 tocan el mismo `SpecItem.svelte`: T019 antes que T022.
- **US4 (Phase 6)**: después de Phase 2; T021 en paralelo con lo demás; T022 después de T019 y T021.
- **CI (Phase 7)**: T024 y T025 en cualquier momento después de Phase 2; se validan en T030 y T031.
- **Polish (Phase 8)**: al final, en orden; T029 a T032 **de uno en uno** (D6).

### User Story Dependencies

- **US1 (P1)**: solo Phase 2. Es el MVP.
- **US2 (P2)**: solo Phase 2.
- **US3 (P2)**: solo Phase 2.
- **US4 (P3)**: Phase 2; comparte `SpecItem.svelte` con US3 (orden de archivo, no de funcionalidad).

### Pruebas de navegador

T016, T018, T020 y T023 se escriben con su historia pero se corren juntas en T030, para no levantar
Playwright varias veces en una máquina de 14 GB compartida con 007 (D6).

## Parallel Example

```text
# Phase 2, en paralelo mientras se hace core (T002 a T005):
T006 fixtures de project-view
T011 mensajes de es.json

# Después de Phase 2, componentes en archivos distintos:
T013 calendarDaysSince (US1)
T017 StageSection (US2)
T021 SpecTasks (US4)
```

Al ser un solo agente en un worktree, "paralelo" significa que el orden entre esas tareas es libre;
cada una sigue en su propio commit.

## Implementation Strategy

### MVP primero (US1)

1. Phase 1 y Phase 2 (datos completos de la vista).
2. Phase 3 (pendientes del cliente).
3. Revisar a mano con `pnpm demo:local` (quickstart §3).

### Entrega incremental

US2 y US3 (avisos) y luego US4 (desplegable); después la prueba de navegador en CI y el cierre. Cada
historia deja la vista funcionando y se puede revisar a mano antes de seguir.

### Notas

- Cada tarea en su commit, con su checkbox marcado en ese commit (`feat(006): ...`, `test(006): ...`,
  `docs(006): ...`), terminados con la línea `Co-Authored-By` que indique el encargo.
- `pnpm lint` al cerrar cada fase (`AGENTS.md`), no solo en T029.
- Si una decisión del plan no se puede cumplir, no improvises: desviación en el handoff y, si cambia
  un contrato, actualiza `docs/contexto/especificacion-tecnica.md` en el mismo commit.
