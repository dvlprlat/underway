---

description: "Lista de tareas de 002-acceso"
---

# Tasks: Entrada con código por correo y aislamiento entre proyectos

**Input**: Documentos de diseño en `specs/002-acceso/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/interfaces.md, quickstart.md

**Tests**: incluidos. La constitución (VIII) pide pruebas de integración en la frontera de
autenticación y aislamiento, y SC-007 pide una prueba por historia (US1 a US6) con correo simulado.

**Organization**: por historia de usuario del spec (US1 a US6).

**Regla del repo**: marca cada tarea en el mismo commit que la implementa (`AGENTS.md`). El portal lee
estos checkboxes.

**Coordinación con 003**: acuerdo A1 a A5 de `plan.md` · Coordinación con 003 (decisión T36). Las
tareas que lo tocan lo citan.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes)
- **[Story]**: historia a la que pertenece (US1 a US6)

## Path Conventions

Todo en `apps/portal/` salvo los documentos y `packages/core/`. Rutas según la sección Project
Structure de `plan.md`. Abreviatura: `server/` = `apps/portal/src/lib/server/`.

Pruebas con reloj: `vi.useFakeTimers({ toFake: ['Date'] })` y `vi.setSystemTime(...)`, y
`vi.useRealTimers()` al terminar. Solo se falsifica `Date`: falsificar los temporizadores cuelga el
proxy de wrangler (`getPlatformProxy`).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: entorno local y de pruebas listo para la autenticación

- [x] T001 Agregar a `apps/portal/.dev.vars.example` la variable `PUBLIC_ORIGIN=http://localhost:5173` y la instrucción para generar `BETTER_AUTH_SECRET` (`openssl rand -base64 32`), según research R5; comprobar con `pnpm dev` que `env.PUBLIC_ORIGIN` toma el valor de `.dev.vars` y anotar el resultado para el handoff
- [x] T002 Declarar `zod` 4.6.7 (la versión que ya resuelve `pnpm-lock.yaml`, sin excepciones de `minimumReleaseAge`) en `dependencies` de `packages/core/package.json` (acuerdo A3) y correr `pnpm install`; el portal no declara `zod` (`apps/portal/package.json` no cambia en esta tarea); cambio en un bloque mínimo (A5)
- [x] T003 Configurar en `apps/portal/vite.config.ts`, dentro del bloque `test` del proyecto `server`, el alias de `cloudflare:workers` a `apps/portal/src/lib/server/testing/cloudflare-workers.ts` (acuerdo A2, research R8): solo en pruebas, nunca en `resolve.alias` de dev o build; sin tocar `csp`, `paths` ni los patrones de `include` (`src/**/*.{test,spec}.{js,ts}` ya cubre `*.integration.test.ts`); cambio en un bloque mínimo (A5)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: piezas que todas las historias usan: pruebas con D1, validación, límites, correo,
instancia de Better Auth y hook de sesión

**⚠️ CRITICAL**: ninguna historia empieza antes de terminar esta fase

### Infraestructura de pruebas

- [x] T004 [P] Crear `server/testing/cloudflare-workers.ts` (acuerdo A2): exporta un `env` mutable con el tipo `Env` que cada prueba llena (D1 del arnés, buzón falso como `EMAIL`, `BETTER_AUTH_SECRET`, `PUBLIC_ORIGIN`, `MAIL_FROM`), un `waitUntil(promise)` que guarda las promesas y una función para esperarlas y vaciar la lista; sin `vi.mock('cloudflare:workers')`. Crear `server/testing/mailbox.ts`: buzón en memoria que cumple la forma de objeto de `SendEmail.send()` (research R7) para usarse como `env.EMAIL`, con `messages`, `lastCodeFor(email)` y `clear()`
- [x] T005 [P] Crear `server/testing/d1.ts` (acuerdo A1, research R8): `createTestD1(): Promise<{ db: D1Database; dispose(): Promise<void> }>` con `getPlatformProxy({ persist: false, remoteBindings: false })`, aplica `apps/portal/migrations/*.sql` partiendo por `--> statement-breakpoint` y no contiene datos de prueba; prueba de humo en `server/testing/d1.integration.test.ts` que cuenta las tablas de §6. Es la primera prueba que corre en este spec: si `getPlatformProxy` falla dentro de Vitest con los plugins de SvelteKit y Cloudflare, crear en `apps/portal/vite.config.ts` un proyecto de Vitest sin plugins para las pruebas de integración, que también lleve el alias de T003, y anotarlo para el handoff (plan · Riesgos)
- [x] T006 Crear `server/testing/access-fixtures.ts` encima de `d1.ts` (A1: los datos de 002 nunca van dentro de `d1.ts`): inserta cliente, proyecto, usuario (admin o no) y membresía con `newId()` y `created_at` explícito, y `fillTestEnv({ db, mailbox })` que llena el `env` de T004 con la D1, el buzón, `BETTER_AUTH_SECRET` de prueba, `PUBLIC_ORIGIN=https://avances.astel.mx` y `MAIL_FROM`

### Validación y normalización

- [x] T007 [P] Escribir `packages/core/src/email.test.ts` (acuerdo A3, constitución VIII): `normalizeEmail` recorta espacios y pasa a minúsculas; `emailSchema` acepta un correo válido y rechaza formato inválido y más de 254 caracteres (data-model.md · Reglas de validación)
- [x] T008 Implementar `emailSchema` (zod, `z.email()` con máximo 254) y `normalizeEmail` (`trim()` + `toLowerCase()`) en `packages/core/src/email.ts` y exportarlos desde `packages/core/src/index.ts` hasta que pase T007
- [x] T009 [P] Escribir `server/auth/normalize.test.ts`: `normalizeCode` ("123 456", "123-456", 5 o 7 dígitos), `safeRedirect` (`/p/demo?x=1` sí; `//evil.com`, `/\evil.com`, `/\t/evil.com`, `/\n/evil.com`, `/%5Cevil.com`, `https://evil.com`, vacío y `javascript:` → `/`) e `isValidProjectSlug` (§2), según data-model.md · Reglas de validación
- [x] T010 Implementar `normalizeCode`, `safeRedirect` e `isValidProjectSlug` en `server/auth/normalize.ts` hasta que pase T009; la validación de correo no va aquí: se importa de `@avances/core` (T008)

### Límites

- [x] T011 Escribir `server/auth/rate-limit.integration.test.ts` contra la D1 de `createTestD1()` (T005): tercera solicitud permitida y cuarta rechazada dentro de la ventana; la ventana cuenta desde la última solicitud permitida (con la regla de 3600 s: solicitudes a los 0, 20 y 40 minutos; a los 61 minutos sigue rechazada; a los 101 minutos se permite y el contador vuelve a 1); dos claves no se afectan; las claves llevan el prefijo `avances:`; la clave por correo no contiene el correo y cambia con otro secreto (HMAC); dos primeras solicitudes simultáneas de una clave nueva (`Promise.all`) cuentan las dos y ninguna lanza (data-model.md · Claves de `rate_limit` del portal)
- [x] T012 Implementar `consumeRateLimit(db, key, { window, max })`, `emailRateKey(secret, email)` (HMAC-SHA256 con `BETTER_AUTH_SECRET` vía `crypto.subtle`, en hex) y las reglas `SEND_OTP_IP`, `SEND_OTP_EMAIL`, `VERIFY_OTP_IP` en `server/auth/rate-limit.ts` con el algoritmo de data-model.md (tabla `rate_limit` · columnas `id`, `key`, `count`, `last_request`): `id` con `newId()` al insertar; si el primer `INSERT` choca con la clave única, atrapa el error, relee la fila y reintenta por la rama de `UPDATE`, igual que Better Auth; poda en segundo plano de filas `avances:*` de más de una hora; hasta que pase T011

### Correo

- [x] T013 Agregar a `apps/portal/messages/es.json` los mensajes del correo y del nombre del portal: `portal_name` ("Avances · Astel", T33), asunto, cuerpo y aviso de "si no lo pediste" del código (con `{code}` y `{minutes}`), y asunto, cuerpo y botón del aviso de invitación (con `{project}`, `{client}`, `{url}`), según §8
- [x] T014 [P] Escribir `server/email/templates.test.ts`: `otpEmail({ code })` tiene asunto "Tu código de acceso: NNNNNN", el código en `text` y `html`, la vigencia de 10 minutos y el nombre del portal; `inviteEmail(...)` tiene asunto "Te invitaron a ver el avance de <proyecto>", el enlace a `/login`, ningún código y escapa `<script>` en nombres de proyecto y cliente
- [x] T015 Implementar `otpEmail` e `inviteEmail` en `server/email/templates.ts` (HTML con estilos en línea y texto plano, solo textos de Paraglide, escapado de todo valor insertado) hasta que pase T014
- [x] T016 Implementar `createSendEmail(binding, from)` en `server/email/send.ts` (forma de objeto de `SendEmail.send()`, `from: { name: m.portal_name(), email: from }`, research R7) y `getAuthDeps()` en `apps/portal/src/lib/server/platform.ts`, que arma `db`, `sendEmail`, `waitUntil`, `secret` y `baseURL` reales desde `env` y `waitUntil` de `cloudflare:workers`; ningún `console.*` incluye el código ni el cuerpo del correo (FR-011)

### Better Auth y sesión

- [x] T017 Actualizar `server/auth/options.ts`: `emailOTP` con `storeOTP: 'hashed'` (R3), `session: { expiresIn: 2592000, updateAge: 86400 }` (R5), comentario sobre `rateLimit` inerte sin handler (T34) y sobre la poda de filas `avances:*` si algún día se monta; sin importar `$app` ni `$env`; correr `pnpm --filter @avances/portal auth:schema` y confirmar que `auth-schema.ts` no cambia (si cambia, detener y anotarlo)
- [x] T018 Implementar `createAuth({ db, sendEmail, waitUntil, secret, baseURL })` en `server/auth/index.ts` (plan, decisión 1): `sendVerificationOTP` arma `otpEmail` y llama a `sendEmail` atrapando y registrando errores sin el código; `advanced.backgroundTasks.handler = waitUntil`; `advanced.ipAddress.ipAddressHeaders = ['cf-connecting-ip']`
- [x] T019 [P] Implementar `applySetCookies(headers, cookies)` en `server/auth/cookies.ts` con su prueba en `server/auth/cookies.test.ts` (varias cookies, `Max-Age`, `HttpOnly`, `Secure`, `SameSite`, `Path`, borrado con `Max-Age=0`)
- [x] T020 Declarar `App.Locals` (`user`, `session`, `authUnavailable`) en `apps/portal/src/app.d.ts` según contracts/interfaces.md, sin `App.Platform`
- [x] T021 [P] Escribir `server/auth/hook.test.ts`: sin cookie → `locals.user = null`; si `getSession` lanza → `authUnavailable = true`, `resolve` se llama igual y la respuesta final lleva las tres cabeceras de §11 al pasar por `sequence(handleSecurityHeaders, ..., handleAuth)` (research R6); en `/api/ingest` y `/api/admin` (y sus subrutas) no se crea la instancia de Better Auth ni se lee la sesión: `locals.user = null`, `authUnavailable = false` y `resolve` se llama (acuerdo A4)
- [x] T022 Implementar `handleAuth` en `server/auth/hook.ts` (`getSession` con `returnHeaders: true`, `applySetCookies`, `locals`, nunca lanza, salta `/api/ingest` y `/api/admin` según A4) hasta que pase T021, y encadenarlo como `sequence(handleSecurityHeaders, handleParaglide, handleAuth)` en `apps/portal/src/hooks.server.ts`; sin montar el handler HTTP de Better Auth (T34)
- [x] T023 [P] Escribir `apps/portal/src/paths-origin.test.ts`, que lee `apps/portal/vite.config.ts` y `apps/portal/wrangler.jsonc` como texto (igual que `static-files.test.ts`) y fija que `paths.origin` es `https://avances.astel.mx` y coincide con `vars.PUBLIC_ORIGIN`: de ese valor depende la revisión CSRF de las form actions (research R9)

**Checkpoint**: `pnpm check` y `pnpm test` en verde; la base de pruebas, el correo simulado y la
instancia de Better Auth funcionan.

---

## Phase 3: User Story 1 - Una persona invitada entra con un código que recibe por correo (Priority: P1) 🎯 MVP

**Goal**: pedir código, recibirlo, entrar con sesión de 30 días y salir.

**Independent Test**: con un usuario invitado en la D1 de prueba, pedir código, leerlo del buzón,
verificarlo y comprobar sesión, cookie, redirección y cierre de sesión.

### Tests for User Story 1

- [x] T024 [P] [US1] Escribir `server/auth/login.integration.test.ts` (US1) con `createAuth` y `baseURL = https://avances.astel.mx`: invitado pide código → `waitUntil` recibió la promesa del envío y, al esperarla, hay un correo en el buzón con asunto "Tu código de acceso: NNNNNN"; con el código correcto se crea sesión y la cookie de sesión llega con `HttpOnly` y `Secure`; correo con mayúsculas y espacios se trata igual; sesión de 30 días con dos sesiones distintas creadas el mismo día (con `vi.useFakeTimers({ toFake: ['Date'] })` y `vi.setSystemTime`): la sesión A se consulta solo el día 29 y es válida, la sesión B se consulta solo el día 31 y ya no lo es (no se reutiliza una sola sesión porque `getSession` la renueva con `updateAge`); `signOut` invalida la sesión; `email_verified` pasa a verdadero (data-model.md · `user.email_verified`)
- [x] T025 [P] [US1] Escribir `server/auth/guards.test.ts` (parte de `requireUser`): sin usuario lanza redirect 303 a `/login?redirectTo=<ruta y query codificadas>`; con `authUnavailable` lanza 503; con usuario devuelve `AuthUser`
- [x] T026 [P] [US1] Escribir `apps/portal/src/routes/logout/server.test.ts`: el módulo `+server.ts` exporta solo `POST` (sin `GET`, así SvelteKit responde 405 a un GET, decisión T38); `POST` sin sesión → 303 a `/login`; `POST` con sesión → la sesión deja de existir en D1, las cookies se borran (`Max-Age=0`) y 303 a `/login`

### Implementation for User Story 1

- [x] T027 [US1] Implementar `requestCode({ auth, db, email, ip, headers })`, `verifyCode({ auth, db, email, code, ip, headers })` y `signOut({ auth, headers })` en `server/auth/login.ts`: `normalizeEmail` y `emailSchema` de `@avances/core` (T008), `normalizeCode` (T010), llamada a `auth.api.sendVerificationOTP` (`type: 'sign-in'`) y `auth.api.signInEmailOTP` con `returnHeaders: true`, resultados tipados (`ok`, `invalid_email`, `invalid_code`, `rate_limited`) y cabeceras para copiar; sin límites todavía (llegan en US3); hasta que pase T024
- [x] T028 [US1] Implementar `requireUser(event)` en `server/auth/guards.ts` hasta que pase T025
- [x] T029 [US1] Agregar a `apps/portal/messages/es.json` los textos de `/login` (títulos y ayudas de los dos pasos, "Te enviamos un código a {email}", "revisa spam", "Pedir otro código", "Usar otro correo", botones, mensaje de correo inválido) y de "Cerrar sesión"
- [x] T030 [US1] Implementar `apps/portal/src/routes/login/+page.server.ts`: `load` redirige a `/` si hay sesión; actions `solicitar` y `verificar` que llaman a `login.ts` con `getAuthDeps()` de `apps/portal/src/lib/server/platform.ts`, `event.getClientAddress()` y `event.request.headers`, copian cookies con `applySetCookies` y redirigen con `safeRedirect(redirectTo)` (303)
- [x] T031 [US1] Implementar `apps/portal/src/routes/login/+page.svelte`: paso 1 (correo) y paso 2 (código con `autocomplete="one-time-code"`, `inputmode="numeric"`, correo y `redirectTo` en campos ocultos, "Pedir otro código" hacia `?/solicitar`, enlace "Usar otro correo"), funciona sin JavaScript, etiquetas y errores asociados a sus campos (`aria-describedby`), solo textos de Paraglide
- [x] T032 [US1] Implementar `apps/portal/src/routes/logout/+server.ts` con solo `POST` (`signOut`, borra cookies, 303 a `/login`; un GET responde 405, decisión T38) hasta que pase T026, y un formulario `method="POST" action="/logout"` reutilizable en `apps/portal/src/lib/components/LogoutButton.svelte`
- [x] T033 [US1] Verificar US1 a mano con `pnpm dev` (`specs/002-acceso/quickstart.md` §2, pasos 1 a 3 y 5), incluido el formulario con JavaScript desactivado y `GET /logout` → 405, y anotar el resultado para el handoff

**Checkpoint**: una persona invitada entra y sale.

---

## Phase 4: User Story 2 - Un correo no invitado no recibe nada y no se entera de que no existe (Priority: P1)

**Goal**: respuestas idénticas para correos invitados y no invitados; ningún correo ni usuario nuevo.

**Independent Test**: comparar resultados de `requestCode` y `verifyCode` para un correo invitado y uno
no invitado, y revisar buzón y tabla `user`.

### Tests for User Story 2

- [x] T034 [P] [US2] Escribir `server/auth/login-uninvited.integration.test.ts`: `requestCode` devuelve exactamente el mismo resultado para invitado y no invitado; el no invitado no genera correo ni fila en `user` ni en `verification`; `verifyCode` con cualquier código devuelve `invalid_code`, igual que un código incorrecto de un invitado; tras 4 intentos el no invitado sigue viendo `invalid_code`, igual que el invitado (T35)
- [x] T035 [P] [US2] Escribir `apps/portal/src/routes/login/page.server.test.ts`: las actions devuelven el mismo `status` y los mismos datos de formulario para invitado y no invitado en `solicitar` y en `verificar` (con el `env` falso de T004 llenado por `fillTestEnv`)

### Implementation for User Story 2

- [x] T036 [US2] Ajustar `server/auth/login.ts` y `apps/portal/src/routes/login/+page.server.ts` hasta que pasen T034 y T035: todo error de verificación (`INVALID_OTP`, `OTP_EXPIRED`, `TOO_MANY_ATTEMPTS`, usuario inexistente) se traduce a `invalid_code` con `fail(400)`; ningún registro ni rama de código distingue si el correo existe
- [x] T037 [US2] Agregar el mensaje único de código no válido a `apps/portal/messages/es.json` (explica mal escrito, vencido en 10 minutos o 3 intentos agotados, y ofrece pedir otro; T35) y mostrarlo en el paso 2 de `apps/portal/src/routes/login/+page.svelte`

**Checkpoint**: US1 y US2 pasan; el portal no revela qué correos están invitados.

---

## Phase 5: User Story 3 - Los códigos equivocados, vencidos o abusados no abren la puerta (Priority: P1)

**Goal**: un código sirve una vez, 10 minutos y 3 intentos; límites por IP y por correo (T30).

**Independent Test**: con un invitado, probar código incorrecto, vencido, usado, agotado, reemplazado,
y pedir y verificar en ráfaga; ninguno crea sesión.

### Tests for User Story 3

- [x] T038 [P] [US3] Escribir `server/auth/login-codes.integration.test.ts` (reloj con `vi.useFakeTimers({ toFake: ['Date'] })`): código vencido (10 minutos y 1 segundo) → `invalid_code`; código usado → `invalid_code`; 3 fallos y luego el correcto → `invalid_code`; pedir otro invalida el anterior; ninguno crea fila en `session`; en `verification` el valor guardado no contiene el código en claro (R3)
- [x] T039 [P] [US3] Escribir `server/auth/login-limits.integration.test.ts`: cuarta solicitud del mismo correo en una hora desde IPs distintas → `rate_limited` y sin correo, igual para un correo no invitado (T30); cuarta solicitud desde la misma IP en 60 s → `rate_limited`; sexta verificación desde la misma IP en 60 s → `rate_limited`; si la IP ya está rechazada no se consume el contador del correo (data-model.md · Claves de `rate_limit` del portal, orden IP → correo)

### Implementation for User Story 3

- [x] T040 [US3] Integrar `consumeRateLimit` y `emailRateKey` en `requestCode` y `verifyCode` de `server/auth/login.ts` (orden IP → correo, claves de data-model.md, secreto desde las dependencias) hasta que pasen T038 y T039
- [x] T041 [US3] Traducir `rate_limited` a `fail(429)` con el mensaje de espera en `apps/portal/src/routes/login/+page.server.ts`, y agregar ese mensaje a `apps/portal/messages/es.json` y a `apps/portal/src/routes/login/+page.svelte`

**Checkpoint**: US1 a US3 pasan; la entrada es segura contra adivinar y contra abuso.

---

## Phase 6: User Story 4 - Cada persona solo ve sus proyectos (Priority: P1)

**Goal**: `requireProjectMember` y `requireAdmin` con 404 idéntico; `/p/[slug]` mínima; página de
error propia.

**Independent Test**: con dos proyectos y un miembro de uno solo, pedir el ajeno y uno inexistente y
comparar; repetir como admin; quitar la membresía y volver a pedir.

### Tests for User Story 4

- [x] T042 [P] [US4] Escribir `server/auth/guards.integration.test.ts` (parte de `requireProjectMember` y `requireAdmin`): miembro ve su proyecto (`ProjectAccess` con nombre de cliente); el error de un proyecto ajeno y el de uno inexistente son idénticos (mismo `status` 404 y mismo `body`) y ninguno contiene el slug pedido; slug con formato inválido → el mismo 404 sin consultar; admin no miembro ve cualquiera existente y recibe 404 en uno inexistente; quitar la fila de `project_members` → 404 en la siguiente llamada; `requireAdmin` sin sesión redirige a `/login` y con sesión no admin lanza 404 (data-model.md · `user.is_admin`)
- [x] T043 [P] [US4] Escribir `apps/portal/src/routes/api-auth.test.ts`: `/api/auth/get-session` y `/api/auth/email-otp/send-verification-otp` no tienen ruta en el portal (no existe `src/routes/api/auth`, y `hooks.server.ts` no llama a `svelteKitHandler` ni a `auth.handler`) (T34)

### Implementation for User Story 4

- [x] T044 [US4] Implementar `findProjectAccess(db, user, slug)` en `apps/portal/src/lib/server/projects.ts` (una consulta: `projects` + `clients` + membresía del usuario; admin sin membresía)
- [x] T045 [US4] Implementar `requireAdmin(event)` y `requireProjectMember(event, slug)` en `server/auth/guards.ts` hasta que pase T042; el `error(404)` lleva un mensaje fijo que no incluye el slug
- [x] T046 [US4] Implementar `apps/portal/src/routes/+error.svelte`: título y texto según `page.status` (404 "no encontrado", 503 "servicio no disponible, intenta en un momento" y uno genérico para lo demás), con enlace a `/`; nunca muestra `page.error.message`, la URL ni el slug; agregar esos textos de Paraglide a `apps/portal/messages/es.json`
- [x] T047 [US4] Implementar `apps/portal/src/routes/p/[slug]/+page.server.ts` (`requireProjectMember`) y `+page.svelte` con nombre del proyecto, nombre del cliente, botón "Cerrar sesión" y un texto de Paraglide que indique que la vista completa llega pronto; agregar esos mensajes a `apps/portal/messages/es.json` (004 reemplaza la página)
- [x] T048 [US4] Verificar a mano con `pnpm dev` (`specs/002-acceso/quickstart.md` §2, pasos 4, 5, 9 y 10): el HTML del 404 de un proyecto ajeno y el de uno inexistente son iguales salvo el nonce de CSP y no muestran el slug, `/api/auth/*` en 404, y cabeceras de §11 en la página protegida, en el 404, en el 303 a `/login` y en el 405 de `GET /logout`

**Checkpoint**: aislamiento comprobado; 004 y 005 tienen sus guards.

---

## Phase 7: User Story 5 - Al entrar, cada persona llega a lo suyo (Priority: P2)

**Goal**: `/` redirige al proyecto único, lista varios, explica cuando no hay ninguno; admin ve todos.

**Independent Test**: con usuarios de 0, 1 y 2 proyectos y un admin, abrir `/` con sesión y revisar a
dónde llega cada uno.

### Tests for User Story 5

- [x] T049 [P] [US5] Escribir `apps/portal/src/lib/server/projects.integration.test.ts`: `listProjectsForUser` devuelve los proyectos del miembro ordenados por nombre, ninguno a quien no es miembro, y todos los del portal a un admin ordenados por cliente y nombre (T32)
- [x] T050 [P] [US5] Reemplazar `apps/portal/src/routes/page.server.test.ts` de 001: el `load` de `/` sin sesión redirige a `/login`; con 1 proyecto redirige con 303 a `/p/<slug>`; con 0 o varios devuelve la lista; admin con un solo proyecto en el portal también redirige

### Implementation for User Story 5

- [x] T051 [US5] Implementar `listProjectsForUser(db, user)` en `apps/portal/src/lib/server/projects.ts` hasta que pase T049
- [x] T052 [US5] Reemplazar `apps/portal/src/routes/+page.server.ts` y `+page.svelte` (FR-018, FR-024): `requireUser`, lista con nombre y cliente o mensaje de "todavía no tienes proyectos; pide acceso a quien te invitó", botón "Cerrar sesión"; quitar `status_ok` y `version` de `apps/portal/messages/es.json` y agregar los textos nuevos

**Checkpoint**: la llegada al portal funciona para los cuatro tipos de persona.

---

## Phase 8: User Story 6 - Invitar a una persona a un proyecto (Priority: P2)

**Goal**: `inviteMember` idempotente y atómico, con aviso por correo solo en membresías nuevas (T31).

**Independent Test**: invitar un correo nuevo y uno existente a `demo`, repetir, provocar un fallo de
envío, y entrar con el correo nuevo.

### Tests for User Story 6

- [x] T053 [P] [US6] Escribir `apps/portal/src/lib/server/members/invite.integration.test.ts`: correo nuevo → usuario y membresía creados (`userCreated: true`), `project_members.created_at` lleno, `notified: true` y un aviso en el buzón; correo existente en otro proyecto → `userCreated: false`, sin usuario duplicado, membresía nueva y aviso; repetir → `membershipCreated: false`, `notified: false` y sin aviso; proyecto inexistente o correo inválido → `InviteError` con su `code` y ninguna fila nueva; envío que falla → membresía creada y `notified: false`; el invitado nuevo pide código y entra (data-model.md · Fila de `user` creada por `inviteMember`: `user.id`, `user.name`, `user.email`, `user.email_verified`, `user.is_admin`; Fila de `project_members`; Resultado de `inviteMember`)

### Implementation for User Story 6

- [x] T054 [US6] Implementar `inviteMember({ db, sendEmail, origin }, projectSlug, email)` e `InviteError` en `apps/portal/src/lib/server/members/invite.ts` (research R4): correo con `normalizeEmail` y `emailSchema` de `@avances/core`; un solo `db.batch()` con `INSERT ... ON CONFLICT(email) DO NOTHING RETURNING id` en `user` (devuelve fila solo si lo creó: `userCreated`), `INSERT INTO project_members (project_id, user_id, created_at) SELECT ... ON CONFLICT DO NOTHING RETURNING` con `created_at` fijado por el código (la columna es `NOT NULL` sin valor por defecto) y un `SELECT id` del usuario por correo para `userId`; aviso con `inviteEmail` y enlace `${origin}/login` solo si la membresía es nueva; error de envío atrapado y registrado sin el correo completo; hasta que pase T053 (data-model.md · Fila de `user` creada por `inviteMember`, Fila de `project_members`, Resultado de `inviteMember`)

**Checkpoint**: todas las historias completas; 005 puede exponer `inviteMember`.

---

## Phase 9: Polish & Cross-Cutting Concerns

- [x] T055 [P] Revisar que ningún componente de `apps/portal/src/routes/` (incluido `+error.svelte`) ni `apps/portal/src/lib/components/` tiene texto fijo fuera de Paraglide y que `/login`, `/`, `/p/[slug]` y la página de error se navegan con teclado con foco visible y contraste AA a 360 px
- [x] T056 [P] Buscar en `apps/portal/src/` cualquier `console.*` que pueda imprimir un código, un token o un cuerpo de correo, y quitarlo (FR-011)
- [x] T057 Correr `pnpm check`, `pnpm test` y `pnpm lint` desde la raíz y el quickstart completo (§1 a §3) con `pnpm dev`; corregir lo que no coincida en `specs/002-acceso/quickstart.md`
- [x] T058 Cerrar los riesgos de la tabla "Riesgos y cómo cerrarlos" de `specs/002-acceso/plan.md` que se puedan comprobar en local (`formCsrfMiddleware` desde `auth.api`, `getPlatformProxy` con los plugins y en paralelo, adaptador Drizzle en Node) y, si algún contrato cambió, actualizar `docs/contexto/especificacion-tecnica.md` en el mismo PR
- [x] T059 Escribir `docs/handoff/002-acceso.md` desde `docs/handoff/_plantilla.md`: cómo se crean usuarios con registro deshabilitado (research R4, pedido por `docs/plan/specs-v1.md`), firmas de guards, `getAuthDeps()` e `inviteMember` para 004 y 005, decisiones T30 a T38, acuerdo A1 a A5 con 003 (si 002 hizo merge segundo, qué choques resolvió), riesgos abiertos y aceptados (SC-006 en producción, nombre visible con "·", bloqueo de un correo por terceros, diferencias de tiempo aceptadas, `getPlatformProxy` con plugins), una nota sobre CSRF en dev y preview (`pnpm dev` no revisa el origen; `pnpm preview` rechaza los formularios con 403 porque `paths.origin` es el de producción, fijado por T023) y la verificación pendiente del dueño tras el merge (quickstart §4)
- [x] T060 Actualizar `docs/ESTADO.md` (002 en revisión con el conteo de tareas y una línea en la bitácora)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: sin dependencias.
- **Foundational (Phase 2)**: depende de Setup; bloquea todas las historias. Dentro de la fase, T005
  va primero entre las pruebas de integración (cierra el riesgo de `getPlatformProxy` con plugins);
  T006 depende de T004 y T005; T011 depende de T005.
- **US1 (Phase 3)**: depende de Foundational.
- **US2 (Phase 4)** y **US3 (Phase 5)**: dependen de US1 (`login.ts` y `/login`); independientes entre
  sí salvo que ambas tocan `login.ts`, `+page.server.ts`, `+page.svelte` y `es.json` (hacerlas en
  serie o resolver el orden de edición).
- **US4 (Phase 6)**: depende de T028 (`requireUser`); independiente de US2 y US3.
- **US5 (Phase 7)**: depende de US4 (`projects.ts` y la ruta `/p/[slug]` de destino).
- **US6 (Phase 8)**: depende solo de Foundational (correo, validación de core y base de pruebas); su
  último escenario (entrar con el correo invitado) usa US1.
- **Polish (Phase 9)**: depende de todas las historias.

### Within Each User Story

- Las pruebas se escriben antes que la implementación y deben fallar primero.
- `es.json` es compartido: cada tarea agrega solo sus claves.
- Cualquier cambio a `wrangler.jsonc` (no se espera ninguno) exige regenerar `worker-configuration.d.ts`.

### Coordinación con 003

- `server/testing/d1.ts` (T005) y `server/testing/cloudflare-workers.ts` (T004) tienen la misma
  interfaz en 002 y 003 (A1, A2); quien haga merge segundo conserva una sola versión.
- `zod` 4.6.7 en `packages/core/package.json` (T002) lo agregan los dos specs con la misma versión
  (A3).
- Quien haga merge segundo resuelve los choques en `docs/ESTADO.md`, `docs/contexto/decisiones.md`,
  la cabecera de `docs/contexto/especificacion-tecnica.md` y `pnpm-lock.yaml` (`pnpm install`), y lo
  anota en su handoff (A5).

### Parallel Opportunities

- Phase 2: T004, T005, T007, T009, T014, T019, T021 y T023 en paralelo (archivos distintos). T011 no:
  depende de T005.
- Tras US1: US4 y US6 en paralelo con US2/US3.
- Dentro de cada historia, sus pruebas marcadas [P] en paralelo.
- Polish: T055 y T056 en paralelo.

## Parallel Example: Phase 2

```text
T004 módulo falso de cloudflare:workers y buzón   (server/testing/cloudflare-workers.ts, mailbox.ts)
T005 arnés de D1 de pruebas                       (server/testing/d1.ts)
T007 pruebas de correo en core                    (packages/core/src/email.test.ts)
T009 pruebas de normalización                     (server/auth/normalize.test.ts)
T014 pruebas de plantillas de correo              (server/email/templates.test.ts)
T019 applySetCookies y su prueba                  (server/auth/cookies.ts)
T021 pruebas del hook                             (server/auth/hook.test.ts)
T023 prueba de paths.origin                       (apps/portal/src/paths-origin.test.ts)
```

## Implementation Strategy

### MVP First

1. Phase 1 y Phase 2 (T005 primero entre las pruebas de integración).
2. Phase 3 (US1): una persona invitada entra y sale.
3. **Validar** US1 (T033) antes de seguir.

### Incremental Delivery

1. US1 → US2 → US3 (la entrada completa y segura) → US4 (aislamiento) → US5 → US6 → Polish.
2. Un commit por tarea o grupo pequeño de tareas, con su checkbox marcado en el mismo commit.
3. Sin migraciones, sin migraciones remotas y sin deploy en ningún paso.
