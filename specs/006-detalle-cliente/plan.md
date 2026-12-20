# Implementation Plan: Pendientes, avisos de cambios y detalle de tareas en la vista del cliente

**Branch**: `006-detalle-cliente` | **Date**: 2026-12-10 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/006-detalle-cliente/spec.md`

**Implementa**: Sonnet 5.5 · `high` (nivel Medio-alto de `docs/plan/specs-v1.md`), worker de Orca en
este worktree.

## Summary

La vista `/p/[slug]` de 004 agrega cuatro cosas que ya se guardan desde 003: la sección "Lo que
necesitamos de ti" con los pendientes del cliente (días y fecha, T73); "Fecha ajustada · antes X" o
"Sin fecha estimada · antes X" en las etapas (T70); "Se agregaron / Se quitaron N tareas · fecha" en
los specs (T71, T72); y un `<details>` cerrado con las tareas de los specs con detalle. Todo sale de un
solo `db.batch()` con una consulta más (eventos de los últimos 30 días) y la columna `items_json`.
Las reglas de los avisos y la lectura defensiva de lo guardado van en `packages/core/src/notices.ts`
(T75); la página deja de hidratarse (`csr = false`, T76) para no mandar la lista de tareas dos veces.
La prueba de navegador pasa al CI de GitHub (T74). Sin cambios al payload, a `.avances.yml`, al
esquema ni a `/api/ingest`.

## Technical Context

**Language/Version**: TypeScript 6.0.3 estricto, Node 24 (local y CI), Svelte 5.60.2 (runes).

**Primary Dependencies** (instaladas, research §tabla): SvelteKit 3.5.0 con
`@sveltejs/adapter-cloudflare` 9.0.1, Drizzle ORM 0.45.4 (`drizzle-orm/d1`), Paraglide 3.5.0,
Tailwind 4.3.5, zod (en `packages/core`). Sin dependencias nuevas.

**Storage**: Cloudflare D1. Solo lectura de `projects.config_json`, `spec_states` (+ `items_json`) y
`events`. Sin migraciones.

**Testing**: Vitest 5.1.2 (core: reglas puras; portal: `project-view` con D1 local real, componentes
con `renderHtml`, `format`); Playwright 1.65.2 (local y CI, T74); Lighthouse 13.7.0 (solo local).

**Target Platform**: Cloudflare Workers (producción, `avances.astel.mx`); `pnpm dev` con workerd de
wrangler 4.171.1 en local y en el job de CI.

**Project Type**: monorepo web (portal SvelteKit + paquete de dominio).

**Performance Goals**: SC-005: 15 etapas, 80 specs, listas de hasta 100 tareas, < 1 s en local; un
solo viaje a la base (FR-020).

**Constraints**: CSP estricta (sin `style=`), sin JavaScript obligatorio, accesibilidad ≥ 95, 360 px,
textos solo en Paraglide, aislamiento por proyecto, RAM de 14 GB compartida con 007 (acuerdo D6).

**Scale/Scope**: 1 función nueva en `format.ts`, 1 módulo nuevo en core, 2 componentes nuevos, 3
componentes y 2 módulos del portal modificados, 10 mensajes, 1 job de CI, datos de ejemplo.

## Constitution Check

*GATE: antes de la Fase 0 y otra vez después del diseño.*

| Principio | Cómo se cumple | Estado |
|---|---|---|
| I. Transparencia | Los avisos explican por qué cambió el % o una fecha; se avisa también cuando se quitan tareas (T72). No cambia el cálculo del % | ✅ |
| II. Nada se queda fuera | Los specs técnicos siguen visibles y también muestran sus avisos de tareas (FR-008) | ✅ |
| III. Lo que no se muestra no se envía | La vista decide con la config vigente: técnicos y `detalle: false` no llevan tareas a `data` ni al HTML aunque haya `items_json` viejo (R6, SC-003). El CLI no cambia | ✅ |
| IV. Aislamiento | `requireProjectMember` sigue siendo la primera línea; las 4 consultas filtran por `project.id` (FR-015); prueba de integración con eventos de otro proyecto | ✅ |
| V. Mínima fricción | `<details>` nativo, SSR sin hidratación (T76), 360 px, Lighthouse ≥ 95 | ✅ |
| VI. Una sola lógica de dominio | Lectura de `detail_json`/`items_json` y reglas de los avisos en core (T75) con los esquemas que ya estaban ahí | ✅ |
| VII. Contratos explícitos | Sin cambios al payload, `.avances.yml` ni esquema; §10 de la especificación técnica se actualizó en el clarify y se completa con T75/T76 en este plan | ✅ |
| VIII. Pruebas sobre el dominio | `notices.test.ts` en core (tabla de casos de data-model §2); integración con D1 para aislamiento y ventana | ✅ |
| IX. Sin servicios nuevos | Ninguno. El job de CI usa GitHub Actions, que ya existe (T29) | ✅ |
| X. Handoff | `docs/handoff/006-detalle-cliente.md` y `ESTADO.md` al cerrar; cada tarea marcada en su commit | ✅ |

Revisión después del diseño: sin violaciones; Complexity Tracking vacío.

## Project Structure

### Documentation (this feature)

```text
specs/006-detalle-cliente/
├── plan.md                 # este archivo
├── research.md             # Fase 0 (R1 a R12)
├── data-model.md           # Fase 1: lo que se lee, core/notices, tipos de la vista
├── quickstart.md           # Fase 1: cómo comprobarlo
├── contracts/
│   └── project-view.md     # delta sobre el contrato de 004
├── checklists/requirements.md
└── tasks.md                # Fase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
packages/core/src/
├── notices.ts               # nuevo (T75): parseStoredItems, stageDateNotice, specTaskNotices
├── notices.test.ts          # nuevo
├── payload.ts               # exporta taskItemSchema para notices.ts (sin cambiar su forma)
└── index.ts                 # bloque de exportación nuevo después del de events.ts (D9)

apps/portal/
├── messages/es.json                         # 10 claves project_* (D4)
├── playwright.config.ts                     # forbidOnly y trace en CI (R10)
├── src/lib/format.ts                        # + calendarDaysSince (D4: después de formatCalendarDate)
├── src/lib/format.test.ts                   # casos de data-model §4
├── src/lib/server/project-view.ts           # 4 consultas, items_json, events, now, pending
├── src/lib/server/project-view.test.ts      # reglas de la vista (pura)
├── src/lib/server/project-view.integration.test.ts   # batch de 4, ventana, aislamiento
├── src/lib/server/project-view-fixtures.ts  # eventos e items de ejemplo
├── src/lib/components/project/
│   ├── ClientPending.svelte                 # nuevo
│   ├── SpecTasks.svelte                     # nuevo
│   ├── StageSection.svelte                  # aviso de fecha
│   ├── SpecItem.svelte                      # avisos de tareas + SpecTasks
│   └── *.test.ts                            # pending, spec-tasks, stage-section, spec-item
├── src/routes/p/[slug]/+page.server.ts      # csr = false, now
├── src/routes/p/[slug]/+page.svelte         # ClientPending entre encabezado y etapas
├── src/routes/p/[slug]/page.server.test.ts
└── e2e/
    ├── demo-data.ts                         # dos envíos + borrar eventos de demo (R11)
    ├── fixtures/demo-repo/.avances.yml      # + pendientes_cliente
    ├── fixtures/demo-repo-antes/            # nuevo: .avances.yml y tasks.md de "antes"
    └── project-view.e2e.ts                  # elementos nuevos

.github/workflows/ci.yml                     # job `navegador` (T74, R10)
```

**Structure Decision**: la del repo. Core para reglas y validación de lo guardado; el portal para
armar la vista, formatear y pintar. Sin rutas nuevas.

## Diseño

### Datos

`loadProjectView(db, project, user, now)` hace un `db.batch()` de 4 consultas (R2) y pasa todo a
`buildProjectView`, que es pura. Por etapa: `dateNotice = stageDateNotice(events, etapa.nombre,
etapa.fecha_estimada ?? null)`. Por spec: `taskNotices = specTaskNotices(events, spec.id)` y `tasks`
según R6. `pending` = `config.pendientes_cliente` mapeado a `{ what, since }`. `now` se toma una vez
en el `load` y se devuelve en `data` para que `ClientPending` calcule los días con
`calendarDaysSince` (R7).

### Presentación

Contrato en [contracts/project-view.md](./contracts/project-view.md). Puntos que la implementación no
debe perder:

- `export const csr = false` en `+page.server.ts` (T76); comprobar que el HTML ya no trae los
  `<script>` de arranque de SvelteKit ni los datos serializados, y que `LogoutButton` y el enlace
  "Tus proyectos" siguen funcionando.
- Ningún `{@html}`; textos de tareas y pendientes con `wrap-anywhere`.
- El aviso de fecha `removed` reemplaza la línea "Fecha estimada" (la etapa ya no tiene fecha).
- Orden dentro de `SpecItem`: encabezado, resumen de avance, aviso de agregadas, aviso de quitadas,
  nota técnica (si aplica), desplegable (si aplica).
- `spec-item.test.ts` de 004 afirma que un spec no pinta `ul`, `ol`, `li` ni `details`: se cambia para
  los specs con tareas visibles y se conserva para técnicos y `detalle: false`.
- La prueba de navegador de 004 afirma la lista exacta de `h2`: agregar "Lo que necesitamos de ti" al
  principio.

### Pruebas

- **Core** (`notices.test.ts`): cada fila de las tablas de casos de data-model §2, más detalles
  inválidos (JSON roto, tipos cambiados, `from`/`to` negativos), `items_json` con `phase` y sin ella,
  arreglo vacío y `null`.
- **Portal, puras**: `buildProjectView` con `now` fijo (pendientes, técnicos sin `tasks`, `detalle:
  false` con `items_json` viejo → sin `tasks`, `not_started` sin `tasks`); `calendarDaysSince` con la
  tabla de data-model §4.
- **Portal, D1 local** (`project-view.integration.test.ts`): un `batch` de **4** consultas; eventos de
  hace 29 días, exactamente 30 días, 30 días y 1 minuto y 31 días con `now` fijo (SC-002); eventos e
  `items_json` de **otro** proyecto no aparecen (FR-015); `status_changed` no aparece.
- **Componentes** (`renderHtml`): plurales (0, 1, 2, 10,000), `removed` sin "Fecha estimada", escape
  de `<script>` y `&` en tareas y pendientes, `details` sin `open`, estado en texto por tarea,
  ausencia total de `details`/tareas en técnicos.
- **Página** (`page.server.test.ts`): `csr === false`; 404 de 002 sin cambios.
- **Navegador** (`project-view.e2e.ts`, local y CI): pendientes con antigüedad (regex), fecha ajustada,
  avisos de agregadas y quitadas, abrir el desplegable con teclado y ver "Hecha"/"Pendiente", spec
  técnico sin `details`, sin JavaScript, 360 y 1280 px sin desplazamiento horizontal.
- **Lighthouse** (local): ≥ 95 en teléfono y escritorio (SC-004, R12), resultado en el handoff.

## Riesgos sin confirmar

| Riesgo | Cómo se cierra |
|---|---|
| `pnpm dev` y la D1 local en `ubuntu-latest` sin credenciales (R10) | Simulación desde clon limpio (quickstart §5) y primera corrida del PR; si falla por algo de GitHub, se registra como desviación y el orquestador decide |
| `csr = false` rompe algo de 004 (R3) | Prueba de navegador y Lighthouse completas; si algo dependía del cliente, desviación y se vuelve a hidratar |
| `pnpm bundle` cambia `templates/avances.mjs` por el cambio en core (R1) | `bundle.test.ts`; si cambia, se regenera en el mismo commit y se anota |
| Tiempo del job de CI (estimado 3 a 5 min) | Medirlo en el PR y anotarlo en el handoff |
| Tamaño de la página con muchas tareas (R2) | Medir con 80 specs × 100 tareas (SC-005) y anotar tiempo y peso del HTML |

## Coordinación con 007-admin-web

006 y 007 se especifican e implementan en paralelo, en dos worktrees de Orca, sobre el mismo `main`.
007 agrega la página `/admin` sobre los servicios de 005; 006 extiende la vista del cliente. Casi no
se tocan, pero comparten algunos archivos, los puertos locales y la RAM de la máquina.

### Acuerdo de coordinación 006/007

| Id | Acuerdo |
|---|---|
| D1 | **Archivos de 006** (007 no los edita): `lib/server/project-view*.ts`, `lib/components/project/**`, `routes/p/[slug]/**`, `packages/core/src/notices*.ts`, `e2e/demo-data.ts`, `e2e/fixtures/**`, `e2e/project-view.e2e.ts`, `playwright.config.ts` y `.github/workflows/ci.yml`. |
| D2 | **Archivos de 007** (006 no los edita): `routes/admin/**`, `lib/components/admin/**`, `lib/server/admin/**`, `routes/+page.svelte` y `routes/+page.server.ts` (enlace a la administración), y `scripts/seed-local.ts`. |
| D3 | **Compartidos que 006 no toca**: `hooks.server.ts`, `routes/+layout.svelte`, `routes/layout.css`, `routes/+error.svelte`, `app.d.ts`, `vite.config.ts`, `wrangler.jsonc`, `package.json` (raíz y portal) y `pnpm-lock.yaml`. Si 007 los cambia, lo anota en su handoff; ninguno de los dos agrega dependencias sin avisar al orquestador. |
| D4 | **Archivos que los dos pueden tocar, en lugares distintos**: `messages/es.json` (006 inserta sus claves `project_*` después de `project_spec_technical_note`; 007 agrega las suyas junto a las `admin_*` existentes o al final del archivo; nadie reordena ni reformatea claves ajenas); `lib/format.ts` (006 inserta `calendarDaysSince` después de `formatCalendarDate`; 007, si necesita formatos, los agrega al final); `e2e/login.ts` (006 no cambia la función existente; 007 puede agregar una función nueva al final, por ejemplo para entrar como admin). |
| D5 | **Puertos locales**: 006 usa `pnpm dev --port 5174 --strictPort` y preview en 4174 (los de 004; la prueba de navegador y `PUBLIC_ORIGIN` de `.dev.vars` ya los usan). 007 usa 5173 y 4173. Playwright siempre con `reuseExistingServer: false`. |
| D6 | **RAM (14 GB)**: una sola suite pesada a la vez entre los dos worktrees. Antes de `pnpm test` completo, `pnpm test:e2e`, `pnpm test:a11y` o la simulación del CI, `pgrep -af "vitest\|playwright\|lighthouse"`; si hay algo del otro worktree, esperar a que termine. Durante el trabajo, solo las pruebas del archivo o paquete que se toca (`pnpm --filter <paquete> exec vitest run <archivo>`). Dentro de 006, nunca Playwright y `pnpm test` al mismo tiempo. |
| D7 | **Documentos**: cada spec edita solo su fila y sus líneas de bitácora en `docs/ESTADO.md`; decisiones de 006 con ids T70 a T79 y de 007 en su propio rango, insertadas después de T64; en la especificación técnica, 006 toca solo el párrafo v1.1 de §10, la descripción de core en §1 y su frase en la cabecera; 007, las partes de `/admin`. **El segundo en hacer merge resuelve los choques de documentos** conservando ambos contenidos (decisiones en orden de id) y lo anota en su handoff. |
| D8 | **Prueba de navegador en CI**: desde el merge de 006, todo archivo `e2e/*.e2e.ts` corre en el CI. Si 007 agrega pruebas de navegador, usa la configuración y las funciones de entrada de 006 sin cambiarlas, en su propio archivo (por ejemplo `e2e/admin.e2e.ts`), y deben pasar en CI. Si 007 hace merge antes que 006, sus pruebas de navegador siguen solo en local hasta que 006 entre; si 006 hace merge primero, 007 integra `main` y comprueba su archivo en CI antes de su PR. |
| D9 | **Core y bundle**: 007 no tiene previsto tocar `packages/core`. Si lo hace, agrega su bloque de exportación al final de `index.ts`. Quien cambie core corre `pnpm bundle`; si los dos lo cambiaron, el segundo en hacer merge regenera `templates/avances.mjs` después de integrar `main`. |
