---

description: "Lista de tareas de 011-reporte-cliente"
---

# Tasks: El portal se lee como un reporte de avance

**Input**: `specs/011-reporte-cliente/`: plan.md, spec.md, research.md (R1 a R12), data-model.md, contracts/
(`historial.md`, `paginas.md`, `marca.md`), quickstart.md y maquetas/

**Implementa**: Antigravity, razonamiento alto, worker de Orca en el worktree `011-reporte-cliente`. Respaldo: Sonnet 5.5 ·
`high`.

**Tests**: incluidos; el spec pide pruebas con un proyecto corto y uno largo.

**Regla del repo**: una tarea por commit, marcada en **ese mismo commit** (`feat(011): … (T0NN)`). Sin agrupar. El portal lee
estos checkboxes.

**Mientras implementas**: corre solo las pruebas del archivo que tocas; `pnpm check` y `pnpm lint` al cerrar cada fase.
Vitest, Playwright y Lighthouse, uno a la vez (14 GB de RAM). Rutas sin prefijo: dentro de `apps/portal/`.

**Siempre**: cero textos fijos (Paraglide, prefijo `report_`), nada de `style="…"` ni SVG importado sin `?no-inline`, y
ningún texto de tareas fuera de Etapas. No copies el HTML de las maquetas: usa Tailwind con los nombres de
`contracts/marca.md`.

## Phase 1: Base visual y marca

**Purpose**: colores, letra y marca neutra, para todas las pantallas.

- [x] T001 Crear `src/lib/brand/`: `brand.css` (`@font-face` y variables `@theme` nuevas, sin redefinir colores de Tailwind), `colors.ts`, `fonts/dm-sans-latin.woff2` (copia de `specs/011-reporte-cliente/maquetas/dm.woff2`) con su `OFL.txt`, `icon.svg` y una prueba que compare `colors.ts` con `brand.css` (contracts/marca.md)
- [x] T002 Aplicar la base en `src/routes/layout.css` y `src/app.html`: fondo, letra, números tabulares, foco y las clases comunes `.button`, `.field`, `.link` y `.error` con los colores nuevos; precargar la letra
- [x] T003 [P] Crear `src/lib/server/brand.ts` (`readBrand`) con pruebas, según data-model.md "Config del Worker": `BRAND_NAME`, `BRAND_LOGO_SVG` y `BRAND_ICON_SVG`; agregar los tres nombres a `scripts/local-config.ts` (como las secretas de GitHub, T129) y a `.dev.vars.example`
- [x] T004 Crear `src/routes/marca/[archivo]/+server.ts` con sus cabeceras, hacer que `src/lib/server/auth/hook.ts` salte `/marca/` (prueba: sin leer sesión y sin `Set-Cookie`), apuntar el ícono de `src/app.html` a `/marca/icono.svg` y borrar `static/favicon.svg`
- [x] T005 Crear `src/routes/+layout.server.ts` (solo `brand: { name, hasLogo }`), `src/lib/components/Logo.svelte` y `src/lib/components/TopBar.svelte` con pruebas de las dos formas del logo y de los enlaces según la persona
- [x] T006 Cambiar `m.portal_name()` por el nombre de la marca en rutas, `AdminHeader.svelte`, `src/lib/server/email/` y `platform.ts`; borrar la clave `portal_name` de `messages/es.json` y ajustar las pruebas a "Underway"

---

## Phase 2: Datos del historial

**Purpose**: guardar y leer cómo terminó cada día. Bloquea US1 y US3.

- [x] T007 Agregar a `src/lib/server/db/schema.ts` la tabla de data-model.md `ProjectDay` (`ProjectDay.project_id`, `ProjectDay.day`, `ProjectDay.stages_json`, `ProjectDay.recorded_at`) y `Project.history_backfilled_at`; generar `migrations/0002_*.sql` con `pnpm db:generate` y comprobar que solo agrega; sumar la tabla a los limpiadores de pruebas
- [x] T008 Crear `packages/core/src/history.ts` con el esquema `DayState` de data-model.md, `dayState`, `parseDayState`, `stateProgress` (comparte la suma de `progress.ts`), `weekOf` y `addDays`, con pruebas
- [x] T009 Agregar `compareStates` y `dropCauses` a `packages/core/src/history.ts` con los casos obligatorios de contracts/historial.md
- [x] T010 Agregar `buildWeeks` y `recentChanges` a `packages/core/src/history.ts` con pruebas: huecos, cambio de año, proyecto terminado, menos de 7 días de registro
- [x] T011 Agregar `replaySnapshots` y `stageFinishedAt` (research R6) a `packages/core/src/history.ts`, con pruebas, y exportar el módulo en `packages/core/src/index.ts`
- [x] T012 Agregar `calendarDay` a `src/lib/format.ts` y crear `src/lib/server/history/record.ts` (`recordProjectDay`, research R2) con pruebas de integración: upsert del día, `ProjectDay.recorded_at` menor que no pisa, sin `items_json`
- [x] T013 Llamar a `recordProjectDay` después del `batch` en `applyIngest` (`src/lib/server/ingest/service.ts`), con pruebas: token y App de GitHub, dos envíos en paralelo, y una falla del registro que no cambia la respuesta `200`
- [x] T014 Llamar a `recordProjectDay` tras el reinicio en `src/lib/server/admin/specs.ts`, con prueba: la parte queda por empezar ese día y una falla no impide el reinicio
- [x] T015 Crear `src/lib/server/history/backfill.ts` (`ensureHistory`, research R3) con pruebas de integración: varias ramas, config que cambia, páginas de 200, dos corridas iguales, falla, y ningún texto de tareas en `project_days`
- [x] T016 Crear `src/lib/server/history/load.ts` (`loadRecentDays`, `loadWeekEnds`) con pruebas de integración: domingo y lunes, una sola fila, fila ilegible y otro proyecto que nunca aparece
- [x] T017 Crear `e2e/history-data.ts` y usarlo en `e2e/demo-data.ts`: envíos de semanas pasadas para `demo` (55%, 16 de 29) y el proyecto `demo-largo` (9 etapas, 33 partes, 84%, 226 de 267, 13 semanas, dos bajadas) con sus datos de `maquetas/generar-d.py`; usuario `varios@example.com` con los dos. `cliente@example.com` sigue solo en `demo`

**Pausa 1**: termina el turno y reporta. El orquestador revisa migración, registro y relleno antes de seguir.

---

## Phase 3: User Story 1 - Saber en segundos cómo va mi proyecto (P1) 🎯 MVP

**Goal**: encabezado fijo, pestañas y Resumen.

**Independent Test**: `demo` y `demo-largo` a 1280 y 360 px contra `cliente-d.html` y `cliente-d-largo.html`.

- [x] T018 [US1] Agregar a `src/lib/format.ts` la fecha corta (sin año si está a 6 meses o menos) y mes con año, con pruebas
- [x] T019 [US1] Crear `src/lib/server/report.ts` con `loadReportHeader` y `loadSummary` (contracts/paginas.md), con pruebas de los dos proyectos, fecha pasada, historia corta, sin avance, sin tareas y terminado
- [x] T020 [P] [US1] Crear en `src/lib/components/report/` `ProgressBar.svelte`, `PartsBar.svelte` y `StatusMark.svelte`, con anchos como atributos SVG, y sus pruebas
- [x] T021 [US1] Crear `src/lib/components/report/ReportShell.svelte`: barra superior, encabezado fijo (solo con 30rem de alto o más) y pestañas, con pruebas de los textos del conteo
- [x] T022 [US1] Crear `SummaryFacts.svelte`, `PendingList.svelte` y `WorkingList.svelte` en `src/lib/components/report/`, con pruebas de 0, 5 y 8 elementos
- [x] T023 [US1] Reescribir `src/routes/p/[slug]/+page.server.ts` y `+page.svelte` como Resumen, crear `+layout.server.ts` solo con `csr = false`, y una prueba que recorra todos los `+page.server.ts` de la carpeta: sin sesión, ajeno e inexistente
- [x] T024 [US1] Actualizar `e2e/project-view.e2e.ts` para el Resumen: los dos proyectos, encabezado visible al final de la página, alto de `demo-largo` (SC-001), 360 px, sin JavaScript y sin identificadores
- [x] T025 [US1] Crear `e2e/capturas.ts` y el script `capturas` en `package.json`: cada pantalla junto a su maqueta a 1280 y 360 px en `e2e/.reports/capturas/`

---

## Phase 4: User Story 2 - Revisar las etapas sin perderme (P1)

**Goal**: pestaña Etapas.

**Independent Test**: `demo` con todo abierto y `demo-largo` solo con las etapas en marcha, con teclado y sin JavaScript.

- [x] T026 [US2] Agregar `loadStages` a `src/lib/server/report.ts`, con pruebas de qué etapas abren, "Terminada en…" con y sin registro, fecha anterior (T70) y tareas ocultas (conserva las dos barreras de 006)
- [x] T027 [US2] Crear `StageRow.svelte`, `PartRow.svelte` y `PartTasks.svelte` en `src/lib/components/report/`, con pruebas de los cinco estados, "Técnico" y nombres de 200 caracteres
- [x] T028 [US2] Crear `src/routes/p/[slug]/etapas/+page.server.ts` y `+page.svelte`, con la nota de "Técnico" una sola vez
- [x] T029 [US2] Borrar `src/lib/components/project/`, `src/lib/server/project-view.ts`, sus pruebas ya cubiertas y las claves `project_*` sin uso de `messages/es.json`
- [x] T030 [US2] Agregar a `e2e/project-view.e2e.ts` las pruebas de Etapas: teclado, estado anunciado, texto oculto ausente del HTML y 360 px

---

## Phase 5: User Story 3 - Entender cómo ha avanzado y por qué bajó (P2)

**Goal**: pestaña Historial.

**Independent Test**: `demo-largo` muestra 13 semanas y dos bajadas con su causa; un proyecto de hoy no muestra gráfica.

- [x] T031 [US3] Agregar `loadHistory` a `src/lib/server/report.ts` (13 semanas, corte de cambios y `?todo=1`), con pruebas de que la última semana coincide con el encabezado (SC-005)
- [x] T032 [US3] Crear `WeekChart.svelte` (dos tamaños, marcas numeradas), `DropList.svelte` y `WeekTable.svelte` en `src/lib/components/report/`, con pruebas de 2, 13 y 60 semanas y de semanas sin porcentaje
- [x] T033 [US3] Crear `ChangeList.svelte` en `src/lib/components/report/` con todos los textos de contracts/historial.md y sus plurales, con pruebas
- [x] T034 [US3] Crear `src/routes/p/[slug]/historial/+page.server.ts` y `+page.svelte`, con los mensajes de poca historia y de falla
- [x] T035 [US3] Agregar a `e2e/project-view.e2e.ts` las pruebas de Historial: causas, tabla, "Ver los N cambios anteriores", 360 px, y reenviar lo mismo sin que aparezcan cambios (SC-006)

---

## Phase 6: User Story 4 - Imprimir o guardar el reporte (P2)

**Goal**: todo el reporte en un documento.

**Independent Test**: `demo-largo` a PDF en carta y A4.

- [x] T036 [US4] Crear `src/routes/p/[slug]/imprimir/+page.server.ts` y `+page.svelte` con los componentes del reporte sin topes ni `<details>`, los estilos de impresión y `static/imprimir.js`
- [x] T037 [US4] Agregar a `e2e/project-view.e2e.ts` la prueba de impresión: 33 partes visibles sin abrir nada, ningún texto de tareas, controles ausentes en papel y PDF generado en carta y A4

**Pausa 2**: corre `capturas`, termina el turno y reporta. El dueño compara con las maquetas.

---

## Phase 7: User Story 5 - Reconocer la marca desde el correo hasta el reporte (P2)

**Goal**: entrada, portada, error y correos.

**Independent Test**: recorrido de invitación a reporte con `varios@example.com`.

- [x] T038 [P] [US5] Rediseñar `src/routes/login/+page.svelte` según `maquetas/entrada*.html`, sin cambiar textos, campos ni actions
- [x] T039 [US5] Ampliar `listProjectsForUser` en `src/lib/server/projects.ts` con el avance (sin `items_json`, en trozos por T130) y rediseñar `src/routes/+page.svelte`, con pruebas de aislamiento y de que coincide con el reporte
- [x] T040 [P] [US5] Rediseñar `src/routes/+error.svelte` según `maquetas/error.html`; el 404 ajeno y el inexistente siguen siendo idénticos
- [x] T041 [P] [US5] Rehacer `src/lib/server/email/templates.ts` con tablas (research R11) y sus pruebas: sin imágenes, código en un solo texto, valores escapados y texto plano igual
- [x] T042 [US5] Agregar `e2e/entrada.e2e.ts`: entrada, portada y error a 1280 y 360 px con `varios@example.com`

---

## Phase 8: User Story 6 - Poner otra marca (P3)

**Goal**: configurar nombre, logo e ícono sin tocar el código.

**Independent Test**: quickstart §4, paso 4.

- [x] T043 [US6] Escribir `src/lib/brand/README.md` y la sección "Marca" de `README.md` (raíz): los tres valores, el tope de 5 KB, colores, letra y su licencia; probar una marca de ejemplo en página, título y correo en `src/lib/server/brand.test.ts`

---

## Phase 9: Verificación y cierre

- [x] T044 Ampliar `e2e/lighthouse.ts` a todas las pantallas con los dos proyectos, subir el mínimo a 100, revisar `/admin` con capturas a 1280 y 360 px, y correr quickstart §1 a §4; corregir lo que salga
- [x] T045 Escribir `docs/handoff/011-reporte-cliente.md` (resultados, desviaciones, pasos del dueño de quickstart §5 y §6, y lo que 012 debe reutilizar), confirmar que `docs/contexto/especificacion-tecnica.md` coincide con lo hecho y actualizar `docs/ESTADO.md`

---

## Dependencies & Execution Order

- Fase 1 → Fase 2 → US1. US2 y US3 dependen de US1 (encabezado y `report.ts`). US4 depende de US2 y US3.
- US5 solo necesita la fase 1 (T039 usa la barra de T020). US6 solo necesita la fase 1.
- Un solo agente, en orden. Las `[P]` no comparten archivos, pero no ganan nada en paralelo por la RAM.

## Parallel Example

```text
Fase 1: T003 junto a T002
US5: T038, T040 y T041
```

## Implementation Strategy

MVP: fases 1 a 3 (Resumen con datos reales). No se publica por partes: el merge lleva las nueve fases, porque el Resumen solo
quitaría la vista de etapas que hoy existe. Las dos pausas sirven para corregir temprano.
