# Research · 002-acceso

Fecha: 2026-12-08. Todo lo que dice "verificado" se leyó en el código instalado en `node_modules`
(después de `pnpm install --frozen-lockfile` sobre `main` con 001 integrado), no en la memoria ni en
blogs. Versiones: `better-auth` 1.7.30 (`@better-auth/core` 1.7.30, `better-call` 1.4.6),
`@sveltejs/kit` 3.5.0, `@sveltejs/adapter-cloudflare` 9.0.1, `wrangler` 4.171.1 (miniflare
5.20261201.0-beta), `@inlang/paraglide-js` 3.5.0, `drizzle-orm` 0.45.4.

## R1 · Dónde aplica Better Auth sus límites de frecuencia

- **Hallazgo (verificado)**: el limitador de Better Auth vive en `onRequest` del router HTTP
  (`better-auth/dist/api/index.mjs` → `onRequestRateLimit`). Solo corre cuando una petición entra por
  `auth.handler(request)` (las rutas `/api/auth/*`). Las llamadas desde el servidor con
  `auth.api.sendVerificationOTP(...)` o `auth.api.signInEmailOTP(...)` **no** pasan por él.
- La clave es siempre `IP|ruta` (`createRateLimitKey`); `customRules` solo cambia `window` y `max`, no
  la clave. No hay forma de limitar por correo con la configuración de la librería.
- La IP sale de `x-forwarded-for` por defecto (`DEFAULT_IP_HEADERS`); en Cloudflare la IP confiable es
  `cf-connecting-ip` (adapter-cloudflare 9 la usa en `event.getClientAddress()`, verificado en
  `files/worker.js`).
- Reglas por defecto del plugin `emailOTP`: 3 por 60 s por IP en `/email-otp/send-verification-otp` y
  en `/sign-in/email-otp`.
- **Decision**: el login va por **form actions** de SvelteKit que llaman a `auth.api.*` en el
  servidor, y **no se monta el handler HTTP de Better Auth** (`/api/auth/*` responde 404). Los límites
  los aplica el portal antes de llamar a la librería, con un limitador propio sobre la misma tabla
  `rate_limit` (D1) y el mismo algoritmo atómico que usa Better Auth (`UPDATE ... WHERE count < max`):
  - `ip:<ip>|send-otp`: 3 por 60 s (igual que la regla por defecto de la librería).
  - `email:<HMAC-SHA256 del correo con BETTER_AUTH_SECRET>|send-otp`: 3 por 3600 s (decisión T30).
    El correo va como HMAC para no guardar correos no invitados en claro ni dejar que se recuperen con
    una lista de correos conocidos (un SHA-256 simple sí lo permitiría; decisión T37).
  - `ip:<ip>|verify-otp`: 5 por 60 s (un poco más que la regla de la librería, porque los 3 intentos
    por código ya los cuenta la verificación misma, R3).
  Las claves llevan el prefijo `avances:` para no chocar con las de Better Auth.
- **Rationale**: (1) Si el handler estuviera montado, cualquiera podría llamar a
  `/api/auth/email-otp/send-verification-otp` directamente y saltarse el tope por correo de T30.
  (2) El portal no necesita ninguna ruta HTTP de la librería: la sesión se lee con
  `auth.api.getSession`, y entrar y salir son form actions. (3) Form actions funcionan sin JavaScript
  (FR-007) y quedan protegidas por la revisión de origen de SvelteKit (`paths.origin`, §9).
- **Alternatives considered**: montar el handler y llamar a la API desde el navegador (necesita
  JavaScript y deja el tope por correo saltable); montar el handler con `disabledPaths` para las rutas
  de OTP (misma superficie, más configuración que mantener); `auth.handler(new Request(...))` desde la
  action para heredar el limitador (frágil: hay que fabricar cabeceras y leer respuestas JSON).
- **Contrato**: cambia §5.3 y §7 de la especificación técnica. Decisión T34.

## R2 · Qué hace `send-verification-otp` con un correo no invitado

- **Verificado** (`plugins/email-otp/routes.mjs`, `sendVerificationOTP`): normaliza con
  `toLowerCase()` (no recorta espacios), genera y guarda un código, busca al usuario; si no existe y
  `disableSignUp` es `true`, **borra el código y responde `{ success: true }` sin llamar a
  `sendVerificationOTP`**. Si existe, llama al envío con `ctx.context.runInBackgroundOrAwait(...)` y
  responde lo mismo.
- **Decision**: el portal recorta espacios y pasa a minúsculas antes de llamar (FR-006). La respuesta
  al navegador es la misma en los dos casos. El envío no bloquea: `advanced.backgroundTasks.handler =
  waitUntil` de `cloudflare:workers` (la opción existe y su documentación pone ese ejemplo, verificado
  en `@better-auth/core/dist/types/init-options.d.mts`).
- **Riesgo residual aceptado**: para un correo no invitado la librería hace una escritura y un borrado
  en D1; para uno invitado, una escritura y el envío en segundo plano. La diferencia de tiempo es de
  una consulta a D1. **Mitigado en la implementación** (revisión 2026-12-08): la llamada a
  `sendVerificationOTP` va entera en segundo plano (`waitUntil`) y la respuesta no la espera.
- **Riesgo residual aceptado (verificación)**: un invitado con código erróneo cuesta una escritura más
  (la librería suma el intento en `verification`) que un no invitado, que no tiene código guardado.
  **Mitigado en la implementación**: toda verificación fallida tarda al menos 300 ms desde que
  empieza; el límite por IP de verificaciones sigue frenando las mediciones repetidas.

## R3 · Intentos, vencimiento y la fuga por mensajes de error

- **Verificado** (`atomicVerifyOTP`): `allowedAttempts` por defecto 3; tras 3 fallos, el cuarto intento
  responde `TOO_MANY_ATTEMPTS` aunque el código sea correcto. Un código vencido responde
  `OTP_EXPIRED`. Pedir otro código borra el anterior (`issueOTP` llama a
  `deleteVerificationByIdentifier`), así que solo vale el último. El código se compara en tiempo
  constante.
- **Hallazgo**: para un correo **no invitado** no hay código guardado (R2), así que **siempre** responde
  `INVALID_OTP`: nunca `OTP_EXPIRED` ni `TOO_MANY_ATTEMPTS`. Si la pantalla mostrara mensajes distintos
  para "vencido" o "agotado", bastaría con pedir un código y fallar 4 veces para saber si un correo es
  cliente de Astel. Eso contradice FR-003 (respuesta idéntica).
- **Decision**: la pantalla muestra **un solo mensaje** para código incorrecto, vencido, usado o
  agotado: "El código no es válido. Puede estar mal escrito, haber vencido (dura 10 minutos) o haber
  agotado sus 3 intentos. Revísalo o pide uno nuevo." Mismo código de estado (400) en los tres casos.
  Se corrige FR-008 y la US3 del spec (aclaración del orquestador en el spec, decisión T35).
- **Decision**: `storeOTP: 'hashed'` en `emailOTP`, para que la tabla `verification` no guarde el
  código en claro. Con `hashed` no se puede reutilizar ni leer el código (no hace falta: cada
  solicitud emite uno nuevo y las pruebas leen el código del correo simulado).
- **Alternatives considered**: contador propio de intentos para correos no invitados que imite a la
  librería (mucho código para un mensaje); mostrar los mensajes distintos y aceptar la fuga (rompe la
  regla de producto 5).

## R4 · Crear usuarios con registro cerrado (pedido por `docs/plan/specs-v1.md`)

- **Verificado** (`plugins/admin/routes.mjs`, `createUser`): desde el servidor sin cabeceras no exige
  sesión; pero el plugin `admin` agrega columnas `role`, `banned`, `banReason`, `banExpires` a `user` e
  `impersonatedBy` a `session`, y su modelo de roles (`role = 'admin'`) duplica a `is_admin`.
- **Verificado** (`signInEmailOTP`): con `disableSignUp`, un correo sin usuario nunca crea fila; un
  usuario con `emailVerified = false` pasa por `revokeUnprovenAccountAccess` (borra cuentas y sesiones
  previas a la prueba, que un invitado no tiene, y pone `emailVerified = true`) y entra.
- **Decision**: no se adopta el plugin `admin`. `inviteMember` inserta con Drizzle en un solo
  `db.batch()`: `user` (`id = newId()`, `name = ''`, `email` normalizado, `email_verified = false`,
  `is_admin = false`) con `ON CONFLICT(email) DO NOTHING`, y `project_members` con
  `INSERT ... SELECT` desde `user` por correo y `ON CONFLICT DO NOTHING RETURNING`. Así la operación
  es atómica, idempotente y no necesita una instancia de Better Auth (005 la llama desde
  `/api/admin` con solo `db`).
- **Rationale**: evita una migración y un segundo modelo de roles; la forma de la fila es la misma que
  crearía la librería. Esto va al handoff de 002 como pide §7.

## R5 · Sesión, cookies y `locals`

- **Verificado**: `session.expiresIn` y `session.updateAge` existen (segundos). `getSession` renueva
  la sesión cuando pasó `updateAge` y devuelve la cookie nueva en las cabeceras de respuesta.
  `auth.api.*` acepta `returnHeaders: true` (`better-call` 1.4.6, `endpoint.d.mts`) y devuelve
  `{ headers, response }`.
- **Decision**: `expiresIn: 60 * 60 * 24 * 30`, `updateAge: 60 * 60 * 24`. Un hook `handleAuth` llama
  a `auth.api.getSession({ headers, returnHeaders: true })` en cada petición, copia los `Set-Cookie` a
  `event.cookies` con un helper propio (`applySetCookies`) y llena `locals.user` y `locals.session`.
  Las actions de entrar y salir usan el mismo helper.
- **Alternatives considered**: el plugin `sveltekitCookies` de `better-auth/svelte-kit` (usa
  `getRequestEvent` de `$app/server`; no se puede poner en `options.ts` porque el CLI de Better Auth
  carga ese archivo, y es más difícil de probar fuera de SvelteKit); `cookieCache` (ahorra una
  consulta por petición, pero un miembro quitado o una sesión revocada seguirían valiendo hasta que
  venza la caché).
- **Cookies**: `useSecureCookies` se deduce de `baseURL`. Con `baseURL = env.PUBLIC_ORIGIN`, en
  producción las cookies salen `Secure`, `HttpOnly`, `SameSite=Lax` (valores por defecto de la
  librería). La prueba de US1 usa `baseURL` https y exige `Secure`. En local, `.dev.vars` sobreescribe `PUBLIC_ORIGIN=http://localhost:5173` para que el
  navegador acepte la cookie sin HTTPS.
- **IP en la sesión**: `advanced.ipAddress.ipAddressHeaders = ['cf-connecting-ip']`, para que la
  columna `session.ip_address` no quede vacía.

## R6 · Errores en el hook de autenticación (nota del handoff de 001)

- **Hallazgo (handoff 001)**: una excepción lanzada en un hook antes de `resolve` sale como 500 sin las
  cabeceras de §11, porque no vuelve por `handleSecurityHeaders`.
- **Decision**: `handleAuth` nunca lanza. Si leer la sesión falla (D1 caída, secreto ausente), registra
  el error (sin datos de la persona), deja `locals.user = null` y `locals.authUnavailable = true`, y
  llama a `resolve`. Los guards, al ver `authUnavailable`, lanzan `error(503)` desde dentro de la ruta,
  así que la página de error sí pasa por los hooks y lleva las cabeceras. Se agrega una prueba.
- `sequence(handleSecurityHeaders, handleParaglide, handleAuth)`: las cabeceras siguen primero.

## R7 · Correo con el binding `EMAIL`

- **Verificado** (`worker-configuration.d.ts`): `SendEmail.send()` acepta un objeto
  `{ from: string | { name, email }, to, subject, text?, html?, headers? }` además de `EmailMessage`
  con MIME crudo. **Verificado en local** con `getPlatformProxy` de wrangler 4.171.1: el binding acepta
  ese objeto y miniflare lo registra en local sin enviarlo (`send_email.worker.js` formatea el
  mensaje y lo guarda en un archivo temporal).
- **Decision**: el portal usa la forma de objeto, con `from: { name: m.portal_name(), email:
  env.MAIL_FROM }`. Las plantillas son funciones puras `otpEmail({ code })` e `inviteEmail({ project,
  client, loginUrl })` que devuelven `{ subject, text, html }` con textos de Paraglide; todo valor
  insertado en el HTML se escapa. El envío se hace con una función `sendEmail(message)` que recibe el
  binding; en las pruebas se sustituye por un buzón en memoria.
- **No se registra el código** en ningún `console.*` del portal (FR-011). En local, miniflare muestra
  el correo; eso es del entorno de desarrollo, no del código del portal.
- **Riesgo sin confirmar**: entrega real (SPF, DKIM, que no caiga en spam) solo se puede ver en
  producción tras el merge (SC-006). Si Cloudflare rechaza el nombre visible con "·" en `from`, usar
  `Avances Astel` y anotarlo en el handoff.

## R8 · Pruebas de integración contra D1

- **Verificado**: `getPlatformProxy({ configPath: './wrangler.jsonc', persist: false,
  remoteBindings: false })` de wrangler 4.171.1 levanta una D1 local en memoria desde Node en ~1 s,
  sin red ni credenciales; `batch` con `ON CONFLICT DO NOTHING RETURNING` funciona.
- **Decision** (acuerdo A1 con 003): un arnés de pruebas compartido,
  `src/lib/server/testing/d1.ts`, exporta `createTestD1(): Promise<{ db: D1Database; dispose() }>`:
  crea el proxy con `getPlatformProxy({ persist: false, remoteBindings: false })`, aplica los
  archivos de `migrations/` partiendo por `--> statement-breakpoint` y devuelve la D1. No lleva datos
  de prueba: los de 002 van en `testing/access-fixtures.ts`. Cada archivo de prueba usa su propia base
  y la cierra con `dispose()`. Better Auth corre en Node dentro de Vitest con esa D1; el correo es un
  buzón en memoria con la forma de `SendEmail`; `waitUntil` guarda las promesas para esperarlas.
- **Reloj**: `vi.useFakeTimers({ toFake: ['Date'] })` y `vi.setSystemTime` para los casos de 10
  minutos, la ventana de los límites y 29/31 días (Better Auth compara con `new Date()` en el proceso
  de Node). Solo se falsifica `Date`: con los temporizadores falsos el proxy de wrangler se cuelga.
- **Sesión de 29 y 31 días**: `getSession` renueva la sesión cuando pasó `updateAge` (1 día), así que
  consultar una sesión el día 29 la extiende. La prueba crea dos sesiones el mismo día: una se consulta
  solo el día 29 (válida) y otra solo el día 31 (vencida).
- **Riesgo**: el proyecto `server` de Vitest extiende `vite.config.ts` y carga los plugins de
  SvelteKit y Cloudflare. Si `getPlatformProxy` falla con ellos, las pruebas de integración van en un
  proyecto de Vitest sin plugins (con el mismo alias). La prueba del arnés es la primera en correr.
- **Rationale**: es el mismo motor de D1 que en producción, sin dependencias nuevas; `node:sqlite`
  (usado en 001 para el esquema) no tiene adaptador de Drizzle en 0.45.
- **Alternatives considered**: `@cloudflare/vitest-pool-workers` (dependencia nueva y cambio del
  runner de pruebas del portal); Playwright (el plan de specs lo reserva para 004).
- `cloudflare:workers` no existe en Node: el código de dominio recibe sus dependencias (`db`,
  `sendEmail`, `waitUntil`, `origin`, `secret`) como parámetros, y solo `src/lib/server/platform.ts`
  (`getAuthDeps()`), las rutas y `hooks.server.ts` importan `cloudflare:workers`. En Vitest (acuerdo
  A2), un alias en el bloque `test` del proyecto `server` (no en dev ni en build) apunta
  `cloudflare:workers` a `testing/cloudflare-workers.ts`, que exporta un `env` mutable que cada prueba
  llena (D1 del arnés, buzón como `EMAIL`, `BETTER_AUTH_SECRET`, `PUBLIC_ORIGIN`, `MAIL_FROM`) y un
  `waitUntil` que guarda las promesas. No se usa `vi.mock('cloudflare:workers')`.

## R9 · SvelteKit 3.5: form actions, redirecciones y CSRF

- **Verificado**: `getRequestEvent()` existe desde 2.20 y en 3.5 funciona en hooks, `load` y actions
  (`types/index.d.ts`). `redirect`, `error` y `fail` de `@sveltejs/kit` siguen igual.
- **Decision**: los guards reciben el `RequestEvent` como parámetro (`requireUser(event)`), no lo leen
  con `getRequestEvent()`: son más fáciles de probar y no dependen de `AsyncLocalStorage`.
- **CSRF**: SvelteKit rechaza form actions cuyo `Origin` no coincide con `paths.origin`
  (`https://avances.astel.mx`, fijo en `vite.config.ts`). En `pnpm dev` no se revisa. **Riesgo
  conocido (handoff 001)**: en `pnpm preview` (localhost:4173) los formularios fallarían con 403; para
  probar el login en local se usa `pnpm dev`. No se cambia en 002; una prueba (`paths-origin.test.ts`)
  fija que `paths.origin` es el de producción y coincide con `vars.PUBLIC_ORIGIN`, y el handoff explica
  el comportamiento en dev y en preview.
- **`/logout`** (decisión T38): `routes/logout/+server.ts` con solo `POST`. SvelteKit responde 405 a
  un método no exportado; la revisión de origen se aplica a todo POST de formulario, también en
  `+server.ts`, así que el formulario "Cerrar sesión" queda protegido. Un GET que cerrara sesión se
  podría disparar desde otro sitio (imagen, enlace precargado).
- **Redirección después de entrar** (FR-015): `redirectTo` solo se acepta si empieza con `/`, no con
  `//` ni `/\`, no contiene esquema, caracteres de control ni `\` (en crudo o `%5C`); si no, `/`.

## R10 · Paraglide 3.5

- **Decision**: todos los textos en `messages/es.json` (pantallas y correos), con parámetros
  (`{code}`, `{project}`, `{client}`, `{minutes}`). El nombre del portal es un mensaje
  (`portal_name` = "Avances · Astel", decisión T33). Los correos se arman en el servidor dentro de la
  petición, donde `paraglideMiddleware` ya fijó el idioma (`es`).
- **Riesgo bajo**: las plantillas se prueban como funciones puras; si fuera del middleware el idioma
  no estuviera fijado, se pasa `{ locale: 'es' }` a cada mensaje.
