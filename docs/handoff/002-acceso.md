# Handoff · 002-acceso

- **Estado:** Terminado (pendiente de revisión del orquestador y merge del dueño)
- **Rama:** `002-acceso` (con `main` integrado, 003 incluido) · **Merge a main:** pendiente
- **Agente y nivel:** Claude Code, Opus 5.5, esfuerzo `high` (worker de Orca)
- **Desbloquea:** 004-portal y 005-admin, junto con 003-ingesta, en cuanto los dos estén en `main`

## Qué quedó hecho

Las 60 tareas de `specs/002-acceso/tasks.md` quedaron marcadas. Sin migraciones: `auth:schema` corrido
y `auth-schema.ts` no cambió.

- **`packages/core`**: `emailSchema` (zod 4.6.7, `z.email().max(254)`) y `normalizeEmail` en
  `src/email.ts`, exportados desde `src/index.ts` (acuerdo A3). `zod` 4.6.7 en `dependencies` de core;
  el portal no declara zod.
- **Better Auth** (`apps/portal/src/lib/server/auth/`):
  - `options.ts`: `emailOTP` con `storeOTP: 'hashed'`, `session` de 30 días con `updateAge` de 1 día,
    constantes `OTP_EXPIRES_IN_SECONDS`, `SESSION_*`; comentario sobre `rateLimit` inerte (T34). Sigue
    sin importar `$app` ni `$env`.
  - `index.ts`: `createAuth(deps)` por petición (`backgroundTasks.handler = waitUntil`,
    `ipAddressHeaders: ['cf-connecting-ip']`, `telemetry: { enabled: false }`) y `describeError()`.
  - `hook.ts`: `handleAuth` (`createHandleAuth({ getAuth })` para pruebas). Lee la sesión, copia las
    cookies de la renovación, llena `locals`, nunca lanza y salta `/api/ingest` y `/api/admin` (A4).
  - `login.ts`: `requestCode`, `verifyCode`, `signOut`. `rate-limit.ts`: limitador propio sobre
    `rate_limit` (claves `avances:*`, HMAC del correo). `cookies.ts`: `applySetCookies`.
    `normalize.ts`: `normalizeCode`, `safeRedirect`, `isValidProjectSlug`. `guards.ts`:
    `requireUser`, `requireAdmin`, `requireProjectMember`. `types.ts`: `AuthUser`, `AuthSession`.
- **Correo** (`lib/server/email/`): `createSendEmail(binding, from)` (forma de objeto, nombre visible
  "Avances · Astel" desde Paraglide) y plantillas `otpEmail` / `inviteEmail` (HTML con estilos en
  línea y texto plano, todo escapado).
- **`lib/server/platform.ts`**: `getAuthDeps()` y `getPlatformDb()`, los únicos de `lib/server` que
  importan `cloudflare:workers`.
- **`lib/server/projects.ts`**: `findProjectAccess` (una consulta) y `listProjectsForUser` (admin: todos
  por cliente y nombre, T32).
- **`lib/server/members/invite.ts`**: `inviteMember(deps, slug, email)` e `InviteError`.
- **Rutas**: `/` (redirige, lista o explica; reemplaza la página "ok" de 001), `/login` (dos pasos,
  actions `solicitar` y `verificar`, sin JavaScript obligatorio), `/logout` (solo POST),
  `/p/[slug]` mínima, `+error.svelte` (404, 503, genérico; nunca el mensaje, la URL ni el slug),
  `lib/components/LogoutButton.svelte`. Estilos comunes de formulario en `routes/layout.css`.
- **`app.d.ts`**: `App.Locals` con `user`, `session`, `authUnavailable`.
- **Textos**: todos en `messages/es.json` (se quitaron `status_ok` y `version`).
- **Pruebas** (portal 218, core 16, cli 3): arnés `testing/d1.ts` (A1), `cloudflare:workers` falso
  `testing/cloudflare-workers.ts` (A2), buzón `testing/mailbox.ts`, datos `testing/access-fixtures.ts`,
  ayudas `testing/login-helpers.ts`; un archivo de integración por historia (US1 a US6) más pruebas
  unitarias de normalización, cookies, hook, plantillas, envío, limitador, `paths.origin` y `/api/auth`.
- **Config**: `.dev.vars.example` con `PUBLIC_ORIGIN=http://localhost:5173` y cómo generar el secreto;
  `vite.config.ts` con el alias de prueba de `cloudflare:workers` (A2) y `server.watch.ignored` para
  `.wrangler/` (ver Decisiones).

## Cómo probarlo

Desde un clon limpio, con Node 24 y pnpm 12.26.0 (detalle en `specs/002-acceso/quickstart.md`):

```sh
pnpm install
pnpm check && pnpm test && pnpm lint
cp apps/portal/.dev.vars.example apps/portal/.dev.vars   # llenar BETTER_AUTH_SECRET (openssl rand -base64 32)
pnpm db:migrate:local && pnpm db:seed:local
pnpm dev                                                 # http://localhost:5173
# código del último correo simulado:
cat "$(ls -t apps/portal/.wrangler/tmp/email/*/email-text/* | head -1)"
```

Resultados (2026-12-08, en el worktree):

| Comando | Resultado |
|---|---|
| `pnpm check` | 0 errores, 0 avisos (svelte-check en 2224 archivos; `tsc` en core y cli) |
| `pnpm test` | core 16, portal 218 (25 archivos, 10 de integración con D1), cli 3; ~25 s |
| `pnpm lint` | Prettier y ESLint sin problemas |
| `pnpm db:migrate:local` | "No migrations to apply!" (002 no agrega migraciones) |
| `pnpm db:seed:local` | sigue funcionando (admin, cliente, `demo`, token nuevo) |

Verificación manual con `pnpm dev` y `curl -H 'accept: text/html'` (equivale a un navegador sin
JavaScript; T033, T048, T057):

- `/` sin sesión → 303 `/login`. `/p/demo` sin sesión → 303 `/login?redirectTo=%2Fp%2Fdemo`.
- `POST ?/solicitar` con `Cliente@Example.com ` → paso 2 con `cliente@example.com`; el correo
  simulado llega con el código. Código erróneo → 400 en el paso 2. Código con espacio ("123 456") →
  303 al `redirectTo` con cookie `better-auth.session_token` `HttpOnly; SameSite=Lax;
  Max-Age=2592000` (sin `Secure` en http local, como se espera con `.dev.vars`).
- `/login` con sesión → 303 `/`. `GET /logout` → 405 `Allow: POST`. `POST /logout` → 303 `/login` y
  borra las tres cookies de Better Auth.
- `/p/demo` como miembro → 200 con proyecto, cliente y "Cerrar sesión". `/p/ajeno` (proyecto local sin
  membresía) y `/p/no-existe` → 404 con HTML idéntico, sin el slug. Un admin ve `/p/ajeno` y `/` le
  lista los dos proyectos por cliente y nombre.
- `nadie@example.com` → la misma pantalla del paso 2 y ningún correo. El cuarto código pedido →
  429 con el mensaje de espera.
- `/api/auth/get-session` y `POST /api/auth/email-otp/send-verification-otp` → 404.
- Las tres cabeceras de §11 en 200, 303, 404 y 405. `/login` revisada a 360 px con Chrome headless.

## Decisiones tomadas durante la implementación

- **Cómo se crean usuarios con registro cerrado en Better Auth 1.7.30** (pedido por
  `docs/plan/specs-v1.md`, research R4): no hay forma de registrarse desde el portal. `disableSignUp:
  true` hace que `sendVerificationOTP` borre el código y no envíe nada para un correo sin usuario, y que
  `signInEmailOTP` responda `INVALID_OTP` sin crear la fila. La única vía es `inviteMember`, que
  inserta con Drizzle (sin el plugin `admin`, que agregaría columnas y un segundo modelo de roles) una
  fila con la misma forma que crearía la librería: `id = newId()`, `name = ''`, correo normalizado,
  `email_verified = false`, `is_admin = false`. La primera vez que la persona entra, la librería pasa
  `email_verified` a `true` (`revokeUnprovenAccountAccess`). Para el primer admin en producción hace
  falta el comando de 005 (`avances admin usuario admin`, T28) o un `UPDATE user SET is_admin = 1`
  sobre una persona invitada.
- **`inviteMember` en un solo `db.batch()`**: `INSERT ... ON CONFLICT(email) DO NOTHING RETURNING`
  en `user`, `INSERT INTO project_members ... SELECT ... FROM user WHERE email = ? ON CONFLICT DO
  NOTHING RETURNING` (con `created_at` fijado por el código) y `SELECT id`. Valida el slug con
  `isValidProjectSlug` antes de consultar (slug inválido = `project_not_found`). El registro del error
  de envío lleva el correo enmascarado (`a***@dominio`).
- **`rate_limited` al pedir código muestra el paso 2** (429): quien ya pidió 3 códigos todavía puede
  escribir el último que le llegó; si se mostrara el paso 1, no podría. Es igual para invitados y no
  invitados. Anotado en `contracts/interfaces.md`.
- **Orden de los límites**: al pedir código se valida primero el formato del correo (400 sin contar),
  luego IP y luego correo; al verificar se cuenta primero la IP (antes de revisar el formato del código),
  y un código mal formado no consume intentos de la librería.
- **`describeError()`** en todos los `console.error` del portal: nombre y mensaje del error con
  cualquier correo y cualquier número de 6 dígitos reemplazados (FR-011 como defensa extra).
- **`telemetry: { enabled: false }`** explícito en `createAuth` (constitución IX: nada de servicios
  externos).
- **Las actions de `/login` no usan `use:enhance`**: formularios nativos, mismo comportamiento con y
  sin JavaScript (FR-007).
- **`requireUser` en `/` redirige a `/login` sin `redirectTo`** (como dice el contrato); en cualquier
  otra ruta, `/login?redirectTo=<ruta y query codificadas>`.
- **`server.watch.ignored: ['**/.wrangler/**']` en `vite.config.ts`**: miniflare escribe el correo
  simulado en `apps/portal/.wrangler/tmp/email/` y Vite recargaba la página del navegador en cada
  envío, con lo que `/login` volvía al paso 1. Bloque separado y mínimo (A5).
- **`getPlatformDb()`** en `platform.ts` (no estaba en el plan): lo usan `requireProjectMember` y `/`;
  así los guards no arman el envío de correo solo para leer la base.

### Correcciones de la revisión del orquestador (2026-12-08)

- **Tiempos** (I1): `requestCode` deja la llamada a `sendVerificationOTP` en `waitUntil` y responde
  sin esperarla; `verifyCode` hace que todo fallo tarde al menos 300 ms (`VERIFY_FAILURE_MIN_MS`).
- **Límite por IP** (I2, M1): `rateLimitAddress()` cuenta IPv6 por su prefijo /64, una IPv4 mapeada
  como IPv4 y, sin IP, usa `unknown`; la action de `/login` no falla si `getClientAddress()` lanza.
- **Hook** (M3): sin cookie `better-auth.session_token` (con o sin `__Secure-`) no se crea la
  instancia de Better Auth ni se consulta D1.
- **`safeRedirect`** (M4): `/login` y `/logout` como destino llevan a `/`.

## Desviaciones del plan o de la especificación técnica

Ninguna toca el acuerdo A1 a A5 con 003.

1. **El correo simulado no aparece en la consola de `pnpm dev`** (spec FR-011, quickstart §2,
   §8): miniflare lo guarda en `apps/portal/.wrangler/tmp/email/<id>/email-text/` y `email-html/`.
   §8 de la especificación técnica y el quickstart ya lo dicen (este PR).
2. **Firmas de `requestCode` y `verifyCode`**: además de `{ auth, db, email, ip, headers }` reciben
   `secret` (HMAC del límite por correo) y `waitUntil` (poda); `rate_limited` de `requestCode` lleva
   el correo. Solo las usan las actions de 002. Registrado en `contracts/interfaces.md`.
3. **Arnés y `env` falso con algo más que lo mínimo de A1/A2**, sin cambiar la interfaz acordada:
   `createTestD1()` pasa `configPath` explícito a `getPlatformProxy` (para no depender del directorio
   de trabajo) y exporta `migrationStatements()`; `cloudflare-workers.ts` exporta `env`, `waitUntil`,
   `flushWaitUntil()` (espera y vacía), `pendingWaitUntil()` y `resetTestEnv()`. Si 003 escribió los
   suyos con otros nombres auxiliares, quien haga merge segundo conserva una versión con la unión.
4. **T036 sin cambios de código**: la traducción de todo error de verificación a `invalid_code` ya
   quedó en T027/T030; las pruebas de US2 (T034, T035) pasaron al escribirse, sin fallar primero.

## Resolución de los riesgos del plan

| Riesgo | Cómo quedó |
|---|---|
| `formCsrfMiddleware` desde `auth.api` | Cerrado. `auth.api.*` no recibe `request` (solo `headers`), y el middleware sale si no hay `request`. Prueba de US1 con cabeceras reales de formulario (cookie, origen propio, `sec-fetch-*`). La protección CSRF es la de SvelteKit (`paths.origin`) |
| `getPlatformProxy` con los plugins de SvelteKit y Cloudflare | Cerrado. Corre en el proyecto `server` tal cual; no hizo falta un proyecto sin plugins |
| `getPlatformProxy` con varios archivos en paralelo | Cerrado. 10 archivos de integración en paralelo, un proxy por archivo con `dispose()`; sin `fileParallelism: false` |
| Adaptador Drizzle de Better Auth en Node con la D1 del proxy | Cerrado. Pedir código, verificar, renovar, cerrar sesión, intentos y vencimiento funcionan en las pruebas y en `pnpm dev` |
| Nombre visible con "·" en `from` | Abierto: solo se ve en el primer envío real (SC-006). Alternativa "Avances Astel" (cambiar `portal_name` o pasar otro nombre en `createSendEmail`) |
| Entrega real y spam | Abierto: SC-006, quickstart §4, tras el merge |
| Sin usuarios en producción hasta 005 | Abierto (T28): 002 no crea usuarios en producción |
| `pnpm preview` rechaza formularios | Conocido: `paths.origin` es el de producción (fijado por `paths-origin.test.ts`); `pnpm dev` no revisa el origen. No se cambió |
| Poda de Better Auth sobre filas `avances:email:*` si se monta su handler | Comentado en `options.ts`; el handler no se monta |
| Diferencias de tiempo al pedir y al verificar código | Mitigadas (revisión del orquestador): `requestCode` deja `sendVerificationOTP` en `waitUntil` (con `.catch` que registra con `describeError`) y responde sin esperarla; `verifyCode` hace que todo fallo tarde al menos `VERIFY_FAILURE_MIN_MS` (300 ms) desde que empieza. Pruebas en `login.integration.test.ts` |
| Bloqueo de un correo por terceros (T30) | Aceptado. T011 prueba la ventana desde la última solicitud permitida (0, 20 y 40 min → bloqueado a los 61, libre a los 101). El dueño puede borrar la fila `avances:email:*` de esa persona |

## Tareas no completadas o justificadas

Nada sin marcar. Notas:

- **T036**: sin cambios de código (Desviación 4).
- **T033, T048, T057**: la verificación manual se hizo con `curl` (equivalente a un navegador sin
  JavaScript) contra `pnpm dev`, más una captura de `/login` a 360 px con Chrome headless; no se
  recorrió el flujo en un navegador interactivo con JavaScript. Como las páginas no usan
  `use:enhance`, el flujo con JavaScript es el mismo; el único efecto propio de JavaScript (la recarga
  de Vite) se encontró y se corrigió.
- **T055**: contraste revisado por los colores usados (zinc-600/700, blue-700 y red-700 sobre blanco,
  todos AA), no con una herramienta automática.

## Deuda técnica y riesgos

- **Pendiente del dueño tras el merge** (quickstart §4): SC-006 (primer código y primer aviso reales en
  Gmail y Outlook, remitente "Avances · Astel" `<avances@astel.mx>`, sin spam, SPF y DKIM). Para
  probar el login en producción hace falta un usuario: llega con 005.
- **CSRF en local**: Con `vite preview` o `wrangler dev` sobre `localhost`, la revisión CSRF de SvelteKit rechaza los formularios (403) porque `paths.origin` es el de producción: para probar el login en local, usa `pnpm dev`.
- **Errores que SvelteKit registra solo**: un error inesperado en una action (por ejemplo, D1 caída al
  pedir código) lo imprime SvelteKit con su `handleError` por defecto. El código nunca está ahí (se
  guarda como hash), pero un error de Drizzle puede incluir el correo entre los parámetros de la
  consulta. Si se quiere evitar, 004 o 005 pueden agregar un `handleError` que use `describeError`.
- **`signOut` de Better Auth no falla si D1 no responde**: registra el error, borra las cookies y
  responde bien, pero la sesión queda viva en la base hasta que vence. Aceptado (la cookie ya no está
  en ese navegador).
- **Una instancia de Better Auth por petición** (y otra en cada action): es lo que pide §7; el costo es
  bajo, pero si 004 lo mide, `createAuth` podría guardarse en `event.locals`.
- **Bloqueo de un correo por terceros** y **nombre visible con "·"**: ver la tabla de riesgos. Las
  diferencias de tiempo quedaron mitigadas.
- **Un fallo de D1 al pedir código ya no llega a la persona**: como la llamada a la librería va en
  segundo plano, la pantalla dice "te enviamos un código" aunque falle; el error queda en los
  registros del Worker (`auth: falló la solicitud del código`).

## Coordinación con 003 (acuerdo A1 a A5)

- **A1**: `apps/portal/src/lib/server/testing/d1.ts` con `createTestD1(): Promise<{ db; dispose() }>`,
  `getPlatformProxy({ configPath, persist: false, remoteBindings: false })` y las migraciones partidas
  por `--> statement-breakpoint`; sin datos de prueba (los de 002 están en `access-fixtures.ts`).
- **A2**: alias de `cloudflare:workers` solo en el bloque `test` del proyecto `server` de
  `vite.config.ts`, hacia `testing/cloudflare-workers.ts`; sin `vi.mock`.
- **A3**: `packages/core/src/email.ts` y `zod` 4.6.7 en core; el portal no declara zod.
- **A4**: `isTokenRoute()` en `hook.ts` (`/api/ingest` y `/api/admin`, con o sin subruta); probado.
- **A5**: cambios en `vite.config.ts` en bloques separados (alias en `test`, `server.watch` aparte) y
  en `packages/core/package.json` solo `dependencies.zod`. Al momento de escribir esto 003 no está en
  `main`: quien haga merge segundo resuelve `d1.ts` y `cloudflare-workers.ts` (una sola versión con la
  unión de los auxiliares, Desviación 3), `docs/ESTADO.md`, `decisiones.md`, la cabecera de
  `especificacion-tecnica.md`, `packages/core/src/index.ts` y el lockfile (`pnpm install`), y lo
  anota en su handoff.

## Integración con 003 (2026-12-09)

`git merge origin/main` (sin rebase, para no reescribir los commits que marcan tareas) con 003-ingesta
ya en `main` (PR #4). Commit `merge(002): integra main con 003-ingesta`.

| Archivo | Cómo quedó |
|---|---|
| `packages/core/src/index.ts` | Conflicto. Todos los exports de 003 más `EMAIL_MAX_LENGTH`, `emailSchema` y `normalizeEmail` de `email.ts`; cabecera de 003 |
| `docs/ESTADO.md` | Conflicto. 001 con la fila de esta rama (integrado y desplegado, PR #3), 002 "Terminado, pendiente de PR", 003 tal como está en `main`. Bitácora: las líneas de 002 y luego las de 003 (las dos del 2026-12-08), más la de esta integración |
| `docs/contexto/decisiones.md` | Conflicto. T30 a T38 (002) y luego T40 a T45 (003), en orden |
| `docs/contexto/especificacion-tecnica.md` | Conflicto solo en la cabecera: una sola línea con la nota de 002 (T30 a T38) y la de 003 (T40 a T45). Las secciones se fusionaron solas (§5.3, §7, §8, §10 de 002; §2 a §6 de 003) |
| `apps/portal/src/lib/server/testing/*` | Sin conflicto. `d1.ts`, `d1.integration.test.ts` y `cloudflare-workers.ts` quedan en la versión de 002 (con `configPath`, `migrationStatements`, `flushWaitUntil`, `pendingWaitUntil`, `resetTestEnv`), más `cloudflare-workers.test.ts` de 003, que pasa con esa versión |
| `apps/portal/vite.config.ts`, `package.json` | Sin conflicto (A5): alias de `cloudflare:workers` y `server.watch` de 002; script `bundle` y `@avances/cli` en `devDependencies` de 003 |
| `pnpm-lock.yaml` | Fusionado solo; `pnpm install` lo dejó igual ("Lockfile is up to date") |

Después del merge:

- **`isValidProjectSlug`** (`auth/normalize.ts`) ya no duplica la regla: llama a `projectSlugSchema`
  de `@avances/core`, la misma que valida `proyecto` en `.avances.yml`. El tope de largo baja de 100 a
  64 caracteres (el de core); un slug de 65 da 404 en `/p/[slug]` y `project_not_found` en
  `inviteMember`. Pruebas en `normalize.test.ts` (64 sí, 65 no, salto de línea final no, y misma
  respuesta que el esquema). Commit `refactor(002)`.
- **`templates/avances.mjs` regenerado** con `pnpm bundle`: como el índice de core ahora exporta
  `email.ts`, el bundle cambia en una línea y `bundle.test.ts` de 003 lo exige idéntico. Commit
  `chore(002)`.
- **Prueba intermitente corregida**: con la suite completa falló una vez `login-uninvited` ("el no
  invitado no genera correo…"). Causa: `resetTestEnv()` descarta los `waitUntil` pendientes sin
  esperarlos y el correo de la prueba anterior (enviado en segundo plano desde la corrección I1) llegaba
  al buzón ya vaciado. Los `beforeEach` de las cuatro pruebas de login esperan `flushWaitUntil()` antes
  de vaciar. Commit `test(002)`.
- **A4 con 003**: `server.test.ts` de 003 (incluida la respuesta de `/api/ingest` pasando por
  `handleSecurityHeaders`) y `hook.test.ts` (`isTokenRoute`: `handleAuth` no toca `/api/ingest` ni
  `/api/admin`) en verde.

Resultados tras la integración (2026-12-09, en el worktree):

| Comando | Resultado |
|---|---|
| `pnpm check` | 0 errores, 0 avisos (svelte-check en 2300 archivos; `tsc` en core y cli) |
| `pnpm test` | core 150 (14 archivos), cli 74 (9 archivos), portal 275 (31 archivos) |
| `pnpm lint` | Prettier y ESLint sin problemas |

## Lo que el siguiente agente necesita saber

- **Guards** (`#lib/server/auth/guards.js`), para `load` y actions:
  - `requireUser(event): AuthUser` — sin sesión, 303 a `/login?redirectTo=…`; si la sesión no se pudo
    leer (`locals.authUnavailable`), 503.
  - `requireAdmin(event): AuthUser` — no admin con sesión: 404.
  - `requireProjectMember(event, slug): Promise<ProjectAccess>` — `{ id, slug, name, status,
    closedAt, clientName }`; ajeno, inexistente o slug inválido: el mismo `error(404, 'Not found')`.
  - Para `/api/admin` (005): `requireAdmin` redirige sin sesión; en una API conviene leer
    `locals.user?.isAdmin` directo. Ojo: en `/api/admin` el hook **no** lee la sesión (A4), así que
    `locals.user` siempre es `null` ahí: la API se autentica por token (§5.2). Si 005 quiere aceptar
    también la sesión de un admin, tiene que cambiar `isTokenRoute` y registrarlo.
- **`inviteMember({ db, sendEmail, origin }, projectSlug, email): Promise<InviteResult>`**
  (`#lib/server/members/invite.js`): `{ userId, userCreated, membershipCreated, notified }`; lanza
  `InviteError` con `code: 'project_not_found' | 'invalid_email'` sin escribir nada. Dependencias
  reales: `const deps = getAuthDeps(); inviteMember({ db: deps.db, sendEmail: deps.sendEmail, origin:
  deps.baseURL }, …)`. Si `notified` es `false` con membresía nueva, el aviso falló: decírselo a quien
  invita. **Para 005:** los mensajes de `InviteError` son textos fijos en español para registros; lo
  que vea una persona (API, CLI o página) debe salir de traducir `error.code` con Paraglide.
- **Slug de proyecto:** `isValidProjectSlug` (`auth/normalize.ts`, usado por `requireProjectMember`
  e `inviteMember`) ya delega en `projectSlugSchema` de `packages/core` (ver "Integración con 003").
- **`getAuthDeps()` / `getPlatformDb()`** (`#lib/server/platform.js`): única puerta a los bindings
  desde `lib/server`. La lógica nueva debería recibir sus dependencias como parámetro, como aquí.
- **`listProjectsForUser(db, user)`** (`#lib/server/projects.js`): la usa `/`; 004 puede reutilizarla.
- **`/p/[slug]`**: 004 reemplaza `+page.svelte` y amplía el `load`, pero debe conservar
  `requireProjectMember(event, event.params.slug)` como primera línea.
- **Página de error**: `+error.svelte` nunca muestra `page.error.message`; para mantener el 404
  idéntico, no lancen `error(404, …)` con mensajes que dependan del slug.
- **Textos y estilos**: todo en `messages/es.json`; clases comunes `field`, `button`, `link`, `error`
  en `routes/layout.css`; nombre del portal con `m.portal_name()` y títulos con `m.page_title()`.
- **Pruebas de integración**: `createTestD1()` por archivo; `fillTestEnv({ db, mailbox })` llena el
  `env` falso para código que usa `getAuthDeps()`; `createLoginHarness(d1.db, mailbox)` da una
  instancia real de Better Auth; `nextIp()` evita que los límites por IP se mezclen entre pruebas; el
  código del correo se lee con `mailbox.lastCodeFor(email)` tras `flushWaitUntil()`. Reloj: solo
  `vi.useFakeTimers({ toFake: ['Date'] })`.
- **Local**: el código del correo simulado se lee en `apps/portal/.wrangler/tmp/email/*/email-text/`;
  para reiniciar los límites del login,
  `npx wrangler d1 execute DB --local --command "DELETE FROM rate_limit WHERE key LIKE 'avances:%'"`.
- **Decisiones T30 a T38** ya están en `docs/contexto/decisiones.md` y en §5.3, §7, §8 y §10 de la
  especificación técnica; este spec no agregó decisiones nuevas a `decisiones.md` (las de arriba son de
  implementación).
