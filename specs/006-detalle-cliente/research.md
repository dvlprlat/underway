# Research · 006-detalle-cliente

Fase 0 del plan. Todo se verificó contra lo instalado en el worktree el 2026-12-10 (`pnpm install
--frozen-lockfile`, sin cambios al lockfile), no de memoria:

| Paquete | Versión instalada |
|---|---|
| `@sveltejs/kit` | 3.5.0 |
| `svelte` | 5.60.2 |
| `@sveltejs/adapter-cloudflare` | 9.0.1 |
| `@inlang/paraglide-js` | 3.5.0 |
| `drizzle-orm` | 0.45.4 |
| `wrangler` | 4.171.1 |
| `tailwindcss` | 4.3.5 |
| `vitest` | 5.1.2 |
| `@playwright/test` / `playwright` | 1.65.2 |
| `lighthouse` | 13.7.0 |
| `pnpm` | 12.26.0 (`packageManager`) |

No se agrega ninguna dependencia.

## R1 · Dónde viven las reglas de los avisos

**Decision**: Dos piezas en `packages/core/src/notices.ts` (exportadas en `index.ts`): la lectura
defensiva de lo guardado (`events.detail_json` y `spec_states.items_json`) con zod, y las reglas puras
de T70 a T72 sobre una lista de eventos ya leídos. El portal solo arma la vista y formatea (zona
horaria, textos). Registrado como decisión T75.

**Rationale**: Principio VI: las validaciones y las reglas de dominio viven en core. Las formas de
`detail_json` las define `events.ts` de core (`EventDraft`), y el esquema de las tareas
(`taskItemSchema`) está en `payload.ts`: leerlas en el portal con esquemas propios duplicaría el
contrato. El portal tampoco depende de `zod` directamente (`apps/portal/package.json`): usar los
esquemas de core evita agregarle la dependencia. Las reglas (qué fecha es "antes", sumar por tipo,
fecha del más reciente) son puras y se prueban sin D1.

**Alternatives considered**: todo en `project-view.ts` del portal (como `buildProjectView` de 004):
obliga a agregar `zod` al portal o a validar a mano; las reglas quedarían sin pruebas en core
(principio VIII). La zona horaria y los textos no van a core: son presentación (T52, T55).

**Consecuencia**: cambio en `packages/core` → `pnpm bundle`. El CLI no importa `notices.ts`, y esbuild
descarta exportaciones no usadas, así que lo esperado es que `templates/avances.mjs` no cambie; la
prueba `bundle.test.ts` lo confirma ("Corre pnpm bundle" si difiere). Si cambia, se regenera y se
versiona en el mismo commit.

## R2 · Una sola consulta más, dentro del mismo `db.batch()`

**Decision**: `loadProjectView` pasa de 3 a 4 consultas en el mismo `db.batch()`:

1. config del proyecto (sin cambios);
2. `spec_states` del proyecto, ahora también con `items_json`;
3. número de proyectos accesibles (sin cambios);
4. `events` del proyecto con `type IN ('tasks_added', 'tasks_removed', 'date_changed')` y
   `created_at >= now − 30 días`, ordenados por `created_at` ascendente (y por `id` para desempatar).

Las cuatro filtran por `project.id`, que viene de `requireProjectMember` (FR-015, principio IV).

**Rationale**: FR-020 y SC-005: un viaje a la base por visita. El índice
`events_project_id_created_at_idx (project_id, created_at)` de 001 cubre el filtro. La ventana se
calcula en el servidor con el `now` de la petición (FR-016); no hace falta borrar nada. Los eventos de
un spec o etapa que ya no está en la config se leen pero no se muestran (mismo criterio que 004 con
`spec_states`).

**Alternatives considered**: leer todos los eventos del proyecto y filtrar en memoria (crece sin
límite con el historial); una consulta por spec (rompe SC-005 y el `batch` único).

**Medida**: `items_json` de 80 specs × 100 tareas de hasta 500 caracteres es ≤ 4 MB en el peor caso
teórico; con textos reales (~60 caracteres) ~0,5 MB. Ver R3 para no duplicarlo en la página.

## R3 · La página `/p/[slug]` sin JavaScript del lado del cliente (`csr = false`)

**Decision**: `apps/portal/src/routes/p/[slug]/+page.server.ts` exporta `export const csr = false`.
La página se sigue renderizando en el servidor igual; el navegador no descarga el JavaScript de
SvelteKit ni recibe los datos serializados para hidratar. Registrado como decisión T76.

**Rationale**: con hidratación, SvelteKit incrusta en el HTML una copia serializada de `data` (todas
las tareas de todos los specs) además del HTML ya pintado: la lista de tareas viajaría dos veces. La
página no necesita JavaScript: `<details>` abre y cierra solo (FR-011), el botón "Cerrar sesión" es un
formulario POST y el enlace "Tus proyectos" es un enlace normal. Verificado en SvelteKit 3.5.0:
`csr` sigue siendo una opción de página válida (`valid_page_options_array` en
`src/exports/vite/static_analysis/index.js` y `nodes.csr()` en `src/runtime/server/page/index.js`).
Efecto lateral bueno: en esa página desaparece el aviso de CSP del anunciador de rutas
(`#svelte-announcer`, deuda de 004), porque sin cliente no se monta.

**Alternatives considered**: mantener la hidratación y aceptar el doble peso (con 80 specs, ~1 MB
extra); cargar las tareas aparte bajo demanda (exige JavaScript o una ruta nueva por spec y una
segunda consulta); poner tope a las tareas mostradas (contradice la transparencia, Assumptions del
spec).

**Riesgo a confirmar en la implementación**: la prueba de navegador existente (`project-view.e2e.ts`)
y Lighthouse siguen pasando; la página no trae JavaScript cuando se carga directo. Si algo
dependiera del cliente en esa página, se registra como desviación y se vuelve a hidratar.

## R4 · Reglas exactas de los avisos (T70 a T72, FR-004 a FR-009)

**Decision** (funciones puras en `notices.ts`, sobre eventos de la ventana en orden ascendente):

- **Fecha de etapa** (`stageDateNotice(events, currentDate)`): eventos `date_changed` cuyo
  `stage_name` es el nombre de la etapa. Sin eventos → nada. `before` = `from` del más antiguo. Si
  `currentDate === before` → nada. Si `currentDate` es `null` → aviso `removed` con `before`; si no,
  `adjusted` con `before`. Detalles con forma inválida se descartan antes (R5).
- **Tareas de un spec** (`specTaskNotices(events)`): por tipo, `added = Σ (to − from)` de
  `tasks_added` y `removed = Σ (from − to)` de `tasks_removed`, cada uno con la fecha (`Date`) del
  evento más reciente de su tipo. Un tipo sin eventos → `null`. Nunca se restan entre sí (T72).
- `status_changed` no se lee (FR-017).

**Rationale**: con `diffStageDates` de core, `from` siempre es una fecha (poner la primera fecha no
genera evento, T42) y una fecha que se quitó y se volvió a poner no deja evento al volver; la regla
"`from` del más antiguo contra la fecha vigente" da el resultado correcto en los dos casos (ver
data-model.md, tabla de casos).

## R5 · Lectura defensiva de lo guardado

**Decision**: `parseEventDetail(type, json)` y `parseStoredItems(json)` devuelven `null` si el JSON no
parsea o no cumple su esquema (`{ from: int ≥ 0, to: int ≥ 0 }` para tareas; `{ from: fecha ISO, to:
fecha ISO | null }` para fechas; arreglo de `taskItemSchema` para tareas). Un evento ilegible se
ignora; unas tareas ilegibles = sin desplegable. Nunca lanza: la vista no debe caer por una fila rara
(igual que `parseStoredConfig` de 003).

**Rationale**: Las filas las escribió nuestro código, pero `items_json` de un envío viejo o una
edición a mano en D1 no deben tumbar la página del cliente. Es el mismo criterio de 004.

## R6 · Qué tareas se muestran (FR-010, FR-012, principio III)

**Decision**: el spec lleva `tasks` (arreglo de `{ text, done }`) solo si su entrada de la config
**vigente** tiene `detalle: true` (el esquema ya fuerza `detalle: false` cuando `tecnico: true`), su
estado es `in_progress` o `done`, y `items_json` parsea a un arreglo no vacío. En cualquier otro caso
`tasks` es `null` y la página no pinta nada de la lista. La fase no se copia a la vista (FR-014).

**Rationale**: `items_json` solo se sobrescribe para los specs de cada envío (`sanitizePayload` de 003
quita `items` según la config de ese envío). Si la config cambia a `detalle: false` y el spec no viaja
en ese push, quedan tareas viejas guardadas: la vista debe decidir con la config vigente, no con lo que
quedó en la fila. Al no ponerlas en `data`, tampoco llegan al HTML (SC-003).

## R7 · Antigüedad de un pendiente (T73, FR-002)

**Decision**: `calendarDaysSince(isoDate, now)` en `apps/portal/src/lib/format.ts`: obtiene la fecha
de hoy en `America/Mexico_City` con `Intl.DateTimeFormat('en-CA', { timeZone, year, month, day })`
(formato `AAAA-MM-DD`), y resta en UTC dos medianoches: `(Date.UTC(hoy) − Date.UTC(desde)) / 86 400 000`,
con mínimo 0. La fecha `desde` se muestra con `formatCalendarDate` (sin conversión de zona, T52).

**Rationale**: días de calendario, no bloques de 24 h: un pendiente de ayer a las 23:00 dice "1 día"
hoy a las 08:00. La zona fija evita que el servidor (UTC en Workers) cambie el día a las 18:00 de
México. `en-CA` da `AAAA-MM-DD` sin armar la fecha por partes; es solo para cálculo, no se muestra.

## R8 · Textos y plurales (Paraglide 3.5)

**Decision**: claves nuevas con prefijo `project_` (detalle en contracts/project-view.md). Los
plurales usan la misma forma de 004 (`declarations` + `local countPlural = count: plural`, variantes
`one` y `other`), ya probada con 0, 1, 2 y 10,000. El caso de 0 días es una clave aparte
(`project_pending_since_today`), porque en `es` el 0 cae en `other` ("desde hace 0 días"). Los números
y fechas entran ya formateados desde `format.ts` (T55).

## R9 · Desplegable accesible sin JavaScript

**Decision**: `<details>` cerrado (sin atributo `open`) con `<summary>` que dice cuántas tareas hay;
dentro, una `<ul>` con un `<li>` por tarea: una marca visual (`aria-hidden="true"`) y el estado en
texto (`Hecha` o `Pendiente`, con `sr-only` de Tailwind o visible), seguido del texto de la tarea.
Sin `{@html}` (FR-013): Svelte escapa `{text}`. Sin `style=` (CSP). Las tareas hechas no se tachan
(se leen peor); se distinguen por la marca y el texto de estado, con contraste AA.

**Rationale**: `<details>`/`<summary>` es nativo: teclado (Enter y Espacio), estado expandido
anunciado por los lectores de pantalla y funciona sin JavaScript. Lighthouse 13.7 lo audita con
axe-core.

## R10 · Prueba de navegador en CI (T74, FR-022)

**Decision**: un job nuevo `navegador` en `.github/workflows/ci.yml`, en paralelo al job `verificar`
existente y con las mismas acciones que él (`actions/checkout@v4`, `pnpm/action-setup@v6`,
`actions/setup-node@v4`, caché de inlang). Pasos:

1. `pnpm install --frozen-lockfile` y la caché de `apps/portal/project.inlang/cache`.
2. Caché de `~/.cache/ms-playwright` con clave por versión de Playwright (1.65.2) y
   `pnpm --filter @avances/portal exec playwright install --with-deps chromium`.
3. Escribir `apps/portal/.dev.vars` con valores de prueba generados en el momento
   (`BETTER_AUTH_SECRET` y `ADMIN_TOKEN` con `openssl rand -base64 32`,
   `PUBLIC_ORIGIN=http://localhost:5174`). Ningún secreto del repo ni de Cloudflare.
4. `pnpm test:e2e` con `CI=true`.
5. Si falla, subir `apps/portal/test-results/` como artefacto (`actions/upload-artifact@v4`, 7 días).

`playwright.config.ts`: `forbidOnly: !!process.env.CI` y `trace: 'retain-on-failure'`; sigue con un
worker, un navegador y `reuseExistingServer: false`. Lighthouse no entra al CI.

**Rationale**: el flujo local ya es autónomo (el `webServer` levanta `pnpm dev`, el proyecto `setup`
migra la D1 local, siembra y envía con el CLI, y el código llega por el correo simulado en
`.wrangler/tmp/email/`). En GitHub no hay `.dev.vars`, ni Chromium, ni la caché de navegadores: esos
son los únicos huecos. El job no depende de `verificar` para no alargar el tiempo total.

**Riesgos a confirmar**: que `pnpm dev` (vite + workerd de wrangler 4.171.1) arranque en
`ubuntu-latest` sin credenciales de Cloudflare (no debería: todo es local) y el tiempo total del job
(estimado 3 a 5 minutos). La primera corrida real es la del PR; antes, el implementador simula el job
desde un clon limpio con un `.dev.vars` generado como en el paso 3 (quickstart §5).

## R11 · Datos de ejemplo con avisos recientes (prueba de navegador y `demo:local`)

**Decision**: `loadDemoData` envía dos versiones del repo de ejemplo, en orden:

1. **antes**: `fixtures/demo-repo/` con los archivos de `fixtures/demo-repo-antes/` encima (un
   `.avances.yml` con otra `fecha_estimada` en "Base del sitio" y `tasks.md` con menos tareas en
   `003-carrito` y más en `004-pagos`);
2. borra los `events` del proyecto `demo` en la D1 local (`wrangler d1 execute --local`);
3. **ahora**: `fixtures/demo-repo/` tal cual (el estado final, el mismo que hoy usa 004, más
   `pendientes_cliente` en su `.avances.yml`).

Así cada corrida deja exactamente los mismos avisos (fecha ajustada, tareas agregadas y quitadas) con
fecha de hoy, y los números finales del proyecto no cambian (`55% · 16 de 29`), así que la prueba de
004 y `SAMPLE_STATES` siguen valiendo. Los pendientes usan fechas `desde` fijas: la prueba de
navegador compara la antigüedad con una expresión regular, no con un número fijo.

**Rationale**: los avisos dependen de dos envíos y de la hora real de recepción; borrar los eventos
entre el primero y el segundo hace la carga repetible (004 exigía que `demo:local` fuera repetible).
Solo toca la base local. "Pasados 30 días" se prueba en Vitest con `now` inyectado (más rápido y
exacto que mover el reloj del navegador).

**Alternatives considered**: insertar eventos a mano con SQL (no prueba el camino real de la ingesta);
cambiar el estado final del repo de ejemplo (obliga a reescribir la prueba de 004 y `SAMPLE_STATES`).

## R12 · Accesibilidad medida (SC-004)

**Decision**: Lighthouse (`pnpm test:a11y`, local, T74) mide `/p/demo` como hoy, con los datos nuevos
(pendientes, avisos y desplegables cerrados). La lista abierta se comprueba en la prueba de navegador:
abrir con teclado (`Enter` sobre el `summary`), el `summary` expuesto como control con estado
expandido, la lista con sus elementos y el estado de cada tarea en texto. Se ajusta SC-004 del spec a
esto.

**Rationale**: Lighthouse no hace clic: mide la página como llega. Agregar un parámetro de URL solo
para abrir las listas en pruebas metería una función que el cliente no usa.
