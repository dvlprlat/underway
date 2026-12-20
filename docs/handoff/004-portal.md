# Handoff · 004-portal

- **Estado:** Terminado (pendiente de revisión del orquestador y merge del dueño)
- **Rama:** `004-portal` · **Merge a main:** pendiente
- **Agente y nivel:** Claude Code, Sonnet 5.5 (worker de Orca)
- **Desbloquea:** 006-detalle-cliente (v1.1)

## Qué quedó hecho

Las 40 tareas de `specs/004-portal/tasks.md` quedaron marcadas, cada una en su commit. Sin
migraciones, sin cambios a `packages/core`, `packages/cli`, al payload ni a `.avances.yml`.

`/p/[slug]` ya muestra el avance real (v1 básica de §10): encabezado (nombre, cliente, Activo o
Terminado con fecha, % y conteo, última actualización), etapas en el orden de `.avances.yml` (fecha
estimada, % y conteo, specs pendientes) y sus specs (título, id, estado, % y conteo, "Técnico" con
su nota). Barras SVG decorativas, estado vacío para proyectos sin config y `Cache-Control: private,
no-store`.

Todo en `apps/portal/`:

- `src/lib/server/project-view.ts`: `loadProjectView(db, project, user)` (un `db.batch()` de 3
  consultas) y `buildProjectView(input)` (pura). Tipos `ProjectView`, `StageView`, `SpecView`.
- `src/lib/format.ts`: `formatCount`, `formatCalendarDate`, `formatDate`, `formatTime` (`es-MX`,
  `America/Mexico_City`; T52, T55).
- `src/lib/components/project/`: `ProjectHeader`, `StageSection`, `SpecItem`, `ProgressSummary`,
  `ProgressBar`, `StatusLabel` (ninguno importa `$app/*`).
- `src/routes/p/[slug]/`: `load` y página nuevos.
- `messages/es.json`: bloque `project_*` en el lugar de `project_coming_soon`.
- `e2e/` y `playwright.config.ts`: `demo-data.ts` (`pnpm demo:local`), `fixtures/demo-repo/`,
  `login.ts`, `setup.ts`, `project-view.e2e.ts`, `lighthouse.ts`.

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
pnpm test:a11y                                                # terminal 2
pnpm demo:local                                               # datos de ejemplo para verlo a mano
```

Entra en `http://localhost:5174/login` como `cliente@example.com`; el código sale de
`cat "$(ls -t apps/portal/.wrangler/tmp/email/*/email-text/* | head -1)"`.

Chromium: Playwright 1.65.2 usa la revisión 1255. Si falta,
`pnpm --filter @avances/portal exec playwright install chromium`.

Resultados (2026-12-09, en el worktree):

| Comando | Resultado |
|---|---|
| `pnpm check` | 0 errores, 0 avisos (svelte-check en 2581 archivos; `tsc` en core y cli) |
| `pnpm test` | core 150 (14 archivos), cli 74 (9), portal 367 (39); ~65 s |
| `pnpm lint` | Prettier y ESLint sin problemas |
| `pnpm test:e2e` | 5/5 (datos, entrada con código, 1280 px, 360 px, sin JavaScript); 17 s |
| `pnpm test:a11y` | Accesibilidad **100** en móvil y **100** en escritorio; 28 s |

Revisión a mano (T037) con `curl` contra `pnpm dev` y capturas con Chromium:

- Proyecto demo: todos los elementos de §10. `cache-control: private, no-store`,
  `x-robots-tag: noindex`, CSP y las demás cabeceras de §11.
- `status='finished'` con `closed_at` → "Terminado · 20 de diciembre de 2026"; sin `closed_at` →
  "Terminado".
- Proyecto sin config → "Todavía no hay avance publicado".
- Admin sin membresía: ve el proyecto y el enlace "Tus proyectos".
- Proyecto ajeno e inexistente: 404 con HTML idéntico, sin el slug. Sin sesión: 303 a
  `/login?redirectTo=…`.
- 15 etapas y 80 specs: 0.10 a 0.14 s en seis peticiones (SC-007: menos de 1 s).
- 360 px con nombres de más de 100 caracteres (con tramos largos sin espacios), id de spec largo y
  10,000 tareas: se parten en líneas, sin desplazamiento horizontal.
- Build de producción con `wrangler dev --port 4174` (CSP estricta, sin el `unsafe-inline` de dev):
  las barras se pintan con su ancho (ver "Deuda técnica" por el aviso de consola).

Falta SC-006 (que el dueño diga en 30 segundos cuánto lleva el proyecto de ejemplo, qué etapa va
atrasada y cuándo se actualizó).

## Decisiones tomadas durante la implementación

Ninguna cambia un contrato; no hay decisiones nuevas en `decisiones.md`.

- `ProgressSummary` tiene una prop `large` para el avance del proyecto (anotada en
  `contracts/project-view.md`).
- `project_stages_heading` ("Etapas") es el `aria-label` de la lista de etapas y no un título
  visible: así la jerarquía queda `h1` proyecto → `h2` etapa → `h3` spec.
- Los textos largos usan `wrap-anywhere`, que también parte palabras sin espacios.
- `pnpm test:a11y` carga los datos de ejemplo antes de medir (así no choca con el tope de 3 códigos
  por hora, T30). Igual que `demo:local` y `test:e2e`, corre el seed local: **revoca el token de
  ingesta anterior de `demo`**.
- Lighthouse comprueba que terminó en `/p/demo`: sin eso mediría la pantalla de entrada y pasaría.

## Desviaciones del plan o de la especificación técnica

La especificación técnica no cambió. Ninguna desviación toca el acuerdo C1 a C7.

1. **Playwright y Lighthouse corren solo en local**, no en `pnpm test` ni en CI (T50, como pide el
   plan).
2. **Lighthouse sin `chromePath`** (T034, research R7): su API de Node no abre el navegador, se
   conecta a un puerto. `lighthouse.ts` abre el Chromium de Playwright con
   `executablePath: chromium.executablePath()` y `--remote-debugging-port`, y le pasa `port`.
3. **Un navegador nuevo por perfil** en Lighthouse: con uno solo, el segundo perfil perdía la sesión
   y terminaba en `/login` (era un riesgo del plan). La cookie va en `extraHeaders`; no hizo falta
   `disableStorageReset`. Sigue habiendo un solo navegador a la vez.
4. **Archivos que el plan no listaba:** `e2e/login.ts` (lo comparten Playwright y Lighthouse) y
   `components/project/render-html.ts` (ayuda de las pruebas de componentes).
5. **T006 y T016 tocaron `+page.svelte`** lo mínimo para que cada commit compilara antes de T018.
6. **T033 y T035 no cambiaron código**: la vista ya pasaba a 360 px y no había textos fijos
   (revisado sobre el árbol sintáctico de cada `.svelte`).

## Riesgos del plan

| Riesgo | Cómo quedó |
|---|---|
| Orden `webServer` → proyecto `setup` en Playwright 1.65 | **Cerrado.** El `setup` corre con el servidor arriba; no hace falta `demo:local` antes de `test:e2e` |
| Lighthouse 13.7 con el Chromium de Playwright | **Cerrado** con el cambio de la Desviación 2 |
| Cookie en `extraHeaders` sobre `http://localhost` | **Cerrado** con un navegador por perfil (Desviación 3) |
| `render` de `svelte/server` con componentes que importen `$app/*` | **Cerrado.** Ningún componente lo importa; la página pasa `listHref` ya resuelto |
| `pnpm dev` y la D1 local compartida | **Cerrado.** `demo:local` es repetible (segunda corrida: 0 eventos) |
| Plurales de Paraglide en `es` | **Cerrado.** Probado con 0, 1, 2 y 10,000 |
| Contraste de la barra y del id secundario | **Cerrado.** Lighthouse 100 |

## Tareas no completadas o justificadas

Nada sin marcar.

## Deuda técnica y riesgos

- **Aviso de CSP en la consola del navegador, en todas las páginas** (también `/login`; viene de
  antes de 004): el anunciador de rutas de SvelteKit (`#svelte-announcer`) trae un `style=` en su
  plantilla y la CSP lo bloquea. No se ve nada: Svelte vuelve a aplicar el estilo y el elemento queda
  de 1×1 px (comprobado en el build después de navegar). No se tocó la CSP.
- **La prueba de navegador no corre en CI** (T50): un cambio puede romperla sin que nadie lo note.
  006 la reconsidera.
- La prueba de navegador compara números exactos del repo de ejemplo (`55% · 16 de 29`): si cambia
  `e2e/fixtures/demo-repo/`, hay que cambiar la prueba y, para que sigan iguales, `SAMPLE_STATES` en
  `project-view-fixtures.ts`.
- La config se vuelve a validar con zod en cada visita (`parseStoredConfig`). Con 80 specs no se
  nota.

## Coordinación con 005

| Acuerdo | Cómo quedó |
|---|---|
| C1 | El bloque `project_*` reemplazó a `project_coming_soon`, después de `project_client`. Nada al final de `es.json` |
| C2 | 004 no agregó decisiones al implementar |
| C3 | La especificación técnica no se tocó |
| C4 | 5174 y 4174; Playwright con `reuseExistingServer: false` |
| C5 | `pgrep` antes de cada suite completa, Playwright y Lighthouse; se esperó cuando 005 estaba probando |
| C6 | No se tocaron `seed-local.ts`, `projects.ts`, `testing/*` ni `hooks.server.ts` |
| C7 | No se regeneró `templates/avances.mjs`. **Al 2026-12-09, 005 no está en `main`** |

**Para quien haga merge segundo:**

- Si es 005: comprobar que `pnpm demo:local` sigue funcionando con el `templates/avances.mjs` nuevo
  (CLI 0.2.0).
- Archivos que pueden chocar: `docs/ESTADO.md` (cada spec cambia su fila y su línea),
  `messages/es.json` (bloques separados), `package.json` raíz y `apps/portal/package.json` (004
  agregó `@playwright/test`, `lighthouse` y los scripts `test:e2e`, `test:a11y`, `demo:local`),
  `pnpm-lock.yaml` (no editar a mano: `pnpm install`) y `.gitignore` / `tsconfig.json` del portal.

## Integración con 005

El 2026-12-09 se integró `origin/main` (005-admin, PR #9) en `004-portal` con merge, sin rebase
(commit `2795bc9`, `merge(004): integra main con 005-admin`).

Conflictos, resueltos conservando ambos contenidos:

| Archivo | Resolución |
|---|---|
| `docs/ESTADO.md` | Fila de 004: "Terminado, pendiente de PR". Fila de 005: "Integrado" (en `main` desde el PR #9). Bitácoras unidas: primero las líneas de 004 y luego las de 005 |
| `docs/contexto/decisiones.md` | T50 a T55 seguidas de T60 a T64 |

`messages/es.json` y la especificación técnica se fusionaron solos. `pnpm-lock.yaml` no chocó
(`pnpm install --frozen-lockfile` sin cambios).

**C7: cumplido.** Con `templates/avances.mjs` 0.2.0 y el portal en 5174, `pnpm demo:local` terminó
bien dos veces seguidas (6 specs enviados, 0 eventos, `POST /api/ingest` 200). No hizo falta
corregir código.

Verificación después del merge:

| Comando | Resultado |
|---|---|
| `pnpm check` | 0 errores, 0 avisos (svelte-check en 2619 archivos; `tsc` en core y cli) |
| `pnpm test` | core 162 (15 archivos), cli 110 (13), portal 415 (46) |
| `pnpm lint` | Prettier y ESLint sin problemas |
| `pnpm test:e2e` | 5/5 en 18.5 s |

Lighthouse no se volvió a correr.

## Lo que el siguiente agente necesita saber

**006 (pendientes, avisos y desplegable).** Los datos ya se guardan; 004 no los lee. Dónde agregar
cada cosa:

| Qué | Datos | Dónde |
|---|---|---|
| Pendientes del cliente | `config.pendientes_cliente` (ya viene en `parseStoredConfig`) | Campo nuevo en `ProjectView` (`buildProjectView`) y sección en `+page.svelte`, entre el encabezado y las etapas |
| "Fecha ajustada · antes X" | `events` con `type = 'date_changed'` | Campo en `StageView`; `StageSection.svelte`, junto a `project_stage_estimated` |
| "Se agregaron N tareas · fecha" | `events` con `type = 'tasks_added'` | Campo en `SpecView`; `SpecItem.svelte` |
| Desplegable de tareas | `spec_states.items_json` (`NULL` en técnicos y `detalle: false`) | Agregar la columna al `select` de `loadProjectView`; `<details>` en `SpecItem.svelte` (funciona sin JavaScript) |

- Las consultas nuevas van dentro del mismo `db.batch()`, filtradas por `project.id`.
  `project-view.integration.test.ts` afirma que son 3: actualizar ese número.
- `spec-item.test.ts` afirma que un spec no pinta `ul`, `ol`, `li` ni `details`: cambiarlo al
  agregar el desplegable.
- `requireProjectMember` sigue siendo la primera línea del `load`.
- Sin estilos en línea (`style=`): la CSP los bloquea en producción, y en `pnpm dev` no se nota
  porque SvelteKit agrega `unsafe-inline`.
- Números y fechas siempre por `#lib/format.js`; textos en `es.json` con prefijo `project_`.
- Pruebas de componentes: `renderHtml(Componente, props)` devuelve `html` y `text`. Datos:
  `sampleConfig()`, `SAMPLE_STATES`, `setProjectConfig` y `setSpecState`.
- Para ver la vista con datos: `pnpm dev --port 5174 --strictPort` y `pnpm demo:local`.
