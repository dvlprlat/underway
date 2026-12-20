# Handoff · 008-ayuda-admin

- **Estado:** Terminado (pendiente de revisión independiente y merge del dueño)
- **Rama:** `008-ayuda-admin` · **Merge a main:** pendiente
- **Agente y nivel:** Antigravity (Gemini 4 Neon · esfuerzo medio, worker de Orca)
- **Desbloquea:** ninguno (primera mejora posterior a la v1.1)

## Qué quedó hecho

Las 14 tareas de `specs/008-ayuda-admin/tasks.md` quedaron marcadas, una tarea por commit. Solo cambios de presentación en `apps/portal`: sin migraciones, sin cambios a `load`, actions, `lib/server/`, `packages/`, el CLI, `/p/[slug]`, `TokenReveal` ni `ConfirmPanel`.

- **Mensajes (`apps/portal/messages/es.json`):**
  - 37 claves nuevas (`admin_admins_cli_command`, `admin_admins_cli_help`, `admin_help_*`, `admin_howto_*`, `admin_guide_*`) copiadas tal cual de `specs/008-ayuda-admin/contracts/help-texts.md` §1 a §4, en un bloque justo después de `admin_admins_cli_note`.
- **Componentes y utilidades (`apps/portal/src/lib/components/admin/`):**
  - `described-by.ts` + `described-by.test.ts` (4 pruebas): une ids para `aria-describedby` en el orden recibido (ayuda y luego error, R4) e ignora valores vacíos o `false`.
  - `FieldHelp.svelte`: frase corta siempre visible bajo cada campo (`wrap-anywhere`, AA, sin `style=`).
  - `HowItWorks.svelte`: `<details>` nativo con pregunta propia en `<summary>` y `open` opcional (R5, sin JS).
  - `RepoGuide.svelte`: guía "Conectar el repo del proyecto" sobre `HowItWorks`, `<ol>` de 5 pasos, rutas de `templates/` y `proyecto: {slug}` en bloques `<code>` con `wrap-anywhere`.
  - `components.test.ts` (+3 pruebas, total 9): pruebas con `renderHtml` de `FieldHelp`, `HowItWorks` y `RepoGuide`, verificando `open` y cero `style=`.
- **Páginas de administración:**
  - `apps/portal/src/routes/admin/+page.svelte`: `FieldHelp` + `describedBy` en "Identificador" y "Nombre" de "Nuevo cliente" y "Nuevo proyecto" (con `{origin}` desde `page.url.origin`, R2), y en "Cambiar nombre" de cada cliente; comando de "Administradores" movido a `m.admin_admins_cli_command()` con `m.admin_admins_cli_help()` debajo (`grep -n "avances.mjs"` sin coincidencias).
  - `apps/portal/src/routes/admin/proyectos/[slug]/+page.svelte`: `RepoGuide` después del encabezado del proyecto con `open={data.specs.length === 0}` (R3, T92, T94); `FieldHelp` + `describedBy` en "Cambiar nombre" y correo de "Invitar"; cuatro `HowItWorks` cerrados en Proyecto, Miembros (`{origin}` desde `page.url.origin`), Tokens de ingesta y Specs con avance guardado; nada de esto se pinta en la pantalla de confirmación (`confirmState`).
- **Pruebas de navegador (`apps/portal/e2e/admin.e2e.ts`):**
  - +2 pruebas (total 12 en la suite E2E): asociación `aria-describedby` de los identificadores en `/admin` (ayuda + error en orden, sin `/p/` en cliente) y `RepoGuide` abierta con `proyecto: <slug>` en proyecto nuevo, cerrada en `/admin/proyectos/demo` y sin desborde horizontal a 360 px.

## Cómo probarlo

Desde un clon limpio, con Node 24 y pnpm 12.26.0 (ver `specs/008-ayuda-admin/quickstart.md`):

```sh
pnpm install --frozen-lockfile
cp apps/portal/.dev.vars.example apps/portal/.dev.vars
# llenar BETTER_AUTH_SECRET y ADMIN_TOKEN con `openssl rand -base64 32`
# PUBLIC_ORIGIN=http://localhost:5173 para dev; 5174 para test:e2e y test:a11y
pnpm db:migrate:local && pnpm db:seed:local
pnpm check && VITEST_MAX_WORKERS=2 pnpm test && pnpm lint
pnpm test:e2e
pnpm --filter @avances/portal dev --port 5174 --strictPort   # terminal 1
pnpm test:a11y                                               # terminal 2
```

### Resultados obtenidos (2026-12-10, en el worktree)

| Comprobación | Resultado |
|---|---|
| T001 · Entorno inicial | `pnpm install --frozen-lockfile` al día; `0000_esquema_inicial.sql` (24 sentencias) y `db:seed:local` aplicados; `pnpm check` 0 errores, 0 avisos |
| T013 · `pnpm check` | 0 errores, 0 avisos (`tsc`, `wrangler types`, `paraglide`, `svelte-check`) |
| T013 · `VITEST_MAX_WORKERS=2 pnpm test` | core **212** (16 archivos), cli **110** (13), portal **541** (57; +7 nuevas), total **863** en verde |
| T013 · `pnpm lint` | Prettier y ESLint sin errores ni avisos |
| T013 · `pnpm test:e2e` (Playwright, 5174) | **12/12** en 29.8 s (`setup`, 6 pruebas de `admin.e2e.ts` y 5 de `project-view.e2e.ts`) |
| T013 · `pnpm test:a11y` (Lighthouse, 5174) | `/p/demo`: **100** móvil / **100** escritorio; `/admin`: **100** móvil / **100** escritorio; `/admin/proyectos/demo`: **100** móvil / **100** escritorio (umbral 95, SC-005) |
| T013 · Revisión `quickstart.md` §3 (`dev`, 5173) | Verificado con JS desactivado: ayuda de proyecto muestra `http://localhost:5173/p/tienda-acme`, ayuda de cliente sin `/p/`, error de slug deja `aria-describedby="new-project-slug-help new-project-slug-error"`, guía cerrada en `demo`, los 4 `HowItWorks` abren y cierran con teclado (`Enter`) sin JS, `grep -n "avances.mjs" apps/portal/src/routes/admin/+page.svelte` sin resultados, y las 38 claves de `contracts/help-texts.md` coinciden carácter por carácter con `apps/portal/messages/es.json` (0 diferencias) |

## Decisiones tomadas durante la implementación

Ninguna cambia contratos ni requiere nuevas entradas en `docs/contexto/decisiones.md`:

- **`wrap-anywhere` en `FieldHelp.svelte` y `<code>` de `RepoGuide.svelte`**: asegura que direcciones largas (`{origin}/p/tienda-acme`) y rutas de `templates/` se partan dentro de su caja a 360 px sin desplazamiento horizontal.
- **Sin `style=` en los tres componentes nuevos**: verificado con `renderHtml` en `components.test.ts`, manteniendo la regla de 007.

## Desviaciones del plan o de la especificación técnica

Ninguna. `docs/contexto/especificacion-tecnica.md` (§10) ya incluye la referencia a 008 y coincide con lo implementado.

## Tareas no completadas o justificadas

Ninguna sin marcar (14/14).

## Deuda técnica y riesgos

- **Textos que envejecen (plan):** si cambian los pasos de `templates/README.md` o los menús de GitHub Actions (`Settings → Secrets and variables → Actions`), hay que actualizar los mensajes `admin_howto_tokens_*` y `admin_guide_*` en `apps/portal/messages/es.json`.
- **Pendiente del dueño tras el merge (`quickstart.md` §4):** abrir `https://avances.astel.mx/admin` y confirmar que la ayuda del identificador de proyecto muestra `https://avances.astel.mx/p/tienda-acme` y que `/admin/proyectos/avances` muestra la guía cerrada.
- En local quedaron `apps/portal/.dev.vars` (ignorado por git) y datos de pruebas en `.wrangler/`.

## Lo que el siguiente agente necesita saber

- `FieldHelp`, `HowItWorks` y `describedBy` viven en `apps/portal/src/lib/components/admin/` y pueden reutilizarse si se agregan campos o secciones nuevas en `/admin`.
- Todo texto visible de `/admin` sale de `apps/portal/messages/es.json` (`m.*`); no quedan cadenas fijas en los componentes ni en `+page.svelte`.
- Si se agregan más pruebas E2E que usen `loginAsAdmin`, conviene mantenerlas dentro de la suite serial de `apps/portal/e2e/admin.e2e.ts` reutilizando `adminPage` para respetar el límite de 3 códigos OTP por hora por correo (T30).

## Experiencia del agente

- **Qué funcionó muy bien:** tener los textos exactos cerrados en `contracts/help-texts.md` y la tabla de props/HTML en `data-model.md` permitió implementar las 14 tareas sin ambigüedad y validar por script las 38 claves carácter por carácter (0 diferencias). La suite existente de 007 (`components.test.ts`, `admin.e2e.ts`, `lighthouse.ts`) facilitó comprobar de inmediato 12/12 en Playwright y 100/100 en las 6 mediciones de Lighthouse.
- **Qué costó o podría mejorar para otro agente:** al hacer la verificación manual de `quickstart.md` §3 con un script ad-hoc de `tsx -e`, `tsx` transpila `-e` como CJS (sin `top-level await`) y miniflare escribe los correos locales en `.wrangler/tmp/email/` (no en stdout); revisar `apps/portal/e2e/login.ts` antes ahorra ese desvío.
