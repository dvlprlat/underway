# Research: 003-ingesta

Fase 0 del plan. Cada punto se verificó el 2026-12-08 contra lo instalado en este worktree
(`pnpm install --frozen-lockfile` sobre `main` con 001) o contra el registro de npm y GitHub, no de
memoria. Los que no se pudieron cerrar quedan en "Riesgos sin confirmar" de `plan.md`.

## R1 · Versiones y dependencias nuevas

Decisión:

| Paquete | Versión | Dónde | Verificación |
|---|---|---|---|
| `zod` | 4.6.7 | `dependencies` de `@avances/core` | `latest` en npm; ya está en el store (dependencia de Better Auth), así que no cambia el árbol instalado. `z.iso.date()` rechaza `2026-02-30` y acepta `2026-12-20`; `z.prettifyError()` imprime `✖ Invalid ISO date → at fecha` (probado). |
| `yaml` | 2.9.1 | `dependencies` de `@avances/cli` | Publicado 2026-09-11, sin dependencias. Solo el CLI lo usa: el portal recibe la config ya parseada en JSON. |
| `esbuild` | 0.28.2 | `devDependencies` de `@avances/cli` | Ya está en `pnpm-lock.yaml` (lo trae la cadena de Vite/wrangler) y en `allowBuilds`; publicado 2026-08-08. |

Rationale: pnpm 12 tiene `minimumReleaseAge` de 1 día (handoff 001); las tres versiones lo cumplen y
no requieren excepciones en `pnpm-workspace.yaml`. Ninguna es un servicio externo (principio IX).

Alternativas: `js-yaml` (convierte `2026-12-20` en `Date` con su esquema por defecto, YAML 1.1;
obligaría a reconvertir), `valibot` (ya en el store, pero la especificación técnica y AGENTS.md fijan
zod), `rolldown` (lo usa Vite 8; menos documentado como bundler de CLI que esbuild).

Nota de coordinación: 002 trabaja en paralelo y puede agregar dependencias al portal. Si ambos tocan
`pnpm-lock.yaml`, el segundo en hacer merge corre `pnpm install` y lo anota en su handoff
(`docs/plan/specs-v1.md`).

## R2 · Comportamiento de `yaml` 2.9.1 (verificado)

- `parse()` usa YAML 1.2 (esquema core): `fecha_estimada: 2026-12-20` llega como **string**
  `'2026-12-20'`; `yes`/`on` llegan como strings (no booleanos); `001` sin sufijo llega como número.
  El esquema zod exige `string` en `id` y `boolean` en `tecnico`/`detalle`, así que esos casos dan
  error claro en lugar de pasar con otro valor.
- Claves repetidas en un mismo mapa: `parse()` lanza `Map keys must be unique at line 7, column 1`.
  El CLI usa `parseDocument()` para leer `doc.errors` con línea y columna y mostrarlos en español con
  la posición; ids repetidos en distintas etapas los detecta zod (`superRefine`).

Decisión: `parseDocument(src, { prettyErrors: true })`; si `doc.errors.length > 0`, error de sintaxis
con línea; si no, `doc.toJS()` → esquema zod.

## R3 · Bundle de un solo archivo con esbuild (verificado, con hallazgo)

Hallazgo: un bundle ESM directo (`--platform=node --format=esm`) que incluye `yaml` **falla al
ejecutarse** con `Dynamic require of "process" is not supported`: el `exports` de `yaml` resuelve a
`dist/` (CommonJS) para la condición `node`, y ese código hace `require('process')`. Cambiar
`--conditions`/`--main-fields` no lo evita (probado).

Decisión: esbuild con `platform: 'node'`, `format: 'esm'`, `target: 'node24'`, `bundle: true`,
`minifySyntax` y `minifyWhitespace` (sin renombrar identificadores, para que los errores sigan
siendo legibles) y un `banner` que:

1. Abre con la cabecera del contrato (§4):
   `// avances-cli 0.1.0 · generado desde packages/cli · no editar a mano`
2. Define `require` con `createRequire(import.meta.url)`, que resuelve el `require('process')` de
   `yaml` contra los módulos internos de Node.

Probado con `zod` 4.6.7 + `yaml` 2.9.1: el archivo corre con Node 24 fuera de cualquier
`node_modules` y pesa ~745 KB. El tamaño se acepta (se copia una vez por repo de cliente).

La cabecera debe ser la primera línea: `#!/usr/bin/env node` no hace falta porque el workflow lo
ejecuta con `node` explícito.

Frescura (FR-018): `packages/cli/scripts/bundle.ts` exporta `buildBundle()` (esbuild con
`write: false`). El script `bundle` escribe `templates/avances.mjs`; una prueba de Vitest compara el
resultado en memoria con el archivo versionado y falla con "Corre `pnpm bundle`". esbuild es
determinista para la misma versión y las mismas entradas. `templates/avances.mjs` se excluye de
Prettier y ESLint.

Alternativas: publicar en npm (T19 lo descarta por ahora), `node --experimental-sea` (binario por
plataforma, pesado), dejar `require` sin definir y elegir otra librería de YAML (más trabajo y sin
ventaja).

## R4 · Pruebas de la ingesta contra D1 real en local (verificado, con hallazgo)

Hallazgo: `miniflare` 5.20261203.0-beta (la que trae wrangler 4.171.1) cambió su API: `new
Miniflare({ modules, script, d1Databases })` ya no se acepta y exige `workers[].config`. Su README
sigue mostrando la API anterior. Usarla directamente es frágil.

Decisión: `getPlatformProxy` de `wrangler` 4.171.1 (API pública, sin marca de obsoleta en sus tipos),
con `{ configPath: 'wrangler.jsonc', persist: false }`. Probado en `apps/portal`:

- Arranca en ~0.9 s y expone `DB`, `INGEST_RATE_LIMITER`, `EMAIL`, `PUBLIC_ORIGIN`, `MAIL_FROM`
  (avisa que faltan los secretos; no afecta).
- Las migraciones de `migrations/*.sql` se aplican partiendo por `--> statement-breakpoint` y
  enviando las sentencias con `d1.batch()`.
- **Atomicidad de `db.batch()` de Drizzle sobre D1 confirmada**: un batch de dos inserciones donde
  la segunda viola `UNIQUE(slug)` falla con `D1_ERROR: UNIQUE constraint failed` y deja **0 filas**
  (la primera se revierte). Es la base de la decisión T21.
- `INGEST_RATE_LIMITER.limit({ key })` responde `{ success: true }` en local.

Uso en pruebas (acuerdo de coordinación con 002, A1 en `plan.md`): un solo arnés compartido,
`apps/portal/src/lib/server/testing/d1.ts`, que exporta `createTestD1(): Promise<{ db: D1Database;
dispose(): Promise<void> }>` con `getPlatformProxy({ persist: false, remoteBindings: false })` (la
opción `remoteBindings` existe en los tipos de wrangler 4.171.1) y aplica las migraciones. Los datos
de prueba de la ingesta (cliente, proyecto y token) van en un helper propio encima,
`apps/portal/src/lib/server/ingest/test-fixtures.ts`, nunca dentro de `d1.ts`. Cada archivo de prueba
crea el arnés en `beforeAll` y lo cierra con `dispose()` en `afterAll`. El límite del rate limiter se prueba con un doble (`{ limit: async () => ({ success:
false }) }`), porque el binding local no garantiza el conteo (Cloudflare lo cuenta por ubicación).

Alternativas: `node:sqlite` con un adaptador D1 propio (lo usa `schema.test.ts` de 001 para el
esquema, pero un doble de `batch` no prueba la atomicidad real), `@cloudflare/vitest-pool-workers`
(cambia el runner de Vitest del portal y choca con la configuración de proyectos de 001).

## R5 · Endpoint `+server.ts` en SvelteKit 3.5 con adapter-cloudflare 9 (verificado)

- **CSRF**: SvelteKit 3.5 (`src/runtime/server/csrf.js`, `utils/http.js`) solo revisa el origen en
  peticiones con `content-type` de formulario (`application/x-www-form-urlencoded`,
  `multipart/form-data`, `text/plain` y el binario de formularios). `application/json` no se revisa,
  así que el CLI puede llamar a `/api/ingest` sin `Origin`. El CLI MUST mandar
  `content-type: application/json`; un `text/plain` sería rechazado con 403 por SvelteKit.
- **Límite de tamaño**: `BODY_SIZE_LIMIT` existe solo en el adapter de Node; adapter-cloudflare 9 no
  tiene límite propio. Decisión (T45), en dos momentos: `declaredLengthTooLarge(request)` revisa la
  cabecera `content-length` **antes** de autenticar (no cuesta nada ni toca D1); después de
  autenticar y del rate limit, `readBodyLimited(request, 1_048_576)` lee el stream contando bytes y
  corta al pasar el límite (un `content-length` ausente o falso no lo salta). Leer el cuerpo después
  de autenticar evita que alguien sin token haga leer 1 MB al Worker.
- **`405` en JSON**: `src/runtime/server/endpoint.js` de SvelteKit 3.5 usa `mod[method] ||
  mod.fallback` (verificado). Sin `fallback`, un `GET` a `/api/ingest` recibe un `405` en texto plano.
  Decisión: `+server.ts` exporta `fallback` que responde `405 method_not_allowed` en JSON con
  `Allow: POST` (FR-026).
- **`500` en JSON**: una excepción sin atrapar en un `+server.ts` pasa por `handleError` y SvelteKit
  responde con su propia forma de error. Decisión: `handleIngest` envuelve lecturas, cálculo y
  `batch` en `try/catch` y responde `500 internal_error` con la forma de §5.
- **Bindings**: `import { env } from 'cloudflare:workers'` en el `+server.ts` (handoff 001); la
  lógica vive en `#lib/server/ingest/` y recibe `db`, `rateLimiter` y `now` como parámetros para
  probarla sin el runtime.
- **Cabeceras**: el hook `handleSecurityHeaders` de 001 ya agrega `X-Robots-Tag` a toda respuesta
  que pasa por `resolve`, incluidos los `+server.ts`; la prueba del endpoint lo comprueba.

## R6 · Token: búsqueda por hash y "tiempo constante"

Decisión: el endpoint valida el formato (`avn_` + 43 caracteres base64url) antes de hacer nada; si no
coincide, `401`. Si coincide, calcula `SHA-256` hex con `crypto.subtle` (existe en Node 24 y en
Workers) y busca `ingest_tokens.token_hash = ? AND revoked_at IS NULL` con el índice único. No hay
comparación de cadenas en el código: comparar el hash de un token aleatorio de 256 bits por índice no
filtra información útil por tiempo, que es lo que pide §11. El join con `projects` da el slug.

`hashIngestToken()` y `INGEST_TOKEN_PATTERN` se mueven a `packages/core` (`token.ts`) y el seed de
001 pasa a importarlos (principio VI). La generación de tokens (`createIngestToken`) también se mueve
para que 005 la use sin duplicarla.

Hallazgo: el seed de 001 usa `Buffer.from(...).toString('base64url')` y `toString('hex')`. En core eso
no sirve: el Worker del portal tiene solo `compatibility_flags: ["nodejs_als"]`, sin `nodejs_compat`,
así que `Buffer` no existe allí. Decisión: `token.ts` usa solo APIs web: `crypto.getRandomValues` para
los 32 bytes, `btoa(String.fromCharCode(...bytes))` con `+`→`-`, `/`→`_` y sin `=` para el
base64url, y `crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))` pasado a hex byte por
byte. Una prueba lo ejecuta con `Buffer` quitado del global (`vi.stubGlobal`) y compara contra
vectores conocidos y contra `node:crypto` (solo en la prueba).

Rate limit: se aplica después de autenticar, con el `id` del token como clave (§5.1). Un atacante sin
token válido solo provoca una lectura por índice en D1 por petición; se acepta (ver riesgos).

## R7 · Git en el CLI

Decisión: `node:child_process.execFileSync('git', [...], { encoding: 'utf8' })`, sin librería. Lo que
usa:

- `git cat-file -e <sha>^{commit}` para saber si el commit base existe (§4.1).
- `git merge-base HEAD origin/<rama>`; rama principal: `AVANCES_DEFAULT_BRANCH`, luego
  `git symbolic-ref --quiet --short refs/remotes/origin/HEAD` (quitando `origin/`), luego `main`.
- `git diff --name-only --no-renames <base> HEAD -- specs/ .avances.yml`: `--no-renames` hace que un
  spec renombrado aparezca con su carpeta vieja (borrada, aviso) y la nueva (se envía).
- Rama del envío: `GITHUB_REF_NAME` si existe (variable estándar de Actions, no hay que pasarla en el
  workflow), si no `git rev-parse --abbrev-ref HEAD`. Commit: `git rev-parse HEAD` completo.
- Un repo sin git o sin commits: `push` se comporta como `--all` si no hay base y falla con mensaje
  claro si no hay `HEAD`.

Las pruebas crean repos temporales con `git init` en `os.tmpdir()` (git está en `ubuntu-latest`).

## R8 · Argumentos y HTTP del CLI

- Argumentos con `node:util.parseArgs` (estable en Node 24); sin librería.
- HTTP con `fetch` global de Node 24. Reintentos (T40): 2 reintentos con espera de 1 s y 3 s ante
  error de red, `429` o `5xx`; `AbortSignal.timeout(30_000)` por intento. En pruebas, el `fetch` y la
  espera se inyectan.
- Salida: errores a `stderr`, payload de `--dry-run` a `stdout` como JSON con sangría de 2.

## R9 · Acciones de GitHub del workflow de plantilla

Verificado con la API de GitHub: la última versión mayor de `actions/checkout` es **v7** (v7.0.1,
2026-07-20) y la de `actions/setup-node` es **v7** (v7.2.0, 2026-12-02). Sus notas de versión no traen
cambios que afecten este uso (checkout v7 bloquea forks en `pull_request_target`; setup-node v7 pasa
a ESM y agrega salidas de caché). §4.2 decía `@v6`.

Decisión: `templates/github-workflow.yml` y el workflow del propio portal usan `actions/checkout@v7`
y `actions/setup-node@v7`; se corrige §4.2 en el mismo PR.

Pendiente fuera de alcance: `.github/workflows/ci.yml` de 001 sigue en `actions/checkout@v4` y
`actions/setup-node@v4` (y `actions/cache@v4`). 003 no lo toca; queda anotado en `plan.md` y en el
handoff para un cambio aparte.

## R10 · Limpieza de texto idempotente y con tope

El portal vuelve a limpiar textos que ya llegan limpios (§5.1). Para que eso no cambie nada, la
limpieza tiene que ser idempotente: `clean(clean(x)) === clean(x)`. El paso 5 de §3.2 (preposiciones
colgantes) se aplica en bucle hasta que no quede ninguna, y el resultado "Tarea técnica" no se altera
en una segunda pasada. Una prueba recorre todos los casos de la tabla con esa propiedad.

Hallazgo de la revisión: `specs/001-base/tasks.md` tiene una línea de 1050 caracteres (T020) y otra de
676 (T024); este mismo `tasks.md` tiene varias de más de 500. Con el tope de 500 de `items[].text` sin
recorte, el CLI armaría un payload inválido y el workflow quedaría en rojo. Decisión T44: paso 7 de
§3.2, recorte a 499 + `…` (500 en total), y `cleanPhase` con 300. Es el último paso, así que la
segunda pasada ve un texto de 500 o menos y no lo vuelve a recortar; el corte no parte un par
sustituto. Las pruebas incluyen la línea real de 1050 caracteres y la propiedad de idempotencia sobre
los casos largos; además, `push --all --dry-run` sobre los `specs/` reales del portal debe dar un
payload válido (riesgo en `plan.md`).

Las 15+ líneas reales salen de `specs/001-base/tasks.md` (formato `- [X] T001 [P] [US1] ...` con `X`
mayúscula) y de la plantilla de Spec Kit `.specify/templates/tasks-template.md`.

## R11 · Qué se guarda en el historial

Hallazgo de diseño: si `snapshots.payload_json` guardara el payload tal como llega, el texto de tareas
de un spec técnico enviado por un CLI viejo o manipulado quedaría guardado, contra el principio III.
Decisión: el portal sanea el payload (quita `items` de specs `tecnico`/`detalle: false` según la
config efectiva y reemplaza cada `text` por su versión limpia) **antes** de guardarlo en el historial
y en `spec_states`.
