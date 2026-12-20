# Contratos · 002-acceso

Interfaces que 002 expone y que 004 y 005 dan por hechas. Cambiar una firma exige registrarlo en el
handoff del spec que la cambie.

## HTTP

| Petición | Sin sesión | Con sesión |
|---|---|---|
| `GET /` | 303 → `/login` | Persona con 1 proyecto: 303 → `/p/<slug>`. Con varios: 200, lista (nombre y cliente, por nombre). Con ninguno: 200, mensaje. Admin: todos los proyectos del portal, por cliente y nombre (T32); si hay solo uno, 303 a él |
| `GET /login` | 200, paso 1 (correo) | 303 → `/` |
| `POST /login?/solicitar` (`email`, `redirectTo`) | 200, paso 2 (código), igual para invitados y no invitados; 400 si el correo no tiene formato válido; 429 con mensaje de espera si se excede un límite (se muestra el paso 2, para que quien ya tiene un código vigente pueda escribirlo; igual para invitados y no invitados) | igual |
| `POST /login?/verificar` (`email`, `code`, `redirectTo`) | Correcto: 303 → `redirectTo` o `/`, con cookie de sesión. Cualquier otro caso: 400 con el mensaje único (R3); 429 si se excede el límite por IP | igual |
| `POST /logout` | 303 → `/login` | Invalida la sesión, borra la cookie, 303 → `/login` |
| `GET /logout` (y otros métodos que no son POST) | 405 | 405, la sesión sigue (decisión T38) |
| `GET /p/<slug>` | 303 → `/login?redirectTo=/p/<slug>` | Miembro o admin: 200, contenido mínimo (nombre del proyecto y del cliente). Si no: 404, misma página que un proyecto inexistente, sin el slug |
| `GET /api/auth/*` (cualquier método) | 404 | 404 (el handler de Better Auth no se monta, T34) |

Todas llevan las cabeceras de §11. Los formularios solo se aceptan desde `PUBLIC_ORIGIN` (CSRF de
SvelteKit, `paths.origin`). Si la base de datos no responde al leer la sesión, las páginas protegidas
responden 503 con las cabeceras de §11 (R6).

Página de error (`src/routes/+error.svelte`): título y texto de Paraglide según el código (404, 503 o
genérico) y un enlace a `/`. Nunca muestra `page.error.message`, la URL ni el slug, así que el 404 de
un proyecto ajeno y el de uno inexistente son iguales (salvo el nonce de CSP).

`/api/ingest` y `/api/admin` (003 y 005): `handleAuth` no crea la instancia de Better Auth ni lee
sesión ahí; `locals.user` es `null` y esas rutas se autentican por token (acuerdo A4).

## Módulos del servidor (`apps/portal/src/lib/server/`)

```ts
// auth/guards.ts — para load y actions (páginas). Lanzan redirect/error de SvelteKit.
requireUser(event: RequestEvent): AuthUser
requireAdmin(event: RequestEvent): AuthUser                      // no admin → 404
requireProjectMember(event: RequestEvent, slug: string): Promise<ProjectAccess>  // no miembro o inexistente → 404; admin ve todo

type AuthUser = { id: string; email: string; isAdmin: boolean };
type ProjectAccess = { id: string; slug: string; name: string; status: 'active' | 'finished';
                       closedAt: Date | null; clientName: string };

// projects.ts
listProjectsForUser(db: Db, user: AuthUser): Promise<ProjectAccess[]>   // admin: todos (T32)

// members/invite.ts — lo usa 005 desde /api/admin y el CLI.
inviteMember(deps: { db: Db; sendEmail: SendEmailFn; origin: string },
             projectSlug: string, email: string): Promise<InviteResult>  // ver data-model.md

// platform.ts — único punto (con rutas y hook) que importa cloudflare:workers.
getAuthDeps(): AuthDeps   // { db: Db; sendEmail: SendEmailFn; waitUntil: (p: Promise<unknown>) => void;
                          //   secret: string; baseURL: string }
getPlatformDb(): Db       // getDb(env.DB); lo usan requireProjectMember y `/` (agregado en la implementación)

// email/send.ts y email/templates.ts
type SendEmailFn = (message: { to: string; subject: string; text: string; html: string }) => Promise<void>;
createSendEmail(binding: SendEmail, from: string): SendEmailFn        // nombre visible desde Paraglide (T33)
otpEmail({ code }): { subject; text; html }
inviteEmail({ project, client, loginUrl }): { subject; text; html }

// auth/index.ts
createAuth(deps: AuthDeps): Auth
describeError(error: unknown): string   // nombre y mensaje para registros, sin correos ni códigos de 6 dígitos

// auth/login.ts — lógica de /login (la usan solo las actions de 002).
requestCode({ auth, db, secret, waitUntil, ip, headers, email }):   // la llamada a la librería va a waitUntil
  Promise<{ status: 'ok'; email } | { status: 'invalid_email' } | { status: 'rate_limited'; email }>
verifyCode({ auth, db, secret, waitUntil, ip, headers, email, code, minFailureMs? }):   // fallos ≥ 300 ms
  Promise<{ status: 'ok'; headers } | { status: 'invalid_code' } | { status: 'rate_limited' }>
signOut({ auth, headers }): Promise<Headers>   // cabeceras que borran las cookies

// auth/hook.ts
handleAuth: Handle                      // = createHandleAuth(); createHandleAuth({ getAuth }) para pruebas
```

`requestCode` y `verifyCode` reciben `secret` (llave del HMAC del límite por correo) y `waitUntil`
(poda de contadores) además de lo que decía tasks.md; `secret` y `waitUntil` salen de `getAuthDeps()`.

Para `/api/admin` (005): `requireAdmin` está pensado para páginas (sin sesión redirige a `/login`).
005 decide cómo responder en la API (token o sesión de admin, §5.2) leyendo `locals.user.isAdmin`
directamente; si necesita un helper sin redirección, lo agrega en su spec.

## `@avances/core` (`packages/core/src/email.ts`, acuerdo A3)

```ts
emailSchema: z.ZodType<string>        // z.email() con máximo 254 caracteres
normalizeEmail(raw: string): string   // trim() + toLowerCase()
```

El portal valida correos solo con estas dos funciones (`/login` e `inviteMember`); 005 las usa en el
CLI.

## `App.Locals` (`src/app.d.ts`)

```ts
interface Locals {
  user: AuthUser | null;
  session: { id: string; expiresAt: Date } | null;
  authUnavailable: boolean;   // true si leer la sesión falló (R6)
}
```

## Configuración

- `wrangler.jsonc`: sin cambios (los bindings `DB` y `EMAIL` y las variables ya existen).
- `.dev.vars.example`: agrega `PUBLIC_ORIGIN=http://localhost:5173` (R5) y un valor de ejemplo para
  generar `BETTER_AUTH_SECRET` (`openssl rand -base64 32`).
- `vite.config.ts`: alias de `cloudflare:workers` a `src/lib/server/testing/cloudflare-workers.ts` en el
  bloque `test` del proyecto `server`, solo en pruebas (R8, acuerdo A2). Sin cambios en `csp` ni
  `paths`.
- `packages/core/package.json`: `zod` 4.6.7 en `dependencies` (A3). El portal no declara zod.
