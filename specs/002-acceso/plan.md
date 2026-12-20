# Implementation Plan: Entrada con código por correo y aislamiento entre proyectos

**Branch**: `002-acceso` | **Date**: 2026-12-08 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/002-acceso/spec.md`

**Implementa**: Opus 5.5 · `high` (`docs/plan/specs-v1.md`: frontera de seguridad). Leer `AGENTS.md`
primero, luego `docs/handoff/001-base.md` y este plan con su [research.md](./research.md).

## Summary

Login con código de 6 dígitos sobre Better Auth 1.7.30 (`emailOTP`, registro cerrado), llamado desde
form actions de SvelteKit en `/login`; el handler HTTP de Better Auth no se monta (T34) y los límites
por IP y por correo (T30) los aplica el portal sobre la tabla `rate_limit`. Sesión de 30 días leída en
un hook que llena `locals`. Correos de código y de invitación con el binding `EMAIL` (forma de objeto,
remitente "Avances · Astel"). Guards `requireUser`, `requireAdmin` y `requireProjectMember` (404),
`/` que redirige o lista (admin ve todo, T32), `/p/[slug]` mínima, `/logout`, e `inviteMember` con
aviso por correo (T31). Sin migraciones.

## Technical Context

**Language/Version**: TypeScript 6.0.3 (estricto), Node 24, Svelte 5.60 (runes)

**Primary Dependencies** (instaladas, sin paquetes nuevos en el lockfile): `better-auth` 1.7.30 y
`@better-auth/drizzle-adapter` 1.7.30, `@sveltejs/kit` 3.5.0, `@sveltejs/adapter-cloudflare` 9.0.1,
`drizzle-orm` 0.45.4, `@inlang/paraglide-js` 3.5.0, `wrangler` 4.171.1 (también para las pruebas,
R8), `@avances/core` (`newId`, `emailSchema`, `normalizeEmail`). zod 4.6.7 (ya en el lockfile por
Better Auth) pasa a dependencia declarada de `packages/core`, no del portal (acuerdo A3)

**Storage**: Cloudflare D1. Tablas existentes de §6; sin migraciones nuevas.

**Testing**: Vitest 5 (proyecto `server` del portal; `packages/core` con sus propias pruebas).
Integración con la D1 local del arnés `createTestD1()` (R8, acuerdo A1), `cloudflare:workers` falso
por alias solo en pruebas (A2), buzón de correo simulado y reloj con
`vi.useFakeTimers({ toFake: ['Date'] })` + `vi.setSystemTime` (solo `Date`, para no colgar el proxy
de wrangler).

**Target Platform**: Cloudflare Workers (Workers Paid), dominio `avances.astel.mx`

**Project Type**: app web SvelteKit dentro del monorepo

**Performance Goals**: una consulta de sesión por petición protegida; envío de correo fuera del camino
de la respuesta (`waitUntil`). Sin metas de latencia adicionales.

**Constraints**: registro cerrado; respuestas idénticas para correos invitados y no invitados (FR-003,
R2, R3); sin JavaScript obligatorio en `/login`; el código nunca en registros; cabeceras de §11 en
toda respuesta (R6); sin servicios nuevos; sin migraciones

**Scale/Scope**: 4 rutas (`/`, `/login`, `/logout`, `/p/[slug]`) y la página de error, 1 hook, ~10
módulos de servidor, 1 módulo de core (`email.ts`), 2 plantillas de correo, ~35 mensajes de Paraglide

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo se cumple en 002 | Estado |
|---|---|---|
| I. Transparencia | Sin cálculo de %. | N/A |
| II. Nada se queda fuera | `002-acceso` ya está en `.avances.yml` (etapa Acceso). | Cumple |
| III. Lo que no se muestra no se envía | Sin ingesta. | N/A |
| IV. Aislamiento | `requireProjectMember` con 404 idéntico para ajeno e inexistente; registro cerrado; respuestas idénticas (R2, R3); pruebas de integración de US2 a US4. | Cumple |
| V. Mínima fricción | Dos pasos, sin JS, `autocomplete="one-time-code"`, `inputmode="numeric"`, sesión de 30 días, redirección directa al proyecto único. | Cumple |
| VI. Una sola lógica de dominio | La validación de correo (`emailSchema`, `normalizeEmail`) vive en `packages/core` (acuerdo A3) y la usan `/login` e `inviteMember` (y después el CLI de 005); lo demás de 002 es auth y acceso. Usa `newId()` de core. | Cumple |
| VII. Contratos explícitos | §5.3, §7, §8 y §10 actualizados en este PR (T30 a T38); sin migraciones. | Cumple |
| VIII. Pruebas | Integración de la frontera de auth y aislamiento (US1 a US6) contra D1 local; `packages/core/src/email.ts` con su prueba. | Cumple |
| IX. Sin servicios nuevos | Solo D1 y Email Sending; zod ya estaba en el lockfile y solo se declara en core. | Cumple |
| X. Handoff | `docs/handoff/002-acceso.md` (incluye cómo se crean usuarios, R4) y `ESTADO.md`. | Pendiente (al cierre) |

Re-check tras Phase 1: sin violaciones. Complexity Tracking vacío.

## Project Structure

### Documentation (this feature)

```text
specs/002-acceso/
├── spec.md
├── plan.md              # este archivo
├── research.md          # Phase 0 (R1 a R10)
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   └── interfaces.md    # Phase 1: HTTP, módulos, Locals
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
apps/portal/
├── .dev.vars.example                    # + PUBLIC_ORIGIN local (R5)
├── messages/es.json                     # textos de pantallas y correos (sin "ok" ni "Versión")
├── vite.config.ts                       # + alias de cloudflare:workers en el bloque test (A2)
└── src/
    ├── app.d.ts                         # App.Locals (contracts)
    ├── hooks.server.ts                  # sequence(handleSecurityHeaders, handleParaglide, handleAuth)
    ├── paths-origin.test.ts             # fija paths.origin = PUBLIC_ORIGIN (CSRF, R9)
    ├── lib/server/
    │   ├── platform.ts                  # getAuthDeps(): db, sendEmail, waitUntil, secret, baseURL reales
    │   ├── auth/
    │   │   ├── options.ts               # + storeOTP hashed, session, ipAddressHeaders (sigue sin $app/$env)
    │   │   ├── index.ts                 # createAuth(deps): betterAuth por request
    │   │   ├── hook.ts                  # handleAuth (R5, R6)
    │   │   ├── cookies.ts               # applySetCookies(headers, cookies)
    │   │   ├── rate-limit.ts            # consumeRateLimit, emailRateKey (HMAC) sobre rate_limit (R1)
    │   │   ├── login.ts                 # requestCode, verifyCode, signOut: lógica de /login sin SvelteKit
    │   │   ├── normalize.ts             # normalizeCode, safeRedirect, isValidProjectSlug
    │   │   └── guards.ts                # requireUser, requireAdmin, requireProjectMember
    │   ├── email/
    │   │   ├── send.ts                  # createSendEmail(binding, from)
    │   │   └── templates.ts             # otpEmail, inviteEmail (escapado HTML)
    │   ├── members/invite.ts            # inviteMember (R4)
    │   ├── projects.ts                  # listProjectsForUser, findProjectAccess
    │   └── testing/
    │       ├── d1.ts                    # createTestD1(): D1 local + migraciones (A1, compartido con 003)
    │       ├── cloudflare-workers.ts    # env mutable y waitUntil falsos (A2, compartido con 003)
    │       ├── access-fixtures.ts       # datos de prueba de 002 y fillTestEnv (encima de d1.ts)
    │       └── mailbox.ts               # buzón simulado con la forma de SendEmail
    └── routes/
        ├── +error.svelte                # 404, 503 y genérico; nunca muestra el mensaje ni la URL
        ├── +page.server.ts / +page.svelte   # / : redirige o lista (reemplaza "ok")
        ├── login/+page.server.ts / +page.svelte
        ├── logout/+server.ts            # solo POST; GET → 405 (T38)
        └── p/[slug]/+page.server.ts / +page.svelte   # contenido mínimo; 004 lo reemplaza
    tests: junto al código (*.test.ts); integración en src/lib/server/**/*.integration.test.ts

packages/core/src/
├── email.ts                             # emailSchema (zod) y normalizeEmail (A3)
└── email.test.ts
```

**Structure Decision**: la lógica vive en `src/lib/server/` y recibe sus dependencias como
parámetros; las rutas y el hook son adaptadores delgados que obtienen `env` y `waitUntil` de
`cloudflare:workers` por medio de `getAuthDeps()` (`lib/server/platform.ts`). Así las pruebas de integración ejercitan la lógica real con D1 local sin
levantar SvelteKit.

## Decisiones de implementación

1. **Instancia de Better Auth** (`auth/index.ts`): `betterAuth({ ...authOptions({ db,
   sendVerificationOTP }), secret, baseURL, advanced: { backgroundTasks: { handler: waitUntil },
   ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] } } })`, una por petición (§7).
   `sendVerificationOTP` arma `otpEmail({ code })` y llama a `sendEmail`; atrapa y registra errores
   sin el código (FR-011).
2. **Opciones base** (`auth/options.ts`): agrega `emailOTP({ ..., storeOTP: 'hashed' })` y
   `session: { expiresIn: 2592000, updateAge: 86400 }`. Conserva `rateLimit: { enabled: true,
   storage: 'database' }` (inerte sin handler; se deja por si una ruta HTTP de la librería se monta
   en el futuro, y se comenta). Sigue sin importar `$app` ni `$env`.
3. **Sin handler HTTP** (R1, T34): no se llama a `svelteKitHandler`. `/api/auth/*` cae en el 404 de
   SvelteKit. Una prueba lo comprueba.
4. **Hook** (`auth/hook.ts`, R5, R6): `getSession({ headers, returnHeaders: true })`, copia cookies,
   llena `locals`; ante error, `authUnavailable = true` y sigue. En `/api/ingest` y `/api/admin` no
   crea la instancia de Better Auth ni lee sesión (acuerdo A4): esas rutas se autentican por token.
5. **`/login`** (actions `solicitar` y `verificar`): normaliza y valida el correo con
   `normalizeEmail` y `emailSchema` de `@avances/core` (A3), aplica límites (R1, orden IP → correo),
   llama a `auth.api.sendVerificationOTP({ body: { email, type: 'sign-in' }, headers })` o
   `auth.api.signInEmailOTP({ body: { email, otp }, headers, returnHeaders: true })`. Todo error de
   verificación → `fail(400)` con el mensaje único (R3). La lógica está en `auth/login.ts` y devuelve
   resultados tipados; la action solo traduce a `fail`/`redirect`. El paso 2 conserva `email` y
   `redirectTo` en campos ocultos; "Pedir otro código" reenvía a `?/solicitar`; "Usar otro correo"
   es un enlace a `/login`.
6. **Límites** (`auth/rate-limit.ts`, data-model.md): función pura sobre Drizzle con el algoritmo
   atómico de Better Auth (incluida la carrera del primer `INSERT`: atrapar, releer y reintentar);
   `getClientAddress()` da la IP; la clave por correo es HMAC-SHA256 del correo con
   `BETTER_AUTH_SECRET` (T37).
7. **Guards** (`auth/guards.ts`): reciben el `RequestEvent`. `requireUser` redirige a
   `/login?redirectTo=<ruta+query>` (303). `requireProjectMember` valida el slug, hace una sola
   consulta (`projects` + `clients` + membresía del usuario) y responde `error(404)` si no hay fila o
   si no es miembro ni admin.
8. **`/`** (FR-018, T32): `listProjectsForUser` (admin: todos, por cliente y nombre; persona: los
   suyos, por nombre). 1 → `redirect(303)`; 0 o varios → página.
9. **`inviteMember`** (R4, T31): valida con core (A3), busca el proyecto con su cliente, `db.batch()`
   de usuario con `RETURNING` (sabe si lo creó), `INSERT ... SELECT` de membresía con `created_at`
   fijado por el código y `RETURNING`, y `SELECT` del `id` del usuario; si la membresía es nueva, `await sendEmail(
   inviteEmail(...))` dentro de `try` (si falla, `notified: false` y registro del error sin el
   correo completo).
10. **Correo** (R7): `getAuthDeps()` (`lib/server/platform.ts`) arma
    `createSendEmail(env.EMAIL, env.MAIL_FROM)` con `from: { name: m.portal_name(),
    email }`. Plantillas HTML sencillas con estilos en línea (los clientes de correo no cargan CSS
    externo; la CSP del portal no aplica a correos) y versión en texto plano.
11. **Textos** (R10): todas las cadenas en `messages/es.json`; se quitan `status_ok` y `version`, y se
    actualiza `page.server.test.ts` de 001 (FR-024).
12. **Pruebas** (R8, A1, A2): `createTestD1()` por archivo y los datos de 002 en
    `testing/access-fixtures.ts`; el `env` falso de `cloudflare:workers` se llena en cada prueba; un
    archivo de integración por historia (US1 a US6) más pruebas unitarias de normalización,
    `safeRedirect`, plantillas, limitador y `paths.origin`. Las pruebas de sesión usan dos sesiones
    distintas (día 29 y día 31), porque consultar una la renueva (`updateAge`).
13. **`/logout`** (T38): `routes/logout/+server.ts` exporta solo `POST`; un GET recibe el 405 de
    SvelteKit. Un GET que cerrara sesión se podría disparar desde otro sitio sin pasar por la revisión
    de origen.
14. **Página de error** (`routes/+error.svelte`): texto de Paraglide según `page.status` (404, 503,
    genérico); nunca muestra `page.error.message` ni la URL, así el 404 de un proyecto ajeno y el de
    uno inexistente son iguales y no repiten el slug.
15. **Contrato**: §5.3, §7, §8 y §10 de la especificación técnica ya reflejan T30 a T38 (este PR);
    `schemaVersion` no cambia.

## Riesgos y cómo cerrarlos

Riesgos que el código instalado no permite confirmar desde aquí. El implementador los cierra y anota
el resultado en el handoff.

| Riesgo | Cómo cerrarlo |
|---|---|
| `formCsrfMiddleware` (en `use` de `send-verification-otp`) podría rechazar la llamada desde `auth.api` si recibe cabeceras de un formulario | Pasar las cabeceras de la petición original (el `Origin` coincide con `baseURL` en producción). Si aun así rechaza, pasar solo `cookie` y `user-agent`. Prueba de integración de US1 |
| `getPlatformProxy` dentro de Vitest con los plugins de SvelteKit y Cloudflare cargados (el proyecto `server` extiende `vite.config.ts`) | La prueba del arnés (T005) es la primera prueba de integración que corre. Si falla, las pruebas de integración van en un proyecto de Vitest sin plugins, que también lleva el alias de `cloudflare:workers` (A2); se anota en el handoff |
| `getPlatformProxy` en Vitest con varios archivos en paralelo (puertos, memoria) | Un proxy por archivo y `dispose()` en `afterAll`; si hay choques, `fileParallelism: false` en el proyecto `server` |
| Better Auth en Node (Vitest) con la D1 del proxy: el adaptador Drizzle usa `batch` y transacciones distintas a las de workerd | Las pruebas de US1 lo ejercitan; si algo no funciona en el proxy pero sí en `pnpm dev`, documentarlo y cubrir ese punto con la verificación manual del quickstart |
| Nombre visible con "·" en `from` rechazado por Email Sending | Ver en el primer envío real (SC-006); alternativa "Avances Astel" |
| Entrega real y spam (SPF/DKIM) | Solo verificable en producción tras el merge (SC-006, quickstart §4) |
| Sin usuarios en producción hasta 005 (T28) | El dueño prueba el login en producción cuando exista `avances admin usuario admin`; 002 no crea usuarios en producción |
| `pnpm preview` local rechaza formularios (origen de producción en `paths.origin`) | Conocido desde 001; probar con `pnpm dev`. No se cambia en 002 |
| Una ruta HTTP de Better Auth montada en el futuro borraría filas `avances:email:*` antes de una hora (poda por la ventana más larga que conoce la librería) | Comentario en `options.ts` y en el handoff; si se monta, agregar a `customRules` una regla de 3600 s |
| Diferencia de tiempo de una consulta a D1 entre correo invitado y no invitado al pedir código (R2) | Mitigado (revisión 2026-12-08): la llamada a `sendVerificationOTP` va en segundo plano con `waitUntil` y la action responde sin esperarla; prueba en `login.integration.test.ts` |
| Diferencia de tiempo al verificar: un invitado con código erróneo cuesta una escritura más (la librería suma el intento) que un no invitado, que no tiene código guardado (R3) | Mitigado (revisión 2026-12-08): toda verificación fallida tarda al menos 300 ms desde que empieza (`VERIFY_FAILURE_MIN_MS`), invitado o no; el límite por IP sigue frenando las mediciones repetidas. Prueba en `login.integration.test.ts` |
| Bloqueo de un correo por terceros (efecto de T30): cualquiera puede gastar los 3 códigos por hora de un correo ajeno, y la ventana cuenta desde la última solicitud permitida, así que pedir 3 códigos cada hora lo mantiene bloqueado | Aceptado (data-model.md, nota en T30): no da acceso, la sesión vigente de 30 días no se afecta y el límite por IP frena a quien lo intente desde una sola red. T011 prueba la semántica real de la ventana. Documentado en el handoff |

## Coordinación con 003

Acuerdo de coordinación 002/003, idéntico en los dos specs (decisión T36):

- **A1.** Un solo arnés de D1 de pruebas: `apps/portal/src/lib/server/testing/d1.ts`, que exporta
  `createTestD1(): Promise<{ db: D1Database; dispose(): Promise<void> }>`, con
  `getPlatformProxy({ persist: false, remoteBindings: false })` y aplicando `migrations/*.sql`
  partidas por `--> statement-breakpoint`. Los datos de prueba de cada spec van en helpers propios
  encima (002: usuarios/proyectos; 003: cliente, proyecto y token), nunca dentro de `d1.ts`. Los dos
  specs crean `d1.ts` con esta misma interfaz; quien haga merge segundo conserva una sola versión.
- **A2.** Un solo mecanismo para `cloudflare:workers` en pruebas: alias de Vite en el bloque `test`
  del proyecto `server` de `vite.config.ts` (solo en pruebas, no en dev) hacia
  `apps/portal/src/lib/server/testing/cloudflare-workers.ts`, que exporta un `env` mutable (cada
  prueba lo llena con la D1 del arnés, el buzón falso de `EMAIL` y las vars) y un `waitUntil` que
  guarda las promesas para que la prueba pueda esperarlas. Nada de `vi.mock('cloudflare:workers')`.
- **A3.** Validación de correo en `packages/core`: `packages/core/src/email.ts` con `emailSchema`
  (zod) y `normalizeEmail` (trim + minúsculas). La escribe 002; 003 no la necesita. zod va en
  `packages/core` con la versión 4.6.7 (los dos specs la agregan a core con la misma versión); el
  portal no agrega zod propio para esto.
- **A4.** `handleAuth` (002) no crea la instancia de Better Auth ni lee sesión en `/api/ingest` ni en
  `/api/admin`: esas rutas se autentican por token.
- **A5.** Cambios en `vite.config.ts` y `package.json` en bloques separados y mínimos. Quien haga
  merge segundo resuelve los choques en `docs/ESTADO.md`, `decisiones.md`, la cabecera de
  `especificacion-tecnica.md` y el lockfile (`pnpm install`), y lo anota en su handoff.

En 002: A1 es T005 (más `testing/access-fixtures.ts` en T006), A2 son T003 y T004, A3 son T002, T007
y T008, A4 está en T021 y T022, y A5 en T002, T003 y T059.

## Complexity Tracking

Sin violaciones de la constitución.
