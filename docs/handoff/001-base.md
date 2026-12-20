# Handoff · 001-base

- **Estado:** Terminado (pendiente de revisión del orquestador y merge del dueño)
- **Rama:** `001-base` · **Merge a main:** pendiente
- **Agente y nivel:** Claude Code, Sonnet 5.5, esfuerzo `medium` (worker de Orca)
- **Desbloquea:** 002-acceso y 003-ingesta, en paralelo, en cuanto 001 esté en `main`

## Qué quedó hecho

Las 43 tareas de `specs/001-base/tasks.md` quedaron marcadas.

- **Monorepo pnpm** (`package.json`, `pnpm-workspace.yaml`, `.node-version` = 24, `packageManager: pnpm@12.26.0`). Scripts de la raíz según `contracts/interfaces.md`. `check` y `test` recorren los tres paquetes, uno a la vez (`pnpm -r --workspace-concurrency=1`); `lint` = Prettier + ESLint desde la raíz (`eslint.config.js`, `prettier.config.js`, `.prettierignore`, `tsconfig.json` de la raíz solo para esos archivos de configuración).
- **`packages/core`** (`@avances/core`): `newId()` (UUID v7, sin dependencias) en `src/id.ts`, con pruebas. Exporta el código TypeScript directamente (`exports: ./src/index.ts`); los imports internos llevan la extensión `.ts`.
- **`packages/cli`** (`@avances/cli`): `avances --version`, en `src/index.ts`, con `run(args)` probado. El bin apunta a `src/index.ts` y lo corre Node 24 con su soporte nativo de TypeScript. El bundle `templates/avances.mjs` llega en 003.
- **`apps/portal`** (`@avances/portal`), generado con `sv create` y ajustado:
  - `src/lib/server/db/schema.ts`: las 7 tablas del dominio de §6; reexporta `auth-schema.ts` (generado por el CLI de Better Auth con `pnpm --filter @avances/portal auth:schema`). Constantes `PROJECT_STATUSES`, `SPEC_STATUSES`, `EVENT_TYPES`.
  - `src/lib/server/db/index.ts`: `getDb(d1)` y el tipo `Db`.
  - `src/lib/server/auth/options.ts`: `authOptions({ db, sendVerificationOTP? })` (adaptador Drizzle `sqlite`, `isAdmin` → `is_admin`, `rateLimit` en base, `emailOTP` con 6 dígitos, 600 s y `disableSignUp`). `cli-config.ts` existe solo para el CLI de Better Auth.
  - `migrations/0000_esquema_inicial.sql`: primera migración, generada con `drizzle-kit generate --name esquema_inicial`, sin editarla a mano.
  - `scripts/seed-local.ts`: seed repetible (`pnpm db:seed:local`).
  - `src/lib/server/security-headers.ts` + `src/hooks.server.ts`: `sequence(handleSecurityHeaders, handleParaglide)`.
  - `_headers` (en la raíz del portal, ver Desviaciones) y `static/robots.txt`.
  - `vite.config.ts`: `csp` en modo `auto` con las directivas de §11 y `paths.origin = 'https://avances.astel.mx'`.
  - `/`: `src/routes/+page.server.ts` (versión de `package.json`) y `+page.svelte` con `m.status_ok()` y `m.version()` de Paraglide (`messages/es.json`).
  - `wrangler.jsonc`: Worker `avances`, `DB`, `EMAIL`, `INGEST_RATE_LIMITER` (60 por 60 s), `vars` `PUBLIC_ORIGIN` y `MAIL_FROM`, `secrets.required` con `BETTER_AUTH_SECRET` y `ADMIN_TOKEN`. `worker-configuration.d.ts` versionado. `.dev.vars.example`.
  - Scripts: `db:migrate:local|remote`, `db:seed:local`, `ci:deploy` (`wrangler d1 migrations apply DB --remote && wrangler deploy`; **no se ejecutó**), `auth:schema`, `paraglide`, `preview` (= `wrangler dev --port 4173` sobre el build).
- **Pruebas** (57 en total): esquema contra §6 sobre `node:sqlite` (`schema.test.ts`), seed dos veces (`scripts/seed-local.test.ts`, SC-005), hook de cabeceras, `robots.txt` y `_headers`, `load` de `/`, `newId()` y CLI.
- **CI**: `.github/workflows/ci.yml` (install `--frozen-lockfile`, check, test, lint; sin secretos). No se ha corrido en GitHub porque la rama no se ha subido.
- **`templates/README.md`** con lo que llega en 003. `.avances.yml` revisado: sin cambios.

## Cómo probarlo

Desde un clon limpio, con Node 24 y pnpm 12.26.0 (ver `specs/001-base/quickstart.md`, corregido en este spec):

```sh
pnpm install
pnpm check && pnpm test && pnpm lint
pnpm db:migrate:local          # confirma con "y" si wrangler pregunta
pnpm db:seed:local             # imprime "Token de ingesta de demo: avn_..."
pnpm db:seed:local             # repetir: 1 admin, 1 cliente, 1 proyecto, 1 miembro, 1 token activo
pnpm dev                       # http://localhost:5173
curl -si http://localhost:5173/ | grep -iE '^(x-robots-tag|referrer-policy|x-content-type-options|content-security-policy)|<p>'
pnpm build && pnpm --filter @avances/portal preview   # http://localhost:4173, con _headers aplicado
curl -si http://localhost:4173/favicon.svg | grep -iE '^(x-robots-tag|referrer-policy|x-content-type-options)'
```

Resultados de la verificación desde un clon limpio (`git clone` local de la rama, 2026-12-08):

| Comando | Resultado | Tiempo |
|---|---|---|
| `pnpm install` | OK (también con `--frozen-lockfile`) | 19 s |
| `pnpm check` | 0 errores, 0 avisos (svelte-check en el portal, `tsc` en core y cli) | 12 s |
| `pnpm test` | core 4, portal 50, cli 3 pruebas en verde | 8 s |
| `pnpm lint` | Prettier y ESLint sin problemas | 16 s |
| `pnpm db:migrate:local` ×2 | 24 sentencias; la segunda vez "No migrations to apply!" | |
| `pnpm db:seed:local` ×2 | token impreso cada vez; consulta: 1 admin, 1 no admin, 1 cliente, 1 proyecto, 1 miembro, 1 token activo (2 en total) | |
| `pnpm dev` | `/` → 200 "ok" y "Versión 0.0.1" con las tres cabeceras y CSP; `/no-existe` → 404 con las cabeceras; portal arriba 16 s después de instalar | |
| `pnpm build` sin credenciales | OK (con `XDG_CONFIG_HOME` vacío; solo avisa que faltan los secretos) | |

También se verificó: un error de tipos a propósito en cualquiera de los tres paquetes hace fallar `pnpm check` con el archivo señalado; el seed sobre una base sin migrar termina con "Aplica primero las migraciones: pnpm db:migrate:local"; Chrome headless sobre el build (`wrangler dev`) no reporta violaciones de CSP (y sí las reporta en una página de control con una violación a propósito).

## Decisiones tomadas durante la implementación

- **Versiones un poco anteriores a la última.** pnpm 12 trae `minimumReleaseAge` activo (1 día) y, al pedir versiones publicadas hace horas, agrega excepciones solas a `pnpm-workspace.yaml`. Para no debilitar esa política se fijaron versiones que la cumplen: `@sveltejs/kit` 3.5.0 (no 3.5.1), `@sveltejs/adapter-cloudflare` 9.0.1, `vite` 8.4.1, `typescript-eslint` 8.74.0, `eslint-config-prettier` 10.1.9. TypeScript 6.0.3 (research R1), Better Auth 1.7.30, Drizzle 0.45.4 / drizzle-kit 0.31.11, Paraglide 3.5.0, Wrangler 4.171.1, Vitest 5.1.2. Al subir versiones, no agregar excepciones a mano: esperar el día o decidirlo.
- **`pnpm check` compila Paraglide** (`pnpm paraglide`) antes de `svelte-check`, porque `src/lib/paraglide/` no se versiona y `svelte-kit sync` no lo genera. Ojo: `paraglide-js compile` descarga sus plugins de jsdelivr (los `modules` de `project.inlang/settings.json`), así que `check` y `test` necesitan red la primera vez (también en CI).
- **`tsconfig.json` del portal excluye `src/lib/paraglide/**/*.js`**: el JS generado choca con los tipos globales de `Request` de workerd; se revisan sus `.d.ts`.
- **Sin estilos inline**: se quitó `style="display: contents"` de `app.html` (ahora `class="contents"`) y el bloque oculto de enlaces de idioma del layout; con la CSP de §11 (sin `unsafe-inline` en `style-src`) el navegador los bloquearía. El favicon pasó a `static/favicon.svg`.
- **`handleSecurityHeaders` copia la respuesta si sus cabeceras son inmutables** (por ejemplo, `Response.redirect`), para que nunca falle.
- **Seed con ids fijos legibles** (`seed-user-admin`, `seed-user-cliente`, `seed-client-ejemplo`, `seed-project-demo`); el token usa `newId()`. La lógica (`buildSeedSql`, `createIngestToken`) se exporta para probarla sin wrangler.
- **Nombres de secretos en `secrets.required`** de `wrangler.jsonc`: así `wrangler types` los tipa y `wrangler dev` avisa si faltan, sin valores en el repo.

## Desviaciones del plan o de la especificación técnica

Todas quedaron registradas en `docs/contexto/especificacion-tecnica.md` (§6, §7, §9, §11) y en `specs/001-base/contracts/interfaces.md`, `data-model.md` y `quickstart.md`, en este mismo PR.

1. **`event.platform` ya no existe con adapter-cloudflare 9** (plan, decisión 7; §7). El adapter 9 usa `@cloudflare/vite-plugin` y su worker no pasa `platform` a SvelteKit; en `pnpm dev` también llega `undefined` (verificado). Los bindings se leen con `import { env, waitUntil } from 'cloudflare:workers'`, que el adapter provee en dev, preview y producción (verificado en dev y en `wrangler dev`: `env.DB` lee la misma D1 local que el seed). Por eso **no se declaró `App.Platform`** en `app.d.ts` (sería un tipo falso) y se dejó un comentario con el patrón. §7 ya dice `env.DB` y `waitUntil` de `cloudflare:workers`.
2. **`_headers` va en `apps/portal/_headers`, no en `static/_headers`** (plan, decisión 4; research R5). El adapter 9 lanza un error si encuentra `static/_headers`; lee el de la raíz del proyecto, lo copia a la salida y le agrega sus reglas para `/_app/*`. La prueba `src/static-files.test.ts` lee ese archivo.
3. **CSP: nonce en páginas SSR, no hashes** (FR-009, §11, quickstart). En modo `auto`, SvelteKit usa hashes solo en páginas prerenderizadas; `/` y los errores llevan `'nonce-...'` en `script-src`. Se mantuvo `mode: 'auto'` (decisión T26) y se corrigió la redacción de §11, T26 y el quickstart.
4. **La tabla de límites se llama `rate_limit`, no `rateLimit`** (§6, FR-003). Es el nombre que genera el CLI de Better Auth 1.7.30; el modelo de Better Auth y la exportación de Drizzle siguen siendo `rateLimit`. Se dejó la salida del CLI sin editar.
5. **`preview` usa `wrangler dev`**, no `vite preview`: con el adapter 9, `vite preview` corre el Worker en workerd pero sirve los estáticos con Vite y no aplica `_headers`. `wrangler dev` usa la configuración que deja el build (`.wrangler/deploy/config.json`) y sí lo aplica.
6. **`wrangler.jsonc` sin `main` ni `assets.directory`**: el adapter 9 rechaza `main` y fija ambos al compilar; `wrangler deploy` encuentra la salida por `.wrangler/deploy/config.json`.
7. **Scripts de la raíz con `--workspace-concurrency=1`** en lugar de `--sequential`, que pnpm 12 no acepta en `pnpm test`.
8. **El bin del CLI apunta a `src/index.ts`** (tasks T009 decía `./dist/index.js` "o equivalente"): Node 24 lo ejecuta sin compilar dentro del monorepo. No sirve instalado desde `node_modules` (Node no quita tipos ahí); eso lo resuelve el bundle de 003.

## Resolución de los tres riesgos del plan

1. **Columnas camelCase del CLI de Better Auth:** no hizo falta ajustar nada. `auth generate` (paquete `auth` 1.7.30) con el adaptador Drizzle ya genera columnas en snake_case (`email_verified`, `created_at`, `is_admin`, …) con claves TS en camelCase. El comando quedó como `pnpm --filter @avances/portal auth:schema`. Única diferencia con §6: la tabla `rate_limit` (Desviación 4).
2. **Opción de origen para CSRF en SvelteKit 3.5:** es `paths.origin` (existe desde 3.0; los tipos de `@sveltejs/kit` 3.5.0 la describen como "trusted origin for CSRF checks on form submissions"). Coincide con §9; no hubo que cambiar el nombre. `csrf.checkOrigin` ya no existe en 3.x (se reemplazó por `csrf.trustedOrigins`).
3. **`_headers` en los estáticos con adapter-cloudflare:** se aplica, pero solo desde `apps/portal/_headers` y solo con el servidor de assets de Cloudflare. Verificado con `pnpm build` + `wrangler dev`: `/robots.txt`, `/favicon.svg` y `/_app/immutable/...` llevan `x-robots-tag: noindex`, `referrer-policy: same-origin` y `x-content-type-options: nosniff`. Con `pnpm dev` y `vite preview` no se aplica (Vite sirve los estáticos).

## Tareas no completadas o justificadas

Nada sin marcar. Notas sobre tareas cuyo texto no coincide con lo implementado:

- **T015** (verificar US1 desde un clon limpio) se ejecutó al final, junto con T041: hasta US2/US3 el portal no tenía pruebas y `vitest` falla sin archivos de prueba.
- **T034**: la consola del navegador se revisó con Chrome headless (`--enable-logging`) en lugar de un navegador interactivo.
- **T027** (prueba de estáticos): su texto dice que la prueba lee `static/_headers`; lee `apps/portal/_headers`, porque adapter-cloudflare 9 exige el archivo en la raíz del portal (Desviación 2).
- **T030** (crear `_headers` y `robots.txt`): su texto dice `apps/portal/static/_headers`; el archivo está en `apps/portal/_headers` por la misma razón. `static/robots.txt` sí quedó donde decía.
- **T036** (tipos del Worker): su texto pide declarar `App.Platform` con `env: Env` en `app.d.ts`; no se declaró porque adapter-cloudflare 9 no llena `event.platform` y sería un tipo falso. `app.d.ts` explica el patrón `import { env, waitUntil } from 'cloudflare:workers'` (Desviación 1). `worker-configuration.d.ts` sí se regeneró.

## Deuda técnica y riesgos

- **CI no corrido todavía en GitHub** (SC-007). El workflow usa `pnpm/action-setup@v6` sin `version`: según su README, v6 toma la versión de `packageManager` (`pnpm@12.26.0`) y soporta pnpm 12 desde v6.1.0; la v4 que había antes no lo soportaba. No se pudo correr desde aquí: si el primer PR falla en ese paso, fijar `version: 12.26.0`.
- **`/_app/*` lleva `X-Robots-Tag: noindex` dos veces** (la regla `/*` de `_headers` más la que agrega el adapter). Es válido; si molesta, quitar la línea de la regla `/*` no es opción porque cubre los demás estáticos.
- **`paths.origin` fijo en `vite.config.ts`**: en `pnpm preview` local, `url.origin` es `https://avances.astel.mx`, así que un form action enviado desde `localhost:4173` podría fallar la revisión CSRF (en `pnpm dev` no se revisa). Si 002 lo necesita, tomar el origen de una variable de entorno en el build.
- **Paraglide necesita red** para compilar: baja sus plugins de inlang desde jsdelivr a `apps/portal/project.inlang/cache/` (ignorada por git; antes quedó versionada por un patrón mal anclado en `.gitignore`, ya corregido). En un clon limpio, `pnpm check` los descarga y pasa. En CI, `actions/cache` guarda esa carpeta con clave por el hash de `settings.json`; en un fallo de caché sigue haciendo falta red, y si el CDN no responde, `check` y `test` fallan.
- **Un solo origen público**: `workers_dev: false` y `preview_urls: false` en `wrangler.jsonc` (§9). No hay URL `*.workers.dev` ni previews: el Worker solo responde en `avances.astel.mx` cuando el dueño agregue la ruta.
- **Avisos de dependencias** que pnpm marca como deprecadas (`@esbuild-kit/*` vía drizzle-kit, `node-domexception`): no afectan.
- **El seed usa `wrangler d1 execute --local`**, que comparte la base con `pnpm dev` y `wrangler dev` en `apps/portal/.wrangler/state/v3/d1` (verificado).

## Límites conocidos

- **El 403 de CSRF de SvelteKit sale sin `X-Robots-Tag`** (ni las otras dos cabeceras): SvelteKit rechaza el form action de otro origen antes de llamar a `handle`, así que `handleSecurityHeaders` no lo toca. No expone contenido indexable; se acepta.
- **Nota para 002: un error lanzado fuera de `resolve` en un hook posterior** (por ejemplo, al crear la instancia de Better Auth o leer la sesión antes de `resolve`) genera un 500 sin cabeceras, porque la excepción sube sin pasar por el código de `handleSecurityHeaders` que las agrega tras `resolve`. Al agregar hooks en 002: hacer el trabajo que puede fallar dentro de un `try` que devuelva `error()`/una respuesta, o envolver la llamada a `resolve` de `handleSecurityHeaders` para fijar las cabeceras también en ese caso.

## Lo que el siguiente agente necesita saber

- **Bindings:** `import { env, waitUntil } from 'cloudflare:workers'`; `getDb(env.DB)`. No uses `event.platform` (no existe con adapter 9). Los tipos de `env` salen de `worker-configuration.d.ts`; si cambias `wrangler.jsonc`, corre `pnpm --filter @avances/portal exec wrangler types` o `pnpm check` fallará (`wrangler types --check`).
- **Imports con alias:** usa `#lib/...` con extensión `.js` (por ejemplo `#lib/server/db/index.js`, `#lib/paraglide/messages.js`). `Handle` y `sequence` vienen de `@sveltejs/kit/hooks`.
- **002 (acceso):** crea la instancia con `betterAuth({ ...authOptions({ db: getDb(env.DB), sendVerificationOTP }), secret: env.BETTER_AUTH_SECRET, baseURL: env.PUBLIC_ORIGIN, session: ... })` por request. `options.ts` no importa `$app` ni `$env` porque también lo carga el CLI de Better Auth; mantenlo así. Si adoptas el plugin `admin` (para `createUser`, §7), agrega columnas a `user` y `session`: corre `auth:schema`, luego `pnpm db:generate` (migración aditiva nueva, permitida por T20) y actualiza la lista esperada en `schema.test.ts`. El hook de cabeceras debe seguir siendo el primero en `sequence(...)`.
- **003 (ingesta):** `packages/core` exporta TypeScript sin compilar, con imports `.ts` internos; Vitest y Vite lo consumen tal cual. El bundle del CLI (`templates/avances.mjs`) tendrá que compilarlo. `ingest_tokens` guarda `token_hash` (SHA-256 hex) y `prefix` (6 caracteres): `createIngestToken()` de `apps/portal/scripts/seed-local.ts` muestra el formato; 005 puede moverlo a `packages/core`.
- **Esquema:** cualquier cambio pasa por `schema.ts` → `pnpm db:generate` → nueva migración; nunca editar el SQL generado. `schema.test.ts` compara la base contra una lista escrita a mano a partir de §6: actualízala en el mismo cambio.
- **Seed local:** `admin@example.com` (admin), `cliente@example.com` (miembro de `demo`), cliente `ejemplo`, proyecto `demo`. Cada corrida revoca el token anterior y emite uno nuevo.
- **Workers Builds (pendiente del dueño):** raíz del repo como directorio, build command `pnpm run build`, deploy command `pnpm run ci:deploy`, rama de producción `main`, token con D1 · Edit, builds de ramas no productivas desactivados. El `database_id` real y la ruta `avances.astel.mx` (`custom_domain`) ya están en `apps/portal/wrangler.jsonc`. Antes del primer deploy falta cargar los secretos.
