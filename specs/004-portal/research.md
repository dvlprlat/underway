# Research · 004-portal

Hallazgos de `/speckit-plan` (2026-12-09), verificados contra lo instalado en el worktree
(`pnpm install` con el lockfile de `main`) o con una prueba ejecutada. Lo que no se pudo verificar
queda como riesgo en `plan.md`.

## R1 · Textos, plurales y formatos (Paraglide 3.5.0 e `Intl`)

- **Verificado (compilado y ejecutado):** Paraglide 3.5.0 con `plugin-message-format@4` acepta en
  `messages/es.json` declaraciones `plural`, `number` y `datetime`. Sintaxis probada:

  ```json
  "stage_pending_specs": [{
    "declarations": ["input count", "local countPlural = count: plural"],
    "selectors": ["countPlural"],
    "match": {
      "countPlural=one": "{count} spec en definición o por iniciar",
      "countPlural=other": "{count} specs en definición o por iniciar"
    }
  }]
  ```

- **Verificado:** con el locale `es`, Paraglide formatea `10000` como `10.000` y una fecha con hora
  como "9 de diciembre de 2026 a las 14:05". Ninguno es lo que pide T52 ni lo que lee un cliente en
  México.
- **Verificado en workerd** (`wrangler dev --local` 4.171.1 con un worker mínimo; es el mismo motor de
  Workers): `Intl` tiene ICU completo.
  `Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'America/Mexico_City' })` →
  "9 de diciembre de 2026"; `{ timeStyle: 'short', hourCycle: 'h23', timeZone: … }` → "14:05";
  una fecha `2026-12-20` con `timeZone: 'UTC'` → "20 de diciembre de 2026" (no se corre de día);
  `Intl.NumberFormat('es-MX')` → `10,000`; `Intl.PluralRules('es').select(1)` → `one`.

**Decisión (T55):** los números y las fechas se formatean en un módulo propio,
`apps/portal/src/lib/format.ts`, con `Intl` y la región `es-MX` (mapa `locale de Paraglide →
región de Intl`, hoy `es → es-MX`), y entran a los mensajes como texto ya formateado. Paraglide pone
las frases y los plurales (`plural` sobre el número sin formatear). La hora usa `hourCycle: 'h23'` y
la zona `America/Mexico_City` (T52). La frase de T52 queda en el mensaje:
`"Actualizado el {date}, {time}"`.

Alternativas: formatear con las declaraciones `number`/`datetime` de Paraglide (da `10.000` y
"a las"; no hay forma de pasar la región sin agregar un locale `es-MX` al proyecto), agregar
`es-MX` como locale de Paraglide (cambia la URL y la detección de idioma; fuera de alcance).

## R2 · Datos de la vista: consultas y última actualización

- `requireProjectMember(event, slug)` (002) ya hace una consulta y devuelve `{ id, slug, name,
  status, closedAt, clientName }`. Se conserva como primera línea del `load` (handoff 002).
- **Verificado en el código:** `parseStoredConfig(configJson)` existe en
  `apps/portal/src/lib/server/ingest/plan.ts` y trata como ausente una config que no cumple
  `avancesConfigSchema`. La vista la importa de ahí (no se duplica ni se mueve, para no chocar con
  nadie).
- **Verificado en el código:** la ingesta escribe `spec_states.updated_at = now` en cada spec del
  envío y `projects.config_received_at = now` cuando viene config (`ingest/plan.ts`). La "última
  actualización" (FR-006) es `max(config_received_at, max(spec_states.updated_at))` del proyecto.
  No se lee `snapshots`: no tiene índice por proyecto y cada fila guarda el envío completo.
- Las lecturas extra van en **un** `db.batch()` de Drizzle D1 (ya usado por la ingesta): config y
  `config_received_at` del proyecto, filas de `spec_states` del proyecto (la PK empieza por
  `project_id`), y el número de proyectos a los que la persona tiene acceso (FR-016). Total: dos
  viajes a D1 por petición, sin importar cuántos specs haya (SC-007).

Alternativa descartada: ampliar `findProjectAccess` con la config (lo comparte el `/` de 002 y lo
puede usar 005; leería la config en cada guardia).

## R3 · Cálculo

`specProgress`, `stageProgress`, `projectProgress` y `percentOf` de `@avances/core`
(`packages/core/src/progress.ts`) ya implementan §3.4 con `Map<specId, { status, total, done }>` y
un spec sin fila como `not_started`. La vista solo arma ese mapa y ordena según la config. **No se
cambia `packages/core`** (sin `pnpm bundle` y sin tocar `templates/avances.mjs`).

## R4 · Barras de progreso y CSP

- **Verificado:** la CSP de §11 (`default-src 'self'`, sin `style-src`) bloquea los atributos
  `style` (lo dice el comentario de `app.html`). Una barra con `style="width: 60%"` no se pintaría
  en producción.
- **Decisión:** la barra es un `<svg>` con dos `<rect>` y el ancho como **atributo**
  (`width="60%"`), con `aria-hidden="true"` y `focusable="false"` (T53: decorativa; el texto informa).
  Colores con clases de Tailwind (`fill-blue-700` sobre `fill-zinc-200`): blue-700 contra blanco
  ≈ 6.7:1 (≥ 3:1 no textual). Sin tareas contables no se pinta.
- Descartado: `<progress>` (su estilo cambia por navegador, se anuncia como barra y duplicaría el
  texto), 101 clases `w-[N%]` (lista fija y pesada).

## R5 · Caché

`setHeaders({ 'cache-control': 'private, no-store' })` en el `load` de `/p/[slug]` (FR-004): ningún
intermediario guarda la página de un proyecto y recargar siempre trae el estado nuevo. Las cabeceras
de §11 las sigue poniendo `handleSecurityHeaders`.

## R6 · Pruebas de componentes

**Verificado:** con la config de Vitest actual (proyecto `server`, que extiende `vite.config.ts` con
el plugin de SvelteKit), `render` de `svelte/server` renderiza un `.svelte` del portal en Node
(prueba descartable con `LogoutButton.svelte`, 0,9 s). Sirve para probar el HTML de los componentes
de la vista (títulos, textos, barras) sin navegador. Riesgo: un componente que importe `$app/paths`
o `$app/state` puede no resolver fuera de SvelteKit; por eso los componentes reciben los enlaces ya
resueltos como props y solo la página los usa.

## R7 · Playwright y Lighthouse en local (T50)

- **Verificado (registro de npm, 2026-12-09):** `@playwright/test` 1.65.2 (2026-12-01) usa Chromium
  revisión 1255 (`browsers.json` de `playwright-core` 1.65.2), que **ya está** en
  `~/.cache/ms-playwright/chromium-1255` y `chromium_headless_shell-1255`: no hay descarga.
  `lighthouse` 13.7.0 (2026-12-02; 13.8.0 salió hoy y se evita), Node ≥ 22.19, usa `chrome-launcher`.
- **Servidor:** `pnpm dev` (Vite con la plataforma de Cloudflare local). No revisa el origen de los
  formularios (handoff 002) y escribe cada correo en `apps/portal/.wrangler/tmp/email/<id>/email-text/`.
  Necesita `apps/portal/.dev.vars` con `PUBLIC_ORIGIN=http://localhost:5174` y `BETTER_AUTH_SECRET`
  (`.dev.vars.example`). `webServer` de Playwright con `pnpm dev --port 5174 --strictPort` y `reuseExistingServer: false`
  (acuerdo C4 con 005).
- **Datos:** un proyecto `setup` de Playwright (corre después de levantar el servidor y antes de las
  pruebas): `pnpm db:migrate:local`, `pnpm db:seed:local` (lee el token impreso), borra las filas
  `rate_limit` con clave `avances:%` (el tope de 3 códigos por hora por correo de T30 rompería la
  cuarta corrida en una hora) y hace `push --all` de un repo de ejemplo (fixture versionado, copiado a
  un directorio temporal con `git init`) con `templates/avances.mjs` contra `http://localhost:5174`.
  El mismo script sirve para la revisión manual (quickstart) y para Lighthouse.
- **Un solo navegador:** `workers: 1`, `fullyParallel: false`, un solo proyecto de navegador
  (Chromium); los dos anchos (360 y 1280 px) se prueban en la misma sesión cambiando el viewport.
- **Lighthouse:** script `e2e/lighthouse.ts` que entra con Playwright, toma la cookie de sesión,
  **cierra** el navegador y después corre `lighthouse` (API de Node, solo categoría accesibilidad,
  móvil y escritorio) con `chromePath = chromium.executablePath()` y la cookie en `extraHeaders`.
  Nunca dos navegadores a la vez, ni junto con `pnpm test`.
- Los comandos (`pnpm test:e2e`, `pnpm test:a11y`) quedan fuera de `pnpm test` y del CI (T50).

## R8 · Navegación a la lista de proyectos

`/` redirige a quien tiene un solo proyecto (002). Un enlace "Tus proyectos" desde `/p/[slug]` para
esa persona la regresaría a la misma página; por eso el enlace solo aparece con dos o más proyectos
accesibles (para un admin, los del portal, T32). El conteo va en el `batch` de R2.
