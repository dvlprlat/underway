# Handoff · 007-admin-web

- **Estado:** Terminado (pendiente de revisión independiente y merge del dueño)
- **Rama:** `007-admin-web` · **Merge a main:** pendiente
- **Agente y nivel:** Antigravity (Gemini 4 Neon · esfuerzo medio, worker de Orca)
- **Desbloquea:** cierre de la v1.1 (junto con 006-detalle-cliente, ya integrado)

## Qué quedó hecho

Las 58 tareas de `specs/007-admin-web/tasks.md` quedaron marcadas, respetando la regla de una tarea por commit (y pareando pruebas solo donde `tasks.md` lo indica explícitamente). Sin migraciones, sin dependencias nuevas y sin cambios a `packages/core`, `packages/cli`, `/api/admin/*`, `guards.ts` ni `hooks.server.ts`.

- **Adaptador y servicios (`apps/portal/src/lib/server/admin/`):**
  - `page.ts` + `page.test.ts` (8 pruebas): `adminDeps`, `adminAction` (llama primero a `requireAdmin` con URL sin query, re-lanza `redirect`/`error`, convierte `AdminError` a `fail` por campo conservando `values`, registra errores inesperados con `describeError` sin datos del formulario), `readFields`, `parseOrFail` e `isConfirmed`.
  - `admins.ts` + `people.integration.test.ts`: nueva lectura `listAdmins(deps)` (solo admins ordenados por correo con `verified`).
  - `specs.ts` + `specs.integration.test.ts` (2 pruebas): nueva lectura `listSpecStates(deps, projectSlug)` ordenada por `specId`.
  - `test-fixtures.ts`: ayudas `adminPageEvent`, `adminUser` y `viewerUser`.
- **Rutas (`/admin`):**
  - `src/routes/admin/+layout.server.ts` + `layout.server.test.ts` (4 pruebas): `csr = false`, `requireAdmin(event)`, `Cache-Control: private, no-store` y `{ adminEmail }`. Sin `+layout.svelte` ni `+error.svelte` (R3) para que el 404 de un viewer no se distinga de `/p/no-existe`.
  - `src/routes/admin/+page.server.ts`, `+page.svelte` y `page.server.test.ts` (9 pruebas): `load` con `requireAdmin` como primera línea; lista de clientes y proyectos, formularios "Nuevo cliente", "Nuevo proyecto", "Cambiar nombre" por cliente (`<details>`) y sección "Administradores" de solo lectura con la nota del comando del CLI (T82).
  - `src/routes/admin/proyectos/[slug]/+page.server.ts`, `+page.svelte` y `page.server.test.ts` (12 pruebas): `load` con `requireAdmin` como primera línea; encabezado con "Ver como cliente", `TokenReveal` de un solo uso, "Cambiar nombre" y "Marcar como terminado" / "Reabrir" (T41), miembros ("Invitar" y "Quitar"), tokens ("Generar token" y "Revocar", verificando pertenencia al proyecto en ambos pasos), specs con avance guardado ("Reiniciar") y `ConfirmPanel` en dos pasos (T81).
  - `src/routes/admin/flow.integration.test.ts` (1 prueba): flujo SC-002 completo desde form actions → `handleIngest` → `createLoginHarness` → `requireProjectMember` + `loadProjectView`.
  - `src/routes/admin/boundary.test.ts` (3 pruebas): recorre dinámicamente `Object.keys(actions)` de las dos páginas: viewer → 404 sin escribir nada, sin sesión → 303 sin query sin escribir nada, y ninguna action cambia `user.is_admin` (FR-018, T82).
- **Componentes y cabecera global (`T84`):**
  - `src/lib/components/AdminLink.svelte` (usado en `/`, `/p/[slug]` y `AdminHeader`).
  - `src/lib/components/admin/`: `AdminHeader`, `ActionMessage`, `FieldError`, `ProjectStatusText`, `TokenReveal`, `ConfirmPanel` + `components.test.ts` (6 pruebas con `renderHtml`, verificando cero `style=`).
  - `src/routes/+page.server.ts`, `+page.svelte`, `page.server.test.ts` y `src/routes/p/[slug]/+page.server.ts`, `+page.svelte`, `page.server.test.ts`: agregan `isAdmin: true` solo a administradores (para un viewer el campo no existe).
- **Textos y E2E/A11y:**
  - `apps/portal/messages/es.json`: bloque `admin_*` completo insertado justo después de `admin_error_internal_error`, con plurales de Paraglide para miembros y `otherActive`.
  - `apps/portal/e2e/login.ts` (`loginAsAdmin`), `apps/portal/e2e/admin.e2e.ts` (4 pruebas) y `apps/portal/e2e/lighthouse.ts` (medición de `/admin` y `/admin/proyectos/demo`).

## Cómo probarlo

Desde un clon limpio, con Node 24 y pnpm 12.26.0 (ver `specs/007-admin-web/quickstart.md`):

```sh
pnpm install --frozen-lockfile
cp apps/portal/.dev.vars.example apps/portal/.dev.vars
# llenar BETTER_AUTH_SECRET y ADMIN_TOKEN con `openssl rand -base64 32`
# PUBLIC_ORIGIN=http://localhost:5173 para dev; 5174 para test:e2e y test:a11y
pnpm db:migrate:local && pnpm db:seed:local
pnpm check && VITEST_MAX_WORKERS=2 pnpm test && pnpm lint
```

Pruebas de navegador y accesibilidad (con `PUBLIC_ORIGIN=http://localhost:5174` en `.dev.vars`, volviendo a 5173 al terminar):

```sh
pnpm test:e2e
pnpm --filter @avances/portal dev --port 5174 --strictPort   # terminal 1
pnpm test:a11y                                               # terminal 2
```

### Resultados obtenidos (2026-12-10, en el worktree)

| Comprobación | Resultado |
|---|---|
| T001 · Entorno inicial | `pnpm install --frozen-lockfile` al día; migración `0000_esquema_inicial.sql` (24 sentencias) y `db:seed:local` aplicados; `pnpm check` 0 errores, 0 avisos |
| T017 · Verificación manual US1 (`pnpm dev`, 5173) | Sin sesión `/admin` → `303 /login?redirectTo=%2Fadmin` + `x-robots-tag: noindex`. Viewer: `/admin`, `/admin/proyectos/demo` y `/p/no-existe` devuelven HTTP 404 con el mismo texto visible y sin enlace `Administración` en `/p/demo`. Admin: ve el enlace `Administración` en `/p/demo` y `/admin` responde `200` con `cache-control: private, no-store` y "Cliente de ejemplo" |
| T052 · `pnpm test:e2e` (Playwright, 5174) | **10/10** en 30.0 s (`setup`, 4 pruebas de `admin.e2e.ts` y 5 pruebas de `project-view.e2e.ts`), incluyendo `csr = false` (0 `<script>`), `cache-control: private, no-store` al generar token, token mostrado una sola vez, confirmación/cancelación al revocar, enlace "Administración", 360 px sin desborde, sin JavaScript y 404 idéntico al de `/p/no-existe` |
| T053 · `pnpm test:a11y` (Lighthouse, 5174) | `/p/demo`: **100** móvil / **100** escritorio; `/admin`: **100** móvil / **100** escritorio; `/admin/proyectos/demo`: **100** móvil / **100** escritorio (umbral 95, SC-007) |
| T054 · `pnpm check`, `pnpm test`, `pnpm lint` | `pnpm check`: 0 errores, 0 avisos; `pnpm test`: core **212** (16 archivos), cli **110** (13), portal **534** (56; +48 nuevas), total **856** en verde; `pnpm lint`: Prettier y ESLint sin errores ni avisos |
| T055 · Verificación manual `dev` (5173) y `preview` (4173) | Flujo completo sin JS por `curl` con nombre de cliente de 120 caracteres sin espacios, creación de proyecto, invitación, generación de token, `push --all` aceptado (`Enviado: 1 spec (001-setup), 1 evento`), spec visible en `/admin/proyectos/t055-tienda`, cambio de estado terminado/activo. `pnpm build` exitoso y `POST /admin?/crearCliente` con `Origin: https://otro-sitio.example` en `preview` (4173) → **HTTP 403** |
| T056 · Contrato (`especificacion-tecnica.md`) | §5.2 y §10 verificados; coinciden con lo implementado, sin cambios necesarios |

## Decisiones tomadas durante la implementación

Ninguna cambia contratos ni requiere nuevas entradas en `docs/contexto/decisiones.md`:

- **`SpecStateEntry.branch` tipado como `string | null`**: la columna `spec_states.branch` es nullable en D1 (`schema.ts`); la interfaz solo muestra "rama {branch}" cuando el valor existe.
- **`targetSlug` opcional en `AdminActionSuccess` / `AdminActionFailure`**: permite que el formulario `<details>` "Cambiar nombre" de cada cliente en `/admin` muestre su mensaje y error solo en el cliente afectado y abra automáticamente ese `<details>` si hubo error de validación.
- **`alert?: boolean` en `AdminActionSuccess`**: permite que `ActionMessage` use `role="alert"` cuando `invitar` crea la membresía pero el correo de aviso falló (`notified: false`).
- **Jerarquía de encabezados en `ConfirmPanel`**: cuando `form.confirm` está presente, `/admin/proyectos/[slug]` conserva `AdminHeader` y el `h1` del proyecto encima de `ConfirmPanel` (`h2`), ocultando el resto de la página para mantener una sola jerarquía `h1 → h2` accesible.

## Desviaciones del plan o de la especificación técnica

Ninguna. `docs/contexto/especificacion-tecnica.md` (§5.2 y §10) coincide con lo implementado.

## Tareas no completadas o justificadas

Ninguna sin marcar (58/58).

## Deuda técnica y riesgos

- **Riesgos aceptados del plan (research R5):**
  - Si una `load` falla después de que `generarToken` creó el token, la respuesta es un error y el token queda vivo en la base sin haberse mostrado. Aparece en la lista por su prefijo y se puede revocar desde la misma página.
  - Algunos navegadores pueden volver a mostrar la página con el token recién generado al usar el botón "Atrás" (bfcache), pese a `Cache-Control: private, no-store`.
- **Reenvío al recargar tras generar token (T83):** aceptado; la pantalla advierte que recargar puede generar otro token y muestra cuántos otros tokens vigentes tiene el proyecto.
- **Pendiente del dueño tras el merge (quickstart §7):** verificar en producción (`https://avances.astel.mx/admin`) la lista de clientes (`astel` / `avances`), la lista de administradores, el enlace "Administración" en `/p/avances` y el 404 como viewer.
- En local quedaron creados `apps/portal/.dev.vars` (ignorado por git) y datos locales en `.wrangler/` de las verificaciones manuales.

## Lo que el siguiente agente necesita saber

- Toda action nueva en `/admin` o `/admin/proyectos/[slug]` debe envolverse en `adminAction` (`#lib/server/admin/page.js`): `boundary.test.ts` recorre dinámicamente `Object.keys(actions)` y fallará si alguna omite `requireAdmin` o modifica `user.is_admin`.
- Cada `load` de página bajo `/admin` debe llamar a `requireAdmin(event)` como primera línea porque SvelteKit ejecuta los `load` de layout y página en paralelo (R2).
- No agregar `+layout.svelte` ni `+error.svelte` en `src/routes/admin/` (R3).
- En `e2e/admin.e2e.ts` se usan slugs únicos por corrida y nunca se modifica el proyecto `demo`, para que conviva con `e2e/project-view.e2e.ts` en el job `navegador` del CI.

## Experiencia del agente

- **Qué funcionó muy bien:** el nivel de detalle de `contracts/admin-pages.md`, `contracts/page-helpers.md`, `data-model.md` y `research.md` (R1–R16) eliminó dudas de diseño, especialmente R2 (actions antes que `load` y `load` en paralelo), R3 (sin `+layout.svelte` en `/admin`) y R4 (`csr = false`). Correr `pnpm lint` al cierre de cada fase detectó errores de tipos en pruebas a tiempo, y correr `pnpm test:e2e` + `pnpm test:a11y` con el arnés existente de 004/006 permitió validar 10/10 en navegador y 100/100 en las 6 mediciones de Lighthouse a la primera.
- **Qué costó o podría mejorar para otro agente:**
  1. **`isActionFailure` con TypeScript estricto en SvelteKit 3.5 (`svelte-check`)**: `isActionFailure(res)` tipa su predicado como `ActionFailure<undefined>`, por lo que al pasarle un `ActionFailure<AdminActionFailure>` directamente, `svelte-check` reduce la intersección a `never`. Asignar `const res: unknown = await actions...` (como hace `routes/login/page.server.test.ts`) evita el problema; correr `pnpm check` antes de la Fase 9 lo habría detectado antes.
  2. **`TokenReveal` y `role="status"` en Playwright**: poner `role="status"` sobre `<section aria-labelledby=...>` reemplaza el rol implícito `region` por `status` en el árbol de accesibilidad, lo cual es correcto para lectores de pantalla pero requiere usar `getByRole('status', ...)` en lugar de `getByRole('region', ...)` en Playwright.
  3. **`pnpm --filter @avances/portal preview` ya fija `--port 4173`**: pasar `--port 4173 --strictPort` falla porque `wrangler dev` no acepta `--strictPort`; usar `pnpm --filter @avances/portal preview` tal cual funciona directo.
