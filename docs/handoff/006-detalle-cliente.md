# Handoff · 006-detalle-cliente

- **Estado:** Terminado (pendiente de revisión del orquestador y merge del dueño)
- **Rama:** `006-detalle-cliente` (desde `84ab089`) · **Merge a main:** pendiente
- **Agente y nivel:** Claude Code, Sonnet 5.5 (worker de Orca)
- **Desbloquea:** nada depende de 006. Con 007 cierra la v1.1

## Qué quedó hecho

Las 34 tareas de `specs/006-detalle-cliente/tasks.md` quedaron marcadas, cada una en su commit. Sin
migraciones y sin cambios al payload, a `.avances.yml`, al esquema ni a `/api/ingest`.

`/p/[slug]` agrega:

- **"Lo que necesitamos de ti"** entre el encabezado y las etapas: texto, días y fecha de cada
  pendiente (T73). Sin pendientes no aparece.
- **"Fecha ajustada · antes X"** o **"Sin fecha estimada · antes X"** en cada etapa (T70).
- **"Se agregaron / Se quitaron N tareas · fecha"** en cada spec, también en los técnicos (T71, T72).
- **Desplegable cerrado** con las tareas ("Hecha" o "Pendiente") de los specs con detalle. Nada en
  técnicos ni en `detalle: false`, aunque haya tareas guardadas de antes.
- La página **ya no se hidrata** (`csr = false`, T76): no lleva ningún `<script>`.
- La **prueba de navegador corre en CI** (job `navegador`, T74).

Archivos principales:

- `packages/core/src/notices.ts`: `parseStoredItems`, `stageDateNotice`, `specTaskNotices` (T75).
- `apps/portal/src/lib/server/project-view.ts`: `loadProjectView(db, project, user, now)`, un
  `db.batch()` de 4 consultas.
- `apps/portal/src/lib/components/project/`: `ClientPending` y `SpecTasks` (nuevos), `StageSection`
  y `SpecItem` (avisos).
- `apps/portal/src/lib/format.ts`: `calendarDaysSince`.
- `.github/workflows/ci.yml`, `apps/portal/playwright.config.ts`.
- `apps/portal/e2e/`: `demo-data.ts` (envía "antes" y "ahora"), `fixtures/demo-repo-antes/`,
  `project-view.e2e.ts`.

## Cómo probarlo

Desde un clon limpio, con Node 24 y pnpm 12.26.0:

```sh
pnpm install
pnpm check && pnpm test && pnpm lint

cp apps/portal/.dev.vars.example apps/portal/.dev.vars
# en .dev.vars: BETTER_AUTH_SECRET (openssl rand -base64 32), cualquier ADMIN_TOKEN
# y PUBLIC_ORIGIN=http://localhost:5174
pnpm test:e2e                                  # levanta su propio servidor: 5174 debe estar libre

pnpm --filter @avances/portal dev --port 5174 --strictPort    # terminal 1
pnpm demo:local                                               # terminal 2: datos con todos los avisos
pnpm test:a11y                                                # terminal 2
```

Entra en `http://localhost:5174/login` como `cliente@example.com`; el código sale de
`cat "$(ls -t apps/portal/.wrangler/tmp/email/*/email-text/* | head -1)"`. Qué debe verse:
`specs/006-detalle-cliente/quickstart.md` §3.

## Resultados (2026-12-10, en el worktree)

| Comprobación | Resultado |
|---|---|
| `pnpm check` (T029) | 0 errores, 0 avisos (svelte-check en 2634 archivos; `tsc` en core y cli) |
| `pnpm test` (T029) | core **212** (16 archivos), cli **110** (13), portal **484** (48). Antes de 006: core 162, portal 415 |
| `pnpm lint` (T029) | Prettier y ESLint sin problemas |
| `pnpm bundle` (T029) | Sin cambios sobre lo versionado en T005 |
| `pnpm test:e2e` (T030) | **6/6** en 20.5 s |
| Simulación del CI (T031) | Clon limpio, sin `.wrangler/`, `.dev.vars` generado, `HOME` vacío (sin credenciales de Cloudflare), `CI=true`: **6/6** en 33 s, más 35 s de instalación con el almacén de pnpm local |
| `pnpm test:a11y` (T032) | Accesibilidad **100** en móvil y **100** en escritorio; 33 s |
| `pnpm build` | El build de producción termina bien (no se desplegó nada) |

**SC-005 (T027).** Proyecto local de 15 etapas, 80 specs, 100 tareas por spec (8,000), 5 pendientes
y avisos en todas las etapas y specs, con `pnpm dev`: seis peticiones entre **0.23 y 0.35 s**
(objetivo: menos de 1 s). El HTML pesa **3.4 MB** sin comprimir, 82 KB con gzip (los textos de prueba
se repiten: con texto real comprime menos). Sin ningún `<script>`. Los datos se borraron al terminar.

**Revisión a mano (T028).** Cada fila de quickstart §3, sin JavaScript, a 360 y 1280 px (capturas;
desborde horizontal 0 px con las tres listas abiertas). `cache-control: private, no-store` y
`x-robots-tag: noindex`. `/p/ajeno` (proyecto sin membresía) y `/p/no-existe` dan el mismo 404; sin
sesión, 303 a `/login?redirectTo=%2Fp%2Fdemo`. El HTML no contiene texto de las tareas del spec
técnico. Sin hidratar, "Tus proyectos" y "Cerrar sesión" funcionan y la consola queda sin errores ni
avisos.

**Falta SC-001** (que alguien que no conoce el proyecto diga en 30 segundos qué espera del cliente,
qué etapa cambió de fecha y por qué cambió un porcentaje): lo tiene que probar una persona.

## Correcciones de la revisión del orquestador

Una por commit; no son tareas nuevas de `tasks.md`.

1. `1c470ed`: la prueba sin JavaScript afirma que `/p/demo` no trae ningún `<script>`; si alguien
   quita `csr = false` (T76), falla.
2. `3a91b2c`: `004-pagos` del repo de ejemplo (y de "antes") lleva `detalle: false`. La prueba afirma
   que no tiene desplegable ni el texto de sus tareas en el HTML, y que su aviso sigue visible. En los
   datos de ejemplo quedan **2** desplegables (`002-catalogo` y `003-carrito`); los números del
   proyecto no cambian.
3. `3c6bcfe`: `SpecItem` pinta las tareas solo si el spec no es técnico (segunda barrera del
   principio III; la primera es `visibleTasks`).
4. `cd35d02`: el nombre accesible del desplegable incluye el título del spec ("Ver las 5 tareas de
   Catálogo de productos"), en un `sr-only`; lo visible no cambia. Prop nueva `specTitle` en
   `SpecTasks` y mensaje nuevo `project_spec_tasks_toggle_of` (con él, 006 agrega 11 claves).
5. `622982e`: textos desactualizados (fecha futura en este handoff, comentario de `format.ts`,
   comentario del artefacto en `ci.yml`, R3 de `research.md`).

Resultados después de las cinco, de una en una (D6): `pnpm check` 0 errores y 0 avisos; `pnpm test`
core **212**, cli **110**, portal **486** (2 nuevas); `pnpm lint` sin problemas; `pnpm test:e2e`
**6/6** en 20.5 s. Después, el orquestador volvió a correr `pnpm test:a11y` (con `pgrep` libre):
accesibilidad **100** en móvil y **100** en escritorio, con el nombre nuevo del desplegable. La
simulación del CI no se volvió a correr: los cambios no tocan el job ni la configuración de Playwright
más allá de un comentario.

## Decisiones tomadas durante la implementación

Ninguna cambia un contrato; no hay decisiones nuevas en `decisiones.md`.

- La ventana de 30 días se aplica en la consulta y también en `buildProjectView` (con la misma
  función, `noticesSince`): así la función pura es correcta con cualquier entrada y usa su `now`. La
  prueba de integración revisa además las filas que devuelve la consulta, para que un filtro SQL
  roto no quede tapado por el segundo.
- El "·" entre un pendiente y su antigüedad (el formato de T73) y entre el estado y el texto de una
  tarea es un separador con `aria-hidden`, escrito en el componente. Es el único texto literal.
- "Hecha" y "Pendiente" se ven en pantalla (no solo para lectores), junto a un círculo lleno o vacío.
- Avisos en ámbar (`text-amber-800`) y pendientes en una caja ámbar.
- La prueba de navegador comprueba "se anuncia abierta" en el árbol de accesibilidad de Chromium
  (protocolo de DevTools). En los datos de ejemplo `002-catalogo` tiene todo hecho, así que
  "Pendiente" se comprueba en `003-carrito`.

## Desviaciones del plan o de la especificación técnica

La especificación técnica no cambió durante la implementación. Diferencias menores con `tasks.md`:

1. **`templates/avances.mjs` sí cambió** (+292 bytes; T005). R1 esperaba que no: esbuild conserva los
   esquemas de zod de `notices.ts` aunque el CLI no lo use. El CLI se comporta igual (110 pruebas).
2. **T007 tocó pruebas y `+page.server.ts`** lo mínimo para que su commit quedara en verde; por eso
   el paso de 3 a 4 consultas de la prueba existente entró ahí y no en T009.
3. **T003** quedó a propósito con las pruebas en rojo (se escriben antes que T004).
4. **T010** no necesitó tocar `+page.svelte`.
5. **T026 no cambió código**: no hubo hallazgos.

## Riesgos del plan

| Riesgo | Cómo quedó |
|---|---|
| R3: `csr = false` rompe algo de 004 | **Cerrado.** Prueba de navegador, Lighthouse 100, enlace y cierre de sesión revisados. Además desaparece en esta página el aviso de CSP del anunciador de rutas |
| R10: `pnpm dev` y la D1 local sin credenciales en CI | **Cerrado en local** (clon limpio con `HOME` vacío). **Abierto en GitHub:** la primera corrida real del job `navegador` es la del PR |
| Tiempo del job de CI (estimado 3 a 5 min) | **Abierto:** medirlo en el PR |
| R1: `pnpm bundle` cambia `avances.mjs` | **Cerrado** (Desviación 1) |
| R2: peso de la página con muchas tareas | **Medido** (SC-005) |

## Tareas no completadas o justificadas

Nada sin marcar.

## Deuda técnica y riesgos

- **El peso del HTML crece con las tareas**: unos 400 bytes por tarea. Con un proyecto real (cientos
  de tareas) no se nota; con miles, la página pesa megas antes de comprimir. No hay tope a propósito
  (transparencia).
- Un `desde` futuro (error de captura) muestra "desde hoy (<la fecha futura formateada>)", por
  ejemplo "desde hoy (12 de diciembre de 2026)", como piden FR-001 y FR-002; se lee raro.
- Renombrar una etapa en `.avances.yml` esconde sus avisos de fecha anteriores (caso aceptado en el
  spec).
- El CSP estricto de producción no se probó en un navegador con el build: se revisó que no haya
  `style=` en los componentes (y hay pruebas), que es lo que lo rompería.
- La prueba de navegador compara números exactos del repo de ejemplo (`55% · 16 de 29`, +4 y −2
  tareas, fecha anterior 5 de diciembre): si cambian `e2e/fixtures/demo-repo*/`, hay que cambiarla.

## Coordinación con 007 (D1 a D9)

| Acuerdo | Cómo quedó |
|---|---|
| D1, D2 | Cumplido: ningún archivo de 007 tocado (comprobado sobre el diff) |
| D3 | Cumplido: sin cambios a los compartidos ni dependencias nuevas |
| D4 | `es.json`: 10 claves juntas después de `project_spec_technical_note`. `format.ts`: `calendarDaysSince` después de `formatCalendarDate`. Solo líneas agregadas. `e2e/login.ts` sin cambios |
| D5 | 5174; `reuseExistingServer: false` |
| D6 | `pgrep` antes de cada suite completa, Playwright, el clon y Lighthouse; de una en una. Nunca coincidió con una suite de 007 |
| D7 | Solo la fila y las líneas de 006 en `ESTADO.md`. Sin decisiones nuevas |
| D8 | El job `navegador` corre todo `e2e/*.e2e.ts` |
| D9 | Bloque de exportación después del de `events.ts`; bundle regenerado |

## Lo que el siguiente agente necesita saber

**007, si hace merge segundo:**

- **Documentos (D7):** al integrar `main`, conservar las dos filas y bitácoras de `ESTADO.md`, las
  decisiones en orden de id y las dos partes de la especificación técnica.
- **Pruebas de navegador (D8):** desde el merge de 006, un `e2e/admin.e2e.ts` de 007 corre en CI;
  compruébalo antes del PR. Hay un solo worker y una sola D1 local para todos los archivos: usa un
  cliente y un proyecto propios y no cambies el proyecto `demo` (la prueba de 006 cuenta sus avisos y
  listas). El tope de 3 códigos por hora por correo (T30) solo se limpia en `loadDemoData`. En CI,
  `forbidOnly` hace fallar un `test.only`.
- **Core y bundle (D9):** si 007 cambió `packages/core`, correr `pnpm bundle` **después** de integrar
  `main` y versionar `templates/avances.mjs`.
- `es.json` y `format.ts`: 006 solo agregó en los lugares de D4.

**Para cualquier spec posterior:**

- `/p/[slug]` no tiene JavaScript: nada que dependa del cliente (`onclick`, `use:enhance`, `$effect`)
  funcionará ahí sin quitar `csr = false`, y quitarlo vuelve a mandar las tareas dos veces (T76).
- Las reglas de qué se avisa viven en `packages/core/src/notices.ts`; las de qué tareas se muestran,
  en `visibleTasks` de `project-view.ts` (manda la config vigente, no lo guardado).
- `pnpm demo:local` ahora envía dos veces y borra los eventos de `demo` en la D1 local entre ambas.
- Datos de prueba nuevos: `sampleItems(total, done)` e `insertEvent(...)` en
  `project-view-fixtures.ts`.
