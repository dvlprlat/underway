# Implementation Plan: Vista del avance para el cliente (v1 básica)

**Branch**: `004-portal` | **Date**: 2026-12-09 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/004-portal/spec.md`

**Implementa**: Sonnet 5.5 · `high` (`docs/plan/specs-v1.md`: UI con muchas reglas de presentación).
Leer `AGENTS.md` primero, luego `docs/handoff/002-acceso.md`, `docs/handoff/003-ingesta.md`, este plan
y su [research.md](./research.md).

## Summary

La página `/p/[slug]` deja de ser el "muy pronto" de 002 y muestra el avance real: encabezado del
proyecto (nombre, cliente, estado, %, conteo, última actualización), etapas en el orden de
`.avances.yml` con fecha estimada, % y conteo, y sus specs con estado, %, conteo, id y la etiqueta
"Técnico" con su nota (T51). Barras de progreso SVG decorativas en los tres niveles (T53), fechas y
números con `Intl` en `es-MX` y hora del centro de México (T52, T55). El `load` conserva
`requireProjectMember` y agrega un solo `db.batch()`; el cálculo es el de `@avances/core`. Prueba de
navegador (Playwright) y Lighthouse de accesibilidad solo en local, un navegador a la vez (T50). Sin
migraciones ni cambios a `packages/core`, al payload ni a `.avances.yml`.

## Technical Context

**Language/Version**: TypeScript 6.0.3 (estricto), Node 24, Svelte 5.60.2 (runes)

**Primary Dependencies** (instaladas): `@sveltejs/kit` 3.5.0, `@sveltejs/adapter-cloudflare` 9.0.1,
`drizzle-orm` 0.45.4, `@inlang/paraglide-js` 3.5.0, `tailwindcss` 4.3.5, `wrangler` 4.171.1,
`@avances/core` (`specProgress`, `stageProgress`, `projectProgress`, `SpecStatus`, `AvancesConfig`).
**Nuevas, solo de desarrollo en `apps/portal`** (versiones exactas, R7): `@playwright/test` 1.65.2
(usa el Chromium 1255 ya descargado en `~/.cache/ms-playwright`) y `lighthouse` 13.7.0.

**Storage**: Cloudflare D1, solo lectura en esta vista (`projects`, `clients`, `project_members`,
`spec_states`). Sin migraciones.

**Testing**: Vitest 5.1.2, proyecto `server` del portal (`maxWorkers` 2). Unidad: armado de la vista
y formatos. Componentes: `render` de `svelte/server` (R6). Integración: `load` de `/p/[slug]` contra
D1 local con `createTestD1()` (acuerdo A1) y el `env` falso de `cloudflare:workers` (A2).
Navegador: Playwright en local (`pnpm test:e2e`), fuera de `pnpm test` y del CI (T50). Accesibilidad:
Lighthouse en local (`pnpm test:a11y`).

**Target Platform**: Cloudflare Workers, `avances.astel.mx`; navegadores móviles desde 360 px.

**Project Type**: app web SvelteKit dentro del monorepo pnpm.

**Performance Goals**: dos viajes a D1 por petición (guardia + `batch`), constantes con el tamaño del
proyecto (SC-007), que es lo que comprueban las pruebas; < 1 s en local con 15 etapas y 80 specs, como
medición manual (T037).

**Constraints**: SSR legible sin JavaScript; CSP sin estilos inline (barras con atributos SVG, R4);
cero textos fijos fuera de Paraglide; 404 idéntico para ajeno e inexistente (002); `Cache-Control:
private, no-store`; 14 GB de RAM: durante la implementación solo las pruebas del paquete tocado, y la
suite completa, Playwright y Lighthouse uno a la vez al final (C5).

**Scale/Scope**: 1 ruta (`/p/[slug]`), ~6 componentes, 2 módulos (`project-view.ts`, `format.ts`),
~25 mensajes, 1 config de Playwright con 2 archivos de prueba, 1 script de Lighthouse, 1 script de
datos de ejemplo con su repo fixture.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo se cumple en 004 | Estado |
|---|---|---|
| I. Transparencia | % de `@avances/core` (total de tareas, hacia abajo); conteo siempre junto al %; nada se maquilla; una fecha estimada vencida se muestra tal cual | Cumple |
| II. Nada se queda fuera | Todos los specs de la config se muestran, técnicos incluidos con etiqueta y nota (T51); un spec sin estado sale "Por iniciar" | Cumple |
| III. Lo que no se muestra no se envía | La vista no lee `items_json` (v1.1); no cambia el CLI | Cumple |
| IV. Aislamiento | `requireProjectMember` sigue siendo la primera línea del `load`; todas las consultas filtran por el `project.id` que devuelve; 404 idéntico | Cumple |
| V. Mínima fricción | SSR sin JS obligatorio, 360 px, teclado, AA, Lighthouse ≥ 95 | Cumple |
| VI. Una sola lógica de dominio | Cálculo y config desde `@avances/core`; `parseStoredConfig` importado de `ingest/plan.ts`; la vista no recalcula nada | Cumple |
| VII. Contratos explícitos | T50 a T55 en `decisiones.md` y §10; sin cambios de esquema, payload ni `.avances.yml` | Cumple |
| VIII. Pruebas sobre el dominio | No toca `packages/core`; pruebas de unidad, componentes, integración con D1 (aislamiento) y navegador | Cumple |
| IX. Sin servicios nuevos | Playwright y Lighthouse son herramientas de desarrollo locales, no servicios; nada nuevo en producción | Cumple |
| X. Handoff al cerrar | `docs/handoff/004-portal.md` con resultados de Playwright y Lighthouse | Cumple |

Re-evaluado después del diseño (Phase 1): sin cambios ni excepciones.

## Project Structure

### Documentation (this feature)

```text
specs/004-portal/
├── plan.md              # este archivo
├── research.md          # R1 a R8
├── data-model.md        # modelo de la vista (sin cambios de esquema)
├── quickstart.md        # cómo validar en local
├── contracts/
│   └── project-view.md  # load de /p/[slug], ProjectView, componentes y textos
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
apps/portal/
├── messages/es.json                         # bloque nuevo de mensajes de la vista (ver Coordinación)
├── src/lib/format.ts                        # números y fechas con Intl es-MX (T52, T55) + pruebas
├── src/lib/server/project-view.ts           # loadProjectView (batch) y buildProjectView (puro) + pruebas
├── src/lib/server/project-view-fixtures.ts  # datos de prueba propios, fuera de testing/ (C6)
├── src/lib/components/project/
│   ├── ProgressBar.svelte                   # SVG decorativo (R4)
│   ├── ProgressSummary.svelte               # "60% · 12 de 20 tareas" o "Sin tareas planeadas todavía" + barra
│   ├── StatusLabel.svelte                   # etiqueta de estado de spec y de proyecto
│   ├── ProjectHeader.svelte
│   ├── StageSection.svelte
│   └── SpecItem.svelte                      # título, id, estado, avance, "Técnico" y nota
├── src/routes/p/[slug]/+page.server.ts      # requireProjectMember + loadProjectView + Cache-Control
├── src/routes/p/[slug]/+page.svelte         # reemplaza la versión mínima de 002
├── src/routes/p/[slug]/page.server.test.ts  # integración con D1
├── e2e/
│   ├── fixtures/demo-repo/                  # .avances.yml (proyecto demo) y specs/ de ejemplo
│   ├── demo-data.ts                         # migrar, seed, limpiar rate_limit, push --all del fixture
│   ├── setup.ts                             # proyecto "setup" de Playwright (llama a demo-data)
│   ├── project-view.e2e.ts                  # login con correo simulado + vista en 360 y 1280 px
│   └── lighthouse.ts                        # login, cierra Playwright, Lighthouse ≥ 95
├── playwright.config.ts
├── package.json                             # devDeps y scripts test:e2e, test:a11y, demo:local
└── tsconfig.json                            # incluir e2e/ y playwright.config.ts
package.json                                 # scripts raíz test:e2e, test:a11y, demo:local
.gitignore                                   # test-results/, playwright-report/, e2e/.reports/
```

**Structure Decision**: todo vive en `apps/portal`. La lógica nueva es de presentación (ordenar,
armar, formatear) y se queda en el portal; el cálculo sigue en `packages/core`, que no se toca.

## Diseño

### Datos (`project-view.ts`, contrato en [contracts/project-view.md](./contracts/project-view.md))

1. `+page.server.ts`: `const project = await requireProjectMember(event, event.params.slug)` (primera
   línea, sin cambios); luego `loadProjectView(getPlatformDb(), project, user)`; luego
   `setHeaders({ 'cache-control': 'private, no-store' })`.
2. `loadProjectView` hace un `db.batch()` con: `projects.config_json` y `config_received_at`;
   `spec_states` (`spec_id`, `status`, `tasks_total`, `tasks_done`, `updated_at`) del proyecto; y el
   número de proyectos accesibles (todos para admin, membresías para los demás).
3. `buildProjectView(input)` es pura: `parseStoredConfig` → `null` da `{ kind: 'empty' }`; si no,
   arma el mapa de estados, calcula con `projectProgress`/`stageProgress`/`specProgress`, ordena por
   la config e ignora filas de specs que ya no están en ella. `lastUpdatedAt` = máximo de
   `config_received_at` y los `updated_at`.
4. La página recibe datos crudos (fechas como `Date` o ms, números) y los formatea con `format.ts`
   en el componente: misma salida en SSR y en la hidratación porque la zona horaria es fija.

### Presentación

- Jerarquía: `h1` nombre del proyecto; `h2` por etapa; `h3` por spec. Listas `<ol>` para etapas y
  specs (el orden importa).
- Encabezado: nombre del portal y "Cerrar sesión" (como hoy), enlace "Tus proyectos" solo con
  `projectCount > 1` (R8), `h1`, "Cliente: …", estado ("Activo" / "Terminado · 20 de diciembre de
  2026" / "Terminado"), resumen de avance con barra, "Actualizado el 9 de diciembre de 2026, 14:05".
- Etapa: nombre, "Fecha estimada: 20 de diciembre de 2026" (si hay), resumen con barra o "Sin tareas
  planeadas todavía", nota plural de specs pendientes (si > 0).
- Spec: título, id en texto secundario (`text-zinc-600`, AA), etiqueta de estado, resumen con barra
  si tiene tareas, y si es técnico la etiqueta "Técnico" con la nota de T51.
- Estado vacío (FR-014): encabezado básico y el mensaje; sin resumen, etapas ni fecha.
- Estilo sobrio con las clases que ya usa el portal (zinc, blue-700), `max-w-3xl`, `break-words`
  para títulos largos; foco visible; nada depende del color solo.

### Textos (Paraglide)

Mensajes nuevos con prefijo `project_` (lista en el contrato): estados de spec (5), estados de
proyecto, resumen de avance (`{percent}% · {done} de {total} tareas`), "Sin tareas planeadas
todavía", nota plural de specs pendientes, fecha estimada, actualizado, técnico y su nota (T51),
estado vacío, enlace a la lista. `project_coming_soon` se elimina (solo lo usaba la versión mínima).

## Pruebas y RAM

- **Durante la implementación**: solo el archivo o el paquete tocado, por ejemplo
  `pnpm --filter @avances/portal exec vitest --run src/lib/format.test.ts` o
  `pnpm --filter @avances/portal test`. Nunca `pnpm test` del monorepo por cada tarea.
- **Al final, en este orden y nunca a la vez**: `pnpm check`, `pnpm test`, `pnpm lint`, luego
  `pnpm test:e2e` y por último `pnpm test:a11y`. Antes de la suite completa, de Playwright o de
  Lighthouse, `pgrep -af "vitest|playwright|lighthouse"`; si Antigravity (005) está corriendo algo,
  esperar a que termine (C5).
- Puertos (C4): `pnpm dev --port 5174 --strictPort`, preview en 4174 y
  `PUBLIC_ORIGIN=http://localhost:5174` en `apps/portal/.dev.vars`.
- Playwright: `workers: 1`, un solo proyecto de navegador, `reuseExistingServer: false` (levanta su
  propio servidor en 5174, así que el puerto debe estar libre); Lighthouse usa un `pnpm dev` ya
  levantado y cierra Playwright antes de abrir su Chrome.

## Riesgos sin confirmar

| Riesgo | Qué se hace |
|---|---|
| Orden `webServer` → proyecto `setup` de Playwright 1.65 | Se usa un proyecto `setup` como dependencia (corre después de levantar el servidor). Si falla, mover los datos a un paso manual `pnpm demo:local` antes de `test:e2e` y anotarlo |
| Lighthouse 13.7 con el Chromium 159 de Playwright (`chromePath`) | Probar primero; si no arranca, usar el Chrome del sistema (`~/.cache/google-chrome` existe) con `CHROME_PATH` y anotarlo en el handoff |
| Lighthouse con la cookie en `extraHeaders` sobre `http://localhost` | La cookie no lleva `Secure` en local (`.dev.vars`); si se pierde en la redirección, usar `disableStorageReset` y fijar la cookie con el protocolo de DevTools |
| `render` de `svelte/server` con componentes que importen `$app/*` | Los componentes reciben enlaces resueltos como props; la página se cubre con la integración y Playwright |
| `pnpm dev` y la D1 local compartida con el desarrollo | `demo-data.ts` es idempotente (seed con `ON CONFLICT`, `push --all`), solo toca el proyecto `demo` y las filas `avances:%` de `rate_limit` |
| Plurales de Paraglide en `es` (`one`/`other`) | Verificado en Node y `Intl.PluralRules` en workerd; probar `0`, `1` y `2` en la prueba de componentes |
| Contraste de la barra y del id secundario | Lighthouse lo mide; colores elegidos con margen (blue-700, zinc-600 sobre blanco) |

## Coordinación con 005

005-admin se especifica e implementa en paralelo en el worktree `005-admin`; lo implementa
Antigravity (decisión W2). 005 toca `/api/admin/*`, `apps/portal/src/lib/server/admin/` y los
comandos `admin` de `packages/cli`; 004 toca `/p/[slug]`, componentes de la vista y `e2e/`.

### Acuerdo de coordinación 004/005

| # | Acuerdo |
|---|---|
| C1 | messages/es.json: 005 inserta su bloque justo después de "page_title". 004 reemplaza project_coming_soon en su lugar, después de project_client. Nadie agrega claves al final del archivo. |
| C2 | Decisiones: 004 usa T50–T59 y 005 usa T60–T69. |
| C3 | Cabecera de especificacion-tecnica.md ("Versión del contrato…"): solo la edita 005. 004 deja esa línea intacta y pone sus notas en el párrafo "Precisiones de 004" de §10. |
| C4 | Puertos locales: 004 usa pnpm dev --port 5174 --strictPort, preview en 4174 y Playwright con reuseExistingServer: false. 005 usa los puertos por defecto (5173 y 4173). Ajusta PUBLIC_ORIGIN y paths.origin de las pruebas al puerto de cada uno. |
| C5 | RAM (14 GB): antes de una suite completa, de Playwright o de Lighthouse, comprueba con `pgrep -af "vitest\|playwright\|lighthouse"` que no haya otra corriendo desde el otro worktree. Si la hay, espera a que termine. Durante la implementación corre solo las pruebas del paquete que tocas. |
| C6 | Ninguno toca apps/portal/scripts/seed-local.ts, lib/server/projects.ts, testing/* ni hooks.server.ts. Si alguno lo necesita, lo anota como desviación en su handoff. |
| C7 | templates/avances.mjs lo regenera solo 005 (CLI 0.2.0). Quien haga merge segundo comprueba que demo:local de 004 sigue funcionando con el bundle nuevo. |

Cómo lo aplica 004:

- C4: `PUBLIC_ORIGIN=http://localhost:5174` en `apps/portal/.dev.vars`. Las pruebas de 004 usan
  `pnpm dev`, que no revisa el origen de los formularios. `paths.origin` de `vite.config.ts` se queda
  con el de producción en el repo (lo fija `paths-origin.test.ts`); si hace falta probar formularios en
  preview (4174), se cambia a `http://localhost:4174` solo en local y no se commitea.
- C6: los datos de prueba de 004 van en `apps/portal/src/lib/server/project-view-fixtures.ts`, no en
  `testing/`. Las pruebas importan los helpers de `testing/` sin modificarlos. `demo-data.ts` ejecuta
  `seed-local.ts` y lee la línea "Token de ingesta de demo: …".

### Otros archivos compartidos

| Archivo | Cómo evitar el choque |
|---|---|
| `docs/ESTADO.md` | Cada spec cambia solo su fila y agrega su línea a la bitácora |
| `apps/portal/package.json`, `package.json` raíz, `pnpm-lock.yaml` | 004 agrega `@playwright/test`, `lighthouse` y scripts `test:e2e`, `test:a11y`, `demo:local`. El segundo en hacer merge corre `pnpm install` para regenerar el lockfile (no se edita a mano) |
| `ingest/plan.ts` (`parseStoredConfig`) | 004 solo lo importa; no lo mueve |
| `packages/core`, `vite.config.ts` | 004 no los toca (Playwright tiene su propia config) |
| `tsconfig.json`, `.gitignore`, `eslint.config.js` | 004 agrega `e2e` y `playwright.config.ts` al `include` y las carpetas de salida a `.gitignore`, en líneas propias |

## Complexity Tracking

Sin violaciones de la constitución.
