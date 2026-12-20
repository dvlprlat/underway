---

description: "Lista de tareas de 004-portal"
---

# Tasks: Vista del avance para el cliente (v1 básica)

**Input**: Documentos de diseño en `specs/004-portal/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/project-view.md, quickstart.md

**Tests**: incluidos. El plan pide pruebas de unidad (armado y formatos), de componentes (`render` de
`svelte/server`, research R6), de integración con D1 (aislamiento, constitución VIII) y la prueba de
navegador y Lighthouse de `docs/plan/specs-v1.md` (FR-020, FR-021, T50).

**Organization**: por historia de usuario del spec (US1 a US4).

**Regla del repo**: marca cada tarea en el mismo commit que la implementa (`AGENTS.md`). El portal lee
estos checkboxes.

**Pruebas y RAM (14 GB, plan · Pruebas y RAM)**: mientras implementas, corre **solo** el archivo o el
paquete que tocaste, por ejemplo
`pnpm --filter @avances/portal exec vitest --run src/lib/format.test.ts` o
`pnpm --filter @avances/portal test`. No corras `pnpm test` del monorepo en cada tarea. La suite
completa, Playwright y Lighthouse van al final (T038 y T039), uno a la vez. Antes de cualquiera de
ellos (también en T033 y T034), comprueba con `pgrep -af "vitest|playwright|lighthouse"` que
Antigravity (implementa 005) no tenga otra corriendo; si la hay, espera a que termine (C5).

**Coordinación con 005**: acuerdo C1 a C7 en `plan.md` · Coordinación con 005. No toques
`apps/portal/scripts/seed-local.ts`, `lib/server/projects.ts`, nada en `lib/server/testing/` ni
`hooks.server.ts` (C6; si hace falta, anótalo como desviación en el handoff), ni `vite.config.ts` ni
`packages/core`. No regeneres `templates/avances.mjs` (C7). No edites la línea "Versión del contrato"
de la especificación técnica (C3).

**Puertos (C4)**: `pnpm dev --port 5174 --strictPort`, preview en 4174 y
`PUBLIC_ORIGIN=http://localhost:5174` en `apps/portal/.dev.vars`. 5173 y 4173 son de 005.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes)
- **[Story]**: historia a la que pertenece (US1 a US4)

## Path Conventions

Todo en `apps/portal/` salvo los documentos. Abreviaturas: `server/` = `apps/portal/src/lib/server/`,
`components/` = `apps/portal/src/lib/components/project/`, `e2e/` = `apps/portal/e2e/`. Pruebas de
componentes en archivos `*.test.ts` (no `*.svelte.test.ts`, que el proyecto `server` de Vitest
excluye). Pruebas con reloj: `vi.useFakeTimers({ toFake: ['Date'] })`, nunca temporizadores (cuelga
el proxy de wrangler).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: dependencias de desarrollo y configuración de Playwright.

- [X] T001 Agrega `@playwright/test` 1.65.2 y `lighthouse` 13.7.0 (versiones exactas, research R7) a `devDependencies` de `apps/portal/package.json` y corre `pnpm install`; comprueba que `pnpm --filter @avances/portal exec playwright --version` dice 1.65.2 y que usa `~/.cache/ms-playwright/chromium-1255` sin descargar nada
- [X] T002 [P] Agrega `test-results/`, `playwright-report/` y `apps/portal/e2e/.reports/` a `.gitignore` (líneas propias), e incluye `e2e` y `playwright.config.ts` en `include` de `apps/portal/tsconfig.json`; `pnpm --filter @avances/portal check` en verde
- [X] T003 Crea `apps/portal/playwright.config.ts`: `testDir: 'e2e'`, `workers: 1`, `fullyParallel: false`, `retries: 0`, un proyecto `setup` (`testMatch: /setup\.ts/`) y un proyecto `chromium` (`testMatch: /\.e2e\.ts$/`, `dependencies: ['setup']`, `baseURL: 'http://localhost:5174'`), `webServer` con `pnpm dev --port 5174 --strictPort`, `url: 'http://localhost:5174'` y `reuseExistingServer: false` (C4); pon `PUBLIC_ORIGIN=http://localhost:5174` en tu `apps/portal/.dev.vars` local; scripts `test:e2e` (`playwright test`) en `apps/portal/package.json` y `test:e2e` (`pnpm --filter @avances/portal test:e2e`) en `package.json` raíz

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: formatos, mensajes, armado de la vista y componentes base que usan todas las historias.

**⚠️ CRITICAL**: ninguna historia empieza antes de terminar esta fase.

- [X] T004 [P] Escribe `apps/portal/src/lib/format.test.ts` (debe fallar): `formatCount(10000)` → `10,000` y `formatCount(999)` → `999`; `formatCalendarDate('2026-12-20')` → "20 de diciembre de 2026" también con `process.env.TZ` en `America/Los_Angeles` y en `Asia/Tokyo` (sin correrse de día); `formatDate` y `formatTime` de `2026-12-09T20:05:00Z` → "9 de diciembre de 2026" y "14:05" (24 h, `America/Mexico_City`); un instante cerca de medianoche UTC cae en el día correcto de México (contracts/project-view.md · format.ts, T52, T55)
- [X] T005 Implementa `apps/portal/src/lib/format.ts` según contracts/project-view.md · format.ts: `Intl` con región `es-MX` desde un mapa `{ es: 'es-MX' }` sobre `getLocale()` de Paraglide, `hourCycle: 'h23'`, zona `America/Mexico_City` para instantes y `UTC` para fechas de calendario; sin `$app/*`; T004 en verde
- [X] T006 Reemplaza `project_coming_soon` en `apps/portal/messages/es.json` por el bloque de mensajes `project_*` de contracts/project-view.md · Mensajes nuevos, **en ese mismo lugar** (justo después de `project_client`; nunca al final del archivo, C1); `project_stage_pending` con la sintaxis de plural verificada en research R1 (`countPlural` sobre `count`, texto con `{countText}`); la nota técnica literal de T51; corre `pnpm --filter @avances/portal paraglide` y confirma que `project_coming_soon` ya no se usa en ningún archivo
- [X] T007 [P] Crea `apps/portal/src/lib/server/project-view-fixtures.ts` (archivo propio, fuera de `testing/`, C6): `setProjectConfig(db, projectId, config, receivedAt)` que guarda la salida de `avancesConfigSchema` en `config_json`, `setSpecState(db, projectId, { specId, status, total, done, updatedAt })` y `sampleConfig()` con 3 etapas (una con fecha, una sin fecha, una sin tareas contables), specs en los cinco estados y uno técnico
- [X] T008 [P] Escribe `apps/portal/src/lib/server/project-view.test.ts` (pruebas puras de `buildProjectView`, deben fallar), una por regla de data-model.md · Reglas: orden de etapas y specs de la config; spec sin fila → `not_started`; filas huérfanas ignoradas en la vista pero tomadas en `lastUpdatedAt`; `configJson` `null` o inválido → `kind: 'empty'`; técnico cuenta en etapa y proyecto (3 de 4); `pendingSpecs` de `not_started`, `defining` y `planned`; `lastUpdatedAt` = máximo de `configReceivedAt` y `updatedAt`; números iguales a `projectProgress`/`stageProgress`/`specProgress` de `@avances/core` (SC-002)
- [X] T009 Implementa `buildProjectView` y los tipos `ProjectView`, `StageView`, `SpecView` en `apps/portal/src/lib/server/project-view.ts` según data-model.md · Modelo de la vista (`ProjectView`, `StageView.estimatedDate`, `SpecView.technical`, `SpecView.percent`) y contracts/project-view.md; usa `parseStoredConfig` importado de `server/ingest/plan.ts` y el cálculo de `@avances/core` sin reimplementarlo; T008 en verde
- [X] T010 Escribe `apps/portal/src/lib/server/project-view.integration.test.ts` con `createTestD1()` (`beforeAll` de 30 s) y los fixtures de T007 (debe fallar): `loadProjectView` devuelve config, estados y `projectCount` del proyecto; las filas de `spec_states` de **otro** proyecto nunca aparecen (aislamiento, principio IV); `projectCount` = todos los proyectos para un admin (T32) y solo sus membresías para un miembro; con 1 etapa y 1 spec y con 15 etapas y 80 specs hace exactamente un `db.batch()` con el mismo número de consultas (3) (espía sobre `db.batch`; SC-007, sin aserciones de tiempo: se mide a mano en T037)
- [X] T011 Implementa `loadProjectView(db, project, user)` en `apps/portal/src/lib/server/project-view.ts`: un solo `db.batch()` con `projects.config_json` y `config_received_at`, las filas de `spec_states` filtradas por `project.id` (columnas de data-model.md · Lo que se lee) y el conteo de proyectos accesibles; después llama a `buildProjectView`; T010 en verde
- [X] T012 [P] Escribe `apps/portal/src/lib/components/project/progress.test.ts` con `render` de `svelte/server` (debe fallar): `ProgressBar` es un `<svg aria-hidden="true" focusable="false">` con un `rect` de `width="60%"` y ningún atributo `style` (CSP, research R4); `ProgressSummary` con `{ percent: 60, done: 12, total: 20 }` dice "60% · 12 de 20 tareas" y trae barra, con `percent: null` dice "Sin tareas planeadas todavía" y no trae barra, y con `total` 10000 muestra "10,000"; `StatusLabel` da las cinco etiquetas de data-model.md · Etiquetas de estado
- [X] T013 Implementa `ProgressBar.svelte`, `ProgressSummary.svelte` y `StatusLabel.svelte` en `apps/portal/src/lib/components/project/` según contracts/project-view.md · Componentes (barra con `fill-blue-700` sobre `fill-zinc-200`, textos solo de `m.*`, números con `formatCount`, sin `$app/*`); T012 en verde

**Checkpoint**: armado, carga y piezas de presentación listas y probadas.

---

## Phase 3: User Story 1 - El cliente ve de un vistazo cuánto lleva su proyecto (Priority: P1) 🎯 MVP

**Goal**: encabezado con nombre, cliente, estado, % con conteo y barra, y última actualización.

**Independent Test**: con D1 de prueba, el `load` devuelve la vista del proyecto del miembro y el
encabezado renderizado muestra los cinco datos con los números de core (spec US1).

### Tests for User Story 1

- [X] T014 [P] [US1] Escribe `apps/portal/src/routes/p/[slug]/page.server.test.ts` (integración con `createTestD1()`, al estilo de `routes/page.server.test.ts`; debe fallar): miembro → `{ view }` con `kind: 'ready'`; sin sesión → 303 a `/login?redirectTo=%2Fp%2F<slug>`; proyecto ajeno, inexistente y slug inválido → el mismo 404 (`'Not found'`); admin no miembro → 200; `setHeaders` recibe `cache-control: private, no-store` (FR-004)
- [X] T015 [P] [US1] Escribe `apps/portal/src/lib/components/project/header.test.ts` (render de `ProjectHeader`, debe fallar): `h1` con el nombre, "Cliente: …", "Activo"; 2 de 3 → "66%", 199 de 200 → "99%", 12 de 24 → "50% · 12 de 24 tareas"; sin tareas contables → "Sin tareas planeadas todavía" sin barra; `lastUpdatedAt` `2026-12-09T20:05:00Z` → "Actualizado el 9 de diciembre de 2026, 14:05"; enlace "Tus proyectos" solo cuando llega `listHref`

### Implementation for User Story 1

- [X] T016 [US1] Reescribe `apps/portal/src/routes/p/[slug]/+page.server.ts` según contracts/project-view.md · `load`: `requireProjectMember` como primera línea (sin cambios), `loadProjectView(getPlatformDb(), project, user)`, `setHeaders({ 'cache-control': 'private, no-store' })`, devuelve `{ view }`; T014 en verde
- [X] T017 [US1] Implementa `apps/portal/src/lib/components/project/ProjectHeader.svelte` (props de contracts/project-view.md · Componentes: `header`, `progress?`, `lastUpdatedAt?`, `listHref?`), con fecha y hora de `format.ts`; T015 en verde
- [X] T018 [US1] Reemplaza `apps/portal/src/routes/p/[slug]/+page.svelte`: título `m.page_title({ page: nombre, portal: m.portal_name() })`, nombre del portal y `LogoutButton` arriba (como hoy), `ProjectHeader` con `listHref = resolve('/')` solo si `view.header.projectCount > 1` (research R8), `main` con `max-w-3xl` y márgenes de 16 px; sin textos fijos

**Checkpoint**: la página muestra el encabezado real; US1 se puede demostrar sola.

---

## Phase 4: User Story 2 - El cliente recorre las etapas y sus specs (Priority: P1)

**Goal**: etapas en orden con fecha, % y nota de pendientes; specs con título, id, estado, %, barra y
"Técnico" con su nota.

**Independent Test**: con la config de ejemplo (3 etapas, cinco estados, un técnico), las etapas y
los specs salen en el orden de la config con los números y etiquetas del contrato (spec US2).

### Tests for User Story 2

- [X] T019 [P] [US2] Escribe `apps/portal/src/lib/components/project/spec-item.test.ts` (render de `SpecItem`, debe fallar): `h3` con el título y debajo el id (`003-carrito`, T54); las cinco etiquetas de estado; % y barra solo en `in_progress` y `done` ("100% · 20 de 20 tareas" en `done`); técnico → "Técnico" y la nota literal de T51; ningún spec muestra lista de tareas (FR-012)
- [X] T020 [P] [US2] Escribe `apps/portal/src/lib/components/project/stage-section.test.ts` (render de `StageSection`, debe fallar): `h2` con el nombre; "Fecha estimada: 20 de diciembre de 2026" y nada si no hay fecha; resumen con barra o "Sin tareas planeadas todavía"; nota de pendientes para 0 (sin nota), 1 ("1 spec en definición o por iniciar") y 2 (plural); los specs en un `<ol>` en el orden recibido
- [X] T021 [US2] Agrega a `apps/portal/src/routes/p/[slug]/page.server.test.ts` el caso con `sampleConfig()` de T007: etapas y specs en el orden de la config, una etapa "40% · 8 de 20" con 1 pendiente, técnico 3 de 4 sumado a su etapa y al proyecto, alcance que crece (de 12 de 20 a 12 de 24 baja a 50%), fila huérfana ignorada (SC-002)

### Implementation for User Story 2

- [X] T022 [US2] Implementa `apps/portal/src/lib/components/project/SpecItem.svelte` según contracts/project-view.md · Componentes (`SpecView` de data-model.md), id en `text-sm text-zinc-600` (AA), `break-words`; T019 en verde
- [X] T023 [US2] Implementa `apps/portal/src/lib/components/project/StageSection.svelte` con `formatCalendarDate` y `formatCount` para el plural (`count` numérico, `countText` formateado); T020 en verde
- [X] T024 [US2] Agrega a `apps/portal/src/routes/p/[slug]/+page.svelte` la lista ordenada de etapas (`<ol>` de `StageSection`) bajo el encabezado, con estructura `h1` → `h2` → `h3`; T021 en verde

**Checkpoint**: US1 y US2 completas: la vista básica de §10 está entera para proyectos con datos.

---

## Phase 5: User Story 3 - El proyecto sin datos y el proyecto terminado se explican solos (Priority: P2)

**Goal**: estado vacío (sin config o config inválida) y proyecto terminado con o sin fecha de cierre.

**Independent Test**: el `load` de un proyecto sin config y el de uno terminado, más el render del
encabezado en esos casos (spec US3).

### Tests for User Story 3

- [X] T025 [US3] Agrega a `apps/portal/src/routes/p/[slug]/page.server.test.ts`: proyecto sin config → `kind: 'empty'`; `config_json` que no cumple el esquema → `kind: 'empty'` (no 500); proyecto `finished` con datos → `kind: 'ready'` con su desglose y `closedAt`
- [X] T026 [US3] Agrega a `apps/portal/src/lib/components/project/header.test.ts`: `finished` con `closedAt` `2026-12-20T18:00:00Z` → "Terminado · 20 de diciembre de 2026" (hora de México, T52) y sin "Activo"; `finished` sin `closedAt` → "Terminado" solo; con `kind: 'empty'` el encabezado no trae resumen ni "Actualizado"

### Implementation for User Story 3

- [X] T027 [US3] Completa el estado del proyecto en `apps/portal/src/lib/components/project/ProjectHeader.svelte` (`project_status_finished_on` con `formatDate`, o `project_status_finished` sin fecha); T026 en verde
- [X] T028 [US3] Agrega a `apps/portal/src/routes/p/[slug]/+page.svelte` el estado vacío (FR-014): encabezado básico y `project_empty_title`/`project_empty_body`, sin resumen, etapas ni fecha; T025 en verde

**Checkpoint**: todos los casos de datos de la vista cubiertos.

---

## Phase 6: User Story 4 - La vista se lee bien en un teléfono y con tecnologías de asistencia (Priority: P2)

**Goal**: 360 px sin desplazamiento horizontal, teclado, AA, sin JavaScript; prueba de navegador y
Lighthouse ≥ 95 en local (T50).

**Independent Test**: `pnpm test:e2e` y `pnpm test:a11y` en verde con los datos de ejemplo (spec US4).

### Datos de ejemplo (FR-022)

- [X] T029 [P] [US4] Crea el repo de ejemplo en `apps/portal/e2e/fixtures/demo-repo/`: `.avances.yml` con `proyecto: demo` y las etapas de `sampleConfig()` (una con `fecha_estimada`, otra sin ella, otra solo con specs sin tareas), un spec técnico en desarrollo, specs en los cinco estados (el `not_started` solo en el `.avances.yml`, sin carpeta) y `specs/*/tasks.md` con líneas reales del formato de Spec Kit; en una copia temporal del fixture (con `git init` y un commit), comprueba con `templates/avances.mjs` que `validar` acepta la config y que `push --all --dry-run` termina con código 0: el spec que está en la config sin carpeta no hace fallar al CLI
- [X] T030 [US4] Escribe `apps/portal/e2e/demo-data.ts` (research R7): comprueba que `http://localhost:5174` responde (si no, mensaje "levanta pnpm dev --port 5174 --strictPort"), corre `pnpm db:migrate:local` y `pnpm db:seed:local` (lee el token de la línea "Token de ingesta de demo: …" sin modificar `seed-local.ts`), borra `rate_limit` con `key LIKE 'avances:%'` en la D1 local, copia el fixture de T029 a un directorio temporal, hace `git init` y un commit, y corre `node templates/avances.mjs push --all` con `AVANCES_URL=http://localhost:5174` y ese token; idempotente; scripts `demo:local` en `apps/portal/package.json` y en `package.json` raíz
- [X] T031 [US4] Crea `apps/portal/e2e/setup.ts` (proyecto `setup` de Playwright) que llama a `demo-data.ts`; si el orden `webServer` → `setup` no funciona en Playwright 1.65 (riesgo del plan), pide `pnpm demo:local` antes de `pnpm test:e2e` y anótalo para el handoff

### Prueba de navegador y accesibilidad

- [X] T032 [US4] Escribe `apps/portal/e2e/project-view.e2e.ts`: entra en `/login` con `cliente@example.com`, lee el código del correo simulado más nuevo de `apps/portal/.wrangler/tmp/email/*/email-text/` (creado después de enviar el formulario), lo escribe y llega a `/p/demo`; en 1280 px y en 360 px (misma sesión, `setViewportSize`) comprueba el `h1`, "Cliente: Cliente de ejemplo", "Activo", el patrón "N% · X de Y tareas", "Actualizado el …", los `h2` de etapas en orden, las cinco etiquetas de estado, "Técnico" con su nota, "Sin tareas planeadas todavía", la nota de pendientes, y `document.documentElement.scrollWidth <= clientWidth`; en un contexto nuevo con `javaScriptEnabled: false` y la misma cookie, el mismo contenido
- [X] T033 [US4] Ajusta estilos en `apps/portal/src/lib/components/project/*.svelte` y `apps/portal/src/routes/p/[slug]/+page.svelte` hasta que T032 pase a 360 px: `break-words`/`min-w-0` en títulos largos, foco visible en enlaces y botón, contraste AA (zinc-700/600 y blue-700 sobre blanco), nada que dependa solo del color; corre solo `pnpm --filter @avances/portal exec playwright test` (con el puerto 5174 libre, porque Playwright levanta su servidor, y tras el `pgrep` de C5)
- [X] T034 [US4] Escribe `apps/portal/e2e/lighthouse.ts` y los scripts `test:a11y` (`tsx e2e/lighthouse.ts` en `apps/portal/package.json`; `pnpm --filter @avances/portal test:a11y` en la raíz): entra con Playwright (como T032), toma la cookie de sesión, **cierra** el navegador y luego corre `lighthouse` 13.7 por su API de Node, solo categoría `accessibility`, perfiles móvil y escritorio sobre `http://localhost:5174/p/demo` (usa un `pnpm dev --port 5174 --strictPort` ya levantado), con `chromePath = chromium.executablePath()` y la cookie en `extraHeaders`; guarda los reportes en `apps/portal/e2e/.reports/`, imprime las dos puntuaciones y sale con código 1 si alguna es < 95; si Lighthouse no acepta ese Chromium, usa `CHROME_PATH` con otro Chrome local y anótalo (riesgo del plan)

**Checkpoint**: las cuatro historias completas y verificadas en local.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T035 [P] Revisa que no queden textos fijos en `apps/portal/src/routes/p/[slug]/+page.svelte` y `apps/portal/src/lib/components/project/*.svelte` (SC-005): `grep` de letras fuera de `{m.…}` y de clases; corrige lo que aparezca
- [X] T036 [P] Revisa `docs/contexto/especificacion-tecnica.md` §10: si la implementación se desvió del contrato (textos, cabeceras, formatos), actualízalo en este PR y regístralo en la sección "Desviaciones" del handoff; decisiones nuevas de este spec con T56 a T59 en `docs/contexto/decisiones.md`
- [X] T037 Recorre `specs/004-portal/quickstart.md` §3 a mano con `pnpm dev --port 5174 --strictPort` y `pnpm demo:local` (SC-001): todos los elementos, proyecto terminado, proyecto sin datos, admin, 404 y cabeceras; mide el tiempo de respuesta de `/p/<slug>` con 15 etapas y 80 specs (objetivo < 1 s, SC-007); comprobación C7: si 005 ya está en `main`, intégralo (`git merge origin/main`) y confirma que `pnpm demo:local` funciona con el `templates/avances.mjs` nuevo (CLI 0.2.0), y si no está, anota en el handoff que 005, al hacer merge segundo, debe comprobarlo; anota lo encontrado para el handoff
- [X] T038 Verificación final, **uno a la vez** y tras comprobar con `pgrep -af "vitest|playwright|lighthouse"` que Antigravity (005) no está probando (C5): `pnpm check`, después `pnpm test`, después `pnpm lint`; todo en verde
- [X] T039 Tras el `pgrep` de C5 y con el puerto 5174 libre: `pnpm test:e2e`; cuando termine, levanta `pnpm dev --port 5174 --strictPort` y corre `pnpm test:a11y`; anota número de pruebas, duración y las dos puntuaciones de Lighthouse (≥ 95, SC-003, SC-004)
- [X] T040 Escribe `docs/handoff/004-portal.md` desde `docs/handoff/_plantilla.md` (resultados de T038 y T039; desviaciones, entre ellas que Playwright y Lighthouse corren solo en local, no en CI (T50); riesgos del plan resueltos, coordinación con 005: archivos compartidos y cómo quedaron, y lo que 006 necesita saber: dónde agregar pendientes, avisos y desplegable) y actualiza la fila de 004 y la bitácora de `docs/ESTADO.md`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: sin dependencias. T003 necesita T001.
- **Foundational (Phase 2)**: después de Setup (T006 y T013 usan los mensajes). Bloquea las historias.
- **US1 (Phase 3)**: después de Foundational.
- **US2 (Phase 4)**: después de Foundational; T024 necesita la página de T018.
- **US3 (Phase 5)**: después de US1 (extiende `ProjectHeader` y la página).
- **US4 (Phase 6)**: después de US1 a US3 (prueba la vista completa). T029 puede empezar antes.
- **Polish (Phase 7)**: al final; T038 y T039 en serie, nunca a la vez.

### Within Each Phase

- Las pruebas se escriben primero y fallan; luego la implementación las pone en verde.
- T005 después de T004; T009 después de T008; T011 después de T009 y T010; T013 después de T012.
- T030 después de T029; T031 después de T030; T032 después de T031; T034 después de T032.

### Parallel Opportunities

- Setup: T002 en paralelo con T001.
- Foundational: T004, T007, T008 y T012 en paralelo (archivos distintos); T006 en paralelo con T004.
- US1: T014 y T015 en paralelo.
- US2: T019 y T020 en paralelo; T022 y T023 en paralelo. T021 edita `page.server.test.ts`, creado en
  T014: va después.
- US3: sin tareas en paralelo marcadas; T025 edita `page.server.test.ts` (T014, T021) y T026 edita
  `header.test.ts` (T015).
- US4: T029 en paralelo con cualquier tarea de US2 o US3.
- Polish: T035 y T036 en paralelo.

## Parallel Example: User Story 2

```text
Task: "T019 [US2] spec-item.test.ts"
Task: "T020 [US2] stage-section.test.ts"
# luego, en paralelo:
Task: "T022 [US2] SpecItem.svelte"
Task: "T023 [US2] StageSection.svelte"
```

Las tareas en paralelo comparten la regla de RAM: cada una corre solo su archivo de pruebas.

## Implementation Strategy

### MVP First

1. Phase 1 y Phase 2.
2. Phase 3 (US1): la página ya muestra cuánto lleva el proyecto. Parar y validar con las pruebas.
3. Phase 4 (US2): la vista básica de §10 está completa para proyectos con datos.

### Incremental Delivery

4. Phase 5 (US3): proyecto vacío y terminado.
5. Phase 6 (US4): datos de ejemplo, Playwright y Lighthouse en local.
6. Phase 7: textos, contrato, revisión a mano, verificación final y handoff.

Total: 40 tareas (Setup 3, Foundational 10, US1 5, US2 6, US3 4, US4 6, Polish 6).
