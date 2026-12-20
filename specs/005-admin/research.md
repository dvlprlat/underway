# Research · 005-admin

Fase 0 del plan. Todo lo marcado "verificado" se comprobó el 2026-12-09 leyendo el código instalado en
`node_modules` del worktree (tras `pnpm install --frozen-lockfile`, lockfile sin cambios), no de
memoria. Lo que no se pudo comprobar aquí queda como riesgo en `plan.md`.

## R1 · Versiones instaladas

| Paquete | Versión | Dónde |
|---|---|---|
| `@sveltejs/kit` | 3.5.0 | portal |
| `@sveltejs/adapter-cloudflare` | 9.0.1 | portal |
| `better-auth` / `@better-auth/drizzle-adapter` | 1.7.30 | portal |
| `drizzle-orm` | 0.45.4 | portal |
| `wrangler` | 4.171.1 | portal |
| `@inlang/paraglide-js` | 3.5.0 | portal |
| `vitest` | 5.1.2 | los tres paquetes |
| `zod` | 4.6.7 | core |
| `esbuild` | 0.28.2 | cli (dev) |
| Node | 24 (`.node-version`), pnpm 12.26.0 | raíz |

005 no agrega dependencias ni migraciones.

## R2 · La protección CSRF de SvelteKit 3.5 bloquea peticiones sin `Content-Type` (hallazgo)

**Verificado** en `@sveltejs/kit/src/runtime/server/csrf.js` y `respond.js`: fuera de `vite dev`,
SvelteKit responde `403 Cross-site <MÉTODO> form submissions are forbidden` a todo `POST`, `PUT`,
`PATCH` o `DELETE` cuyo `Origin` no sea el propio **y** que un navegador pudiera mandar sin preflight
(`can_skip_preflight`): eso incluye las peticiones **sin cabecera `Content-Type`**, además de los tres
tipos de formulario y `text/ping`. Aplica también a los `+server.ts`, no solo a los form actions.
`fetch` de Node no manda `Origin`, así que un `DELETE /api/admin/tokens/:id` o un
`POST /projects/:slug/tokens` sin cuerpo saldría con 403 en producción y nunca llegaría al portal.

- **Decisión**: el CLI manda **siempre** `content-type: application/json` y un cuerpo JSON (`{}` si la
  operación no lleva datos) en todo método que no sea `GET`. Con `application/json`
  `can_skip_preflight` es falso y la petición pasa. La API acepta cuerpo vacío o `{}` donde no espera
  datos.
- **Por qué no se nota en pruebas**: la comprobación está dentro de `if (!__SVELTEKIT_DEV__)`, así que
  `pnpm dev` y las pruebas que llaman al servicio directo no la ejercen. Se cubre con (a) una prueba
  del CLI que exige esa cabecera y cuerpo en toda petición no `GET`, y (b) una verificación manual con
  `pnpm build && pnpm preview` (que usa `paths.origin` de producción, así que la comprobación sí corre;
  ver quickstart §3).
- **Descartado**: `csrf.trustedOrigins: ['*']` (apaga la protección de los formularios de `/login`);
  mandar `Origin: https://avances.astel.mx` desde el CLI (funciona, pero finge ser el navegador y se
  rompe si cambia el origen).

## R3 · Una sola ruta para toda la API: `routes/api/admin/[...path]/+server.ts`

- **Decisión**: un único `+server.ts` con parámetro rest que exporta `fallback` (todos los métodos) y
  delega en `handleAdminRequest(deps, request)` de `#lib/server/admin/api.ts`. Ese despachador: (1)
  valida la llave, (2) enruta por método y segmentos, (3) lee y valida el cuerpo, (4) llama al
  servicio y (5) arma la respuesta JSON.
- **Por qué**: la llave se revisa en un solo lugar antes de enrutar, así que ninguna ruta puede
  olvidarla y un pedido sin llave a una ruta que no existe responde igual que a una que sí (FR-002).
  El despachador es una función pura sobre `Request`, así que la prueba de punta a punta conecta el
  `fetch` del CLI con él, igual que 003 hizo con `handleIngest` (`ingest/branches.test.ts`).
- **Verificado**: `fallback` se usa cuando el módulo no exporta el método (`runtime/server/endpoint.js`,
  `mod[method] || mod.fallback`); el parámetro rest acepta vacío (`/api/admin`), y los parámetros se
  decodifican con `decodeURIComponent` (`utils/routing.js`), así que `ana%2Bx%40ejemplo.com` llega como
  `ana+x@ejemplo.com`. El despachador usa `new URL(request.url).pathname` y decodifica cada segmento él
  mismo, para no depender de cómo SvelteKit parte el parámetro rest.
- **Descartado**: un `+server.ts` por recurso (diez archivos, la llave en cada uno).

## R4 · Comparación de la llave en tiempo constante, portable

- **Decisión**: `isAdminAuthorized(request, adminToken)` toma `Authorization: Bearer <valor>`, calcula
  SHA-256 del valor recibido y de `ADMIN_TOKEN` con Web Crypto y compara los dos resúmenes de 32 bytes
  con un bucle XOR sin salida temprana. `ADMIN_TOKEN` ausente, vacío o con solo espacios → siempre
  `false`. El valor recibido nunca se registra.
- **Por qué**: comparar los resúmenes iguala el largo (no se filtra el largo de la llave) y el bucle no
  depende de dónde difieren. **Verificado**: `crypto.subtle.timingSafeEqual` existe en los tipos de
  Workers (`worker-configuration.d.ts`), pero no en Node, donde corren las pruebas; el bucle propio
  funciona en los dos sin `nodejs_compat`.
- **Descartado**: `===` (sale en el primer carácter distinto), `timingSafeEqual` de Workers con
  respaldo en pruebas (dos caminos de código).

## R5 · Mensajes de error con Paraglide; el CLI los imprime

- **Decisión**: cada código de error de la API tiene su mensaje en `apps/portal/messages/es.json`
  (prefijo `admin_error_`), y la respuesta lleva `message` desde Paraglide. `InviteError.code`
  (`project_not_found`, `invalid_email`) se traduce a los mismos códigos de la API (nota del handoff de
  002). El CLI no tiene Paraglide: imprime el `message` del portal y escribe sus propios textos (uso,
  red, resúmenes) en español, como ya hace `push`.
- **Por qué**: el lector es una persona (el administrador), y 007 mostrará los mismos mensajes en la
  página `/admin`. La ingesta (003) no usa Paraglide porque su lector es un log de GitHub Actions.
- **Verificado**: `paraglideMiddleware` envuelve todas las peticiones en `hooks.server.ts`, incluidas
  las de `/api/admin`; con un solo idioma (`es`), llamar `m.*()` fuera del middleware (pruebas) da el
  texto base.

## R6 · Esquemas compartidos en `packages/core/src/admin.ts`

- **Decisión**: core exporta los esquemas zod de los cuerpos (`createClientBodySchema`,
  `renameBodySchema`, `createProjectBodySchema`, `updateProjectBodySchema`, `memberBodySchema`), el
  esquema del nombre (`displayNameSchema`: recorta espacios, 1 a 120 caracteres), `clientSlugSchema`
  (= `projectSlugSchema`: mismo formato, máx. 64), `PROJECT_STATUS_VALUES` y los tipos de las
  respuestas (`AdminClient`, `AdminProject`, `AdminMember`, `AdminToken`, ...). El CLI valida sus
  opciones con los mismos esquemas antes de llamar (error de uso sin red) y el portal valida los
  cuerpos con ellos (`400 invalid_body`, `detail` con `formatIssues`).
- **Por qué**: AGENTS.md y la constitución VI: toda entrada externa se valida con esquemas de core, y
  CLI y portal no deben discrepar sobre qué es un slug válido.

## R7 · Escrituras atómicas e idempotentes con Drizzle sobre D1

- **Decisión**: el mismo patrón que `inviteMember`: `insert ... onConflictDoNothing().returning()` para
  saber si se creó algo, `update ... where <condición de cambio> ... returning()` para saber si
  cambió, y `db.batch([...])` cuando hay más de una sentencia. Sin leer-y-luego-escribir donde una sola
  sentencia condicional basta.
  - Crear cliente o proyecto: `insert ... onConflictDoNothing({ target: slug }).returning()`; vacío →
    `409`.
  - Dar admin: `batch([insert user (is_admin = 1) onConflictDoNothing returning, update user set
    is_admin = 1 where email = ? and is_admin = 0 returning])`.
  - Quitar admin, revocar token, cambiar estado o nombre: `update ... where <id> and <valor distinto>
    returning`; vacío → se consulta si existe para distinguir "no existe" de "ya estaba".
  - Quitar miembro, reiniciar spec: `delete ... returning`.
  - Crear token: `batch([insert returning, select count(*) de vigentes del proyecto distintos del
    nuevo])`.
- **Verificado**: `returning()` existe en `delete` y `update` de `drizzle-orm/sqlite-core` 0.45.4 y
  `inviteMember` ya usa `batch` con `returning` sobre la D1 del arnés.

## R8 · Dependencias desde la ruta, sin tocar `platform.ts`

- **Decisión**: `routes/api/admin/[...path]/+server.ts` importa `env` de `cloudflare:workers` (como
  `routes/api/ingest/+server.ts`) y arma `{ db: getDb(env.DB), sendEmail:
  createSendEmail(env.EMAIL, env.MAIL_FROM), origin: env.PUBLIC_ORIGIN, adminToken: env.ADMIN_TOKEN,
  now: () => new Date() }`. Los servicios reciben esas dependencias por parámetro.
- **Por qué**: `platform.ts` es de 002 y podría tocarlo 004; las rutas ya pueden importar
  `cloudflare:workers` (comentario de `platform.ts`). **Verificado**: `ADMIN_TOKEN: string` ya está en
  `worker-configuration.d.ts` (001 lo declaró en `secrets.required`).

## R9 · CLI: comandos `admin`, sin reintentos, versión 0.2.0

- **Decisión**:
  - `parseCli` desvía a `parseAdminCli(args.slice(1))` cuando el primer argumento es `admin`, antes del
    `parseArgs` actual; así `push` y `validar` no cambian. `parseAdminCli` usa `node:util.parseArgs`
    con las opciones de cada subcomando y `strict: true`.
  - `admin/http.ts`: un intento, `AbortSignal.timeout(30 s)`, `authorization: Bearer
    ${AVANCES_ADMIN_TOKEN}`, `content-type: application/json` y cuerpo JSON en todo lo que no sea `GET`
    (R2). Sin reintentos (FR-018): reintentar un `POST .../tokens` tras perder la respuesta dejaría dos
    tokens. La URL sale de `AVANCES_URL` con el mismo valor por defecto que `push` (`DEFAULT_URL` de
    `http.ts`).
  - Sin `AVANCES_ADMIN_TOKEN` (o vacío): código 1 con el nombre de la variable, sin contactar al portal.
    La llave nunca se imprime, ni en errores de red.
  - Versión del CLI de 0.1.0 a **0.2.0** (comandos nuevos) y `pnpm bundle` regenera
    `templates/avances.mjs`; `bundle.test.ts` exige que esté al día. Los repos de cliente con 0.1.0
    siguen funcionando (`push` no cambia).
- **Por qué los comandos van en el bundle** (FR-019): el administrador los usa con
  `node templates/avances.mjs admin ...` desde cualquier máquina con Node 24, sin `pnpm install`. Que un
  repo de cliente reciba los comandos es inocuo: sin la llave no hacen nada.

## R10 · Sin límite de frecuencia en `/api/admin` (decisión T64)

- **Decisión**: la API de administración no tiene rate limit propio. Una petición sin llave válida
  cuesta dos SHA-256 y no toca D1.
- **Por qué**: la llave debe ser aleatoria y larga (quickstart: 32 bytes con `openssl rand -base64
  32`); adivinarla no es práctico. El binding `INGEST_RATE_LIMITER` cuenta por clave dentro de un
  mismo espacio de nombres y es de la ingesta; uno nuevo cambia `wrangler.jsonc` y §9 por un riesgo
  bajo. Queda registrado como riesgo aceptado.
- **Descartado**: reutilizar `INGEST_RATE_LIMITER` con otra clave (mezcla cuotas), binding nuevo.

## R11 · Quitar el permiso de administrador surte efecto en la siguiente petición

**Verificado** en `better-auth/dist/api/routes/session.mjs` y `context/create-context.mjs` (1.7.30):
la caché de sesión en cookie solo se usa con `session.cookieCache.enabled === true`, o sin base de
datos. El portal tiene base y no la activa (`options.ts`), así que `getSession` lee la persona de D1 en
cada petición: un `is_admin = 0` se ve en la siguiente página. Se prueba en US1 con el arnés real de
Better Auth (`createLoginHarness`).

## R12 · Respuestas: códigos y formas (precisión del contrato §5.2)

- Sin llave válida, ruta desconocida o método sobre una ruta inexistente: `404 not_found`, siempre el
  mismo cuerpo (FR-002, US7). Con llave válida y método no admitido en una ruta que existe: `405
  method_not_allowed` con `Allow`.
- `DELETE /tokens/:id` responde `200 { token, changed }` en lugar de `204`, para que el CLI pueda decir
  "ya estaba revocado" (US4.5). `PATCH`, `PUT` y `DELETE /admins/:email` también devuelven `changed`.
- "No existe" es `404` con código propio (`client_not_found`, `project_not_found`,
  `member_not_found`, `user_not_found`, `token_not_found`, `spec_state_not_found`); "ya existe" es
  `409` (`client_exists`, `project_exists`). Formato y mensajes en `contracts/admin-api.md`.
- Cuerpo con tope de 16 KiB (`readBodyLimited` de `#lib/server/ingest/body.ts`, reutilizado sin
  cambios) → `413 payload_too_large`. JSON inválido o fuera del esquema → `400 invalid_body` con
  `detail`.
- Excepción no prevista → `500 internal_error` con `describeError` en el registro, nunca con la llave,
  el token ni el correo completo (se enmascara como en `invite.ts`).

## R13 · Pruebas y memoria (14 GB de RAM)

- Durante la implementación se corren solo las pruebas del paquete tocado:
  `pnpm --filter @avances/core test`, `pnpm --filter @avances/cli test` o, en el portal, un archivo a
  la vez: `pnpm --filter @avances/portal exec vitest --run src/lib/server/admin/<archivo>` (tras
  `pnpm --filter @avances/portal paraglide` si cambió `es.json`). **Comprobado (2026-12-09)**:
  `pnpm --filter @avances/portal test -- <archivo>` NO filtra, corre las 275 pruebas (~47 s); no usarlo
  para un solo archivo. La suite
  completa (`pnpm test`) y `pnpm check` se corren al cerrar cada fase de historias y al final.
- Cada archivo de integración levanta su propio workerd (`createTestD1()`, cientos de MB) y Vitest del
  portal corre con 2 workers (`VITEST_MAX_WORKERS`, PR #6). Por eso las pruebas con D1 se agrupan en
  pocos archivos (uno por área de servicios, uno para la API y uno de punta a punta), cada uno con un
  solo `createTestD1()` en `beforeAll` (30 s) y limpieza de tablas por prueba.
- Si otro worker (por ejemplo, 004) está corriendo su suite completa al mismo tiempo, no lanzar la
  suite completa de 005 en paralelo.
