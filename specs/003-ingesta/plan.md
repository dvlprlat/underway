# Implementation Plan: Del repo al portal (ingesta del avance)

**Branch**: `003-ingesta` | **Date**: 2026-12-08 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/003-ingesta/spec.md`

**Implementa**: Opus 5.5 · `high` (`docs/plan/specs-v1.md`). Leer `AGENTS.md` primero, luego
`docs/handoff/001-base.md`.

## Summary

Toda la lógica de dominio va a `packages/core` como funciones puras con esquemas zod: configuración,
lectura de `tasks.md`, limpieza, estado, %, diff de eventos y tokens. `packages/cli` agrega `validar`
y `push` (git con `child_process`, `fetch` con reintentos) y se empaqueta con esbuild en
`templates/avances.mjs`, con una prueba que falla si el archivo queda viejo. El portal agrega `POST
/api/ingest` como un `+server.ts` delgado sobre un servicio en `#lib/server/ingest/` que valida,
calcula todo y escribe con un solo `db.batch()` de Drizzle. Las pruebas de la ingesta corren contra
la D1 local real con `getPlatformProxy` de wrangler. Se agregan las plantillas de `templates/` y el
workflow con el que el portal se reporta a sí mismo.

## Technical Context

**Language/Version**: TypeScript 6.0.3 (estricto), Node 24 (`.node-version`)

**Primary Dependencies**: existentes (001): SvelteKit 3.5.0, adapter-cloudflare 9.0.1, Drizzle ORM
0.45.4, wrangler 4.171.1, Vitest 5.1.2. Nuevas (research R1): `zod` 4.6.7 (core), `yaml` 2.9.1 (cli),
`esbuild` 0.28.2 (dev de cli)

**Storage**: Cloudflare D1; tablas de §6 sin cambios (ninguna migración nueva)

**Testing**: Vitest en los tres paquetes; repos de git temporales para el CLI; para la ingesta, el
arnés compartido con 002 (`createTestD1()` sobre `getPlatformProxy`, A1) y el alias de
`cloudflare:workers` en pruebas (A2) (research R4, sección "Coordinación con 002")

**Target Platform**: CLI en Node 24 (GitHub Actions `ubuntu-latest` y local); portal en Cloudflare
Workers

**Project Type**: monorepo: librería de dominio + CLI + app SvelteKit

**Performance Goals**: una ingesta típica (≤ 20 specs, ≤ 500 tareas) hace 2 lecturas y 1 batch en D1;
el cálculo es lineal en tareas. Sin objetivo de latencia más allá del presupuesto de CPU de Workers
Paid.

**Constraints**: payload ≤ 1 MB (T43) y límites de §5.1 (T45); texto de tarea ≤ 500 y fase ≤ 300
con recorte (T44); sin servicios nuevos; sin migraciones; el bundle corre sin `node_modules`;
`packages/core` sin `Buffer` ni `node:*` (el Worker no tiene `nodejs_compat`); principio III (texto
de tareas ocultas nunca sale del repo ni se guarda)

**Scale/Scope**: 11 módulos de core, 2 comandos de CLI, 1 endpoint, 3 plantillas, 1 workflow

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo se cumple en 003 | Estado |
|---|---|---|
| I. Transparencia | `percentOf` redondea hacia abajo; `tasks_added`/`tasks_removed` explican cambios; % por total de tareas (§3.4). | Cumple |
| II. Nada se queda fuera | `checkCoverage` hace fallar `validar` y `push`; el portal rechaza `unknown_spec`; el `.avances.yml` del portal se valida en su workflow. | Cumple |
| III. Lo que no se muestra no se envía | El CLI omite `items` de specs `tecnico`/`detalle: false`; el portal sanea antes de guardar `spec_states` **y** `snapshots` (research R11). | Cumple |
| IV. Aislamiento | Token por hash, solo no revocados; `project_mismatch` con el payload y con la config; rate limit por token. | Cumple |
| V. Mínima fricción | Repo de cliente: copiar 3 archivos, sin instalar nada. | Cumple |
| VI. Una sola lógica de dominio | Todo en `packages/core` (solo APIs web, corre en Node y en el Worker); portal y CLI importan; tokens se mueven a core; una prueba ata `SPEC_STATUSES` de `schema.ts` al de core. | Cumple |
| VII. Contratos explícitos | §3.1/§3.2 (T44), §4.1 (T40), §4.2 (acciones v7), §5/§5.1 (T41–T43, T45), §6 (`detail_json`) actualizados en este PR; `schemaVersion` sigue en 1 (nada se rompe). Sin migraciones. | Cumple |
| VIII. Pruebas | Core con 15+ líneas reales y propiedades; CLI con repos reales; ingesta contra D1 real, incluido el escenario de ramas (US4). | Cumple |
| IX. Sin servicios nuevos | zod, yaml y esbuild son librerías; el rate limiter es el binding de 001 (T23). | Cumple |
| X. Handoff | `docs/handoff/003-ingesta.md` y fila de `ESTADO.md` al cerrar. | Pendiente (al cierre) |

Re-check tras Phase 1: sin cambios. Complexity Tracking vacío.

## Project Structure

### Documentation (this feature)

```text
specs/003-ingesta/
├── spec.md
├── plan.md              # este archivo
├── research.md          # Phase 0 (R1–R11)
├── data-model.md        # Phase 1: formas de datos y qué escribe la ingesta
├── quickstart.md        # Phase 1: validación de punta a punta
├── contracts/
│   ├── ingest-api.md    # POST /api/ingest: orden de comprobaciones y respuestas
│   ├── cli.md           # comandos, variables, códigos de salida, bundle
│   └── core-api.md      # exportaciones de @avances/core
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
package.json                         # + script "bundle" (pnpm --filter @avances/cli bundle)
apps/portal/vite.config.ts           # + alias de cloudflare:workers solo en el proyecto server de pruebas (A2)
.prettierignore, eslint.config.js    # + templates/avances.mjs
.github/workflows/avances.yml        # NUEVO: el portal se reporta a sí mismo (FR-028)

packages/core/                       # @avances/core (+ zod)
└── src/
    ├── index.ts                     # reexporta todo (contracts/core-api.md)
    ├── config.ts        config.test.ts
    ├── coverage.ts      coverage.test.ts
    ├── tasks.ts         tasks.test.ts         # 15+ líneas reales (fixtures/)
    ├── clean.ts         clean.test.ts         # tabla de casos + recorte (T44) + idempotencia
    ├── status.ts        status.test.ts
    ├── spec-reading.ts  spec-reading.test.ts
    ├── payload.ts       payload.test.ts
    ├── progress.ts      progress.test.ts
    ├── events.ts        events.test.ts
    ├── token.ts         token.test.ts         # sin Buffer: btoa + Web Crypto
    ├── issues.ts                            # formateo de errores zod en español
    └── fixtures/                            # tasks.md reales de Spec Kit

packages/cli/                        # @avances/cli 0.1.0 (+ yaml, dev esbuild)
├── scripts/bundle.ts                # buildBundle() + escritura de templates/avances.mjs
└── src/
    ├── index.ts                     # run(args, deps) → { code, stdout, stderr }
    ├── args.ts                      # node:util parseArgs
    ├── repo.ts                      # leer .avances.yml (yaml) y specs/ del disco
    ├── git.ts                       # base, diff, rama, commit (child_process)
    ├── validar.ts
    ├── push.ts                      # arma el payload (core) y lo envía
    ├── http.ts                      # fetch + reintentos (T40)
    └── *.test.ts, bundle.test.ts, git-repo.test-helper.ts

apps/portal/
├── scripts/seed-local.ts            # usa createIngestToken/hashIngestToken de core
└── src/
    ├── lib/server/db/schema.ts      # sin cambios (una prueba compara SPEC_STATUSES con core)
    ├── lib/server/testing/          # compartido con 002 (A1, A2); solo pruebas
    │   ├── d1.ts                    # createTestD1(): getPlatformProxy + migraciones, sin datos
    │   └── cloudflare-workers.ts    # env mutable + waitUntil que guarda promesas (alias en pruebas)
    ├── lib/server/ingest/
    │   ├── errors.ts                # códigos y mensajes (contracts/ingest-api.md)
    │   ├── body.ts                  # declaredLengthTooLarge + readBodyLimited (1 MB)
    │   ├── auth.ts                  # token → { tokenId, projectId, projectSlug }
    │   ├── plan.ts                  # cálculo puro: lecturas → { snapshot, project?, specStates, events }
    │   ├── service.ts               # handleIngest({ db, rateLimiter, request, now })
    │   ├── test-fixtures.ts         # cliente, proyectos y token sobre createTestD1 (solo pruebas)
    │   └── *.test.ts
    └── routes/api/ingest/+server.ts # POST + fallback 405: env de cloudflare:workers → handleIngest

templates/
├── README.md                        # cómo adoptarlo (reescrito)
├── avances.yml                      # ejemplo comentado (§2)
├── github-workflow.yml              # §4.2
└── avances.mjs                      # GENERADO por pnpm bundle
```

**Structure Decision**: la de `AGENTS.md`. El servicio de ingesta separa el cálculo puro (`plan.ts`,
probado sin base) de la escritura (`service.ts`, probado contra D1 local). `templates/README.md` ya
nombraba `workflow.yml`; se usa `github-workflow.yml` de §4.2 y se corrige el README.

## Decisiones de implementación

1. **Esquemas estrictos y mensajes propios** (data-model §1, §3). `z.strictObject`; `formatIssues`
   traduce los `issue.code` de zod 4 a español con la ruta (`etapas[0].specs[1].id`). Ids únicos y
   nombres de etapa únicos con `superRefine`. `tecnico: true` fuerza `detalle: false` con `.transform`.
2. **YAML** (R2): `parseDocument` → `doc.errors` con línea → `toJS()` → zod. Solo en el CLI.
3. **Lectura de specs en el CLI** (`repo.ts`): lista los directorios directos de `specs/` (sin los
   que empiezan con `.`); por cada spec a enviar lee `spec.md`, `plan.md`, `tasks.md` si existen y
   llama a `readSpec` de core. Omite `items` si la entrada tiene `detalle: false` (ya lo es si
   `tecnico`).
4. **Lógica de ramas** (§4.1, R7) en `git.ts` + `push.ts`, con cada paso de la cadena de respaldo
   reportado en `stderr` ("Base: GITHUB_EVENT_BEFORE abc123" / "Base: merge-base con origin/main" /
   "Sin base: se envían todos los specs"). Un spec del diff cuya carpeta ya no existe se reporta como
   aviso y no se envía.
5. **`run(args, deps)` inyectable**: `deps = { cwd, env, fetch, sleep, now }` para probar sin red ni
   esperas. `index.ts` conserva `isMain()` de 001.
6. **Bundle** (R3): `scripts/bundle.ts` exporta `buildBundle(): Promise<string>`; `pnpm bundle`
   escribe `templates/avances.mjs`. `bundle.test.ts`: (a) igual al archivo versionado; (b) copiado a un
   directorio temporal sin `node_modules`, corre `--version`, `validar` y `push --dry-run` sobre un
   repo de prueba. La versión sale de `packages/cli/package.json` (sube a 0.1.0).
7. **Servicio de ingesta**: `+server.ts` solo hace `handleIngest({ db: getDb(env.DB), rateLimiter:
   env.INGEST_RATE_LIMITER, request, now: Date.now() })` y devuelve su `Response`, y exporta un
   `fallback` que responde `405 method_not_allowed` en JSON con `Allow: POST`. `handleIngest` sigue
   el orden de `contracts/ingest-api.md` (T45): `413` por `Content-Length`, `401`, `429`, lectura con
   tope (`413`), `400`, `403`, `400 missing_config`, `403`, `400 unknown_spec`; todo dentro de un
   `try/catch` que responde `500 internal_error`. Lecturas: token+proyecto (1 consulta con join),
   `spec_states` de los ids del payload (1 consulta `inArray`). `plan.ts` produce las sentencias;
   `service.ts` arma el `db.batch([...])`.
8. **Upsert de `spec_states`**: `insert(...).onConflictDoUpdate({ target: [projectId, specId], set
   })` (verificado en los tipos de Drizzle 0.45.4).
9. **Saneado** (R11): antes de guardar, `items` se quitan si la config efectiva dice `detalle: false`
   para ese spec, cada `text` pasa por `cleanTaskText` y cada `phase` por `cleanPhase`. El snapshot
   guarda el payload saneado.
10. **Tokens a core** (R6): `token.ts` con `createIngestToken`, `hashIngestToken`,
    `INGEST_TOKEN_PATTERN`, sin `Buffer` (el Worker no tiene `nodejs_compat`): base64url con `btoa` y
    hash con `crypto.subtle`; el seed los importa (verificado: `tsx` 4.23.15 resuelve `@avances/core`
    con sus imports `.ts`). `schema.ts` no importa de
    core (ver contracts/core-api.md); una prueba compara `SPEC_STATUSES`.
11. **Plantillas**: `templates/github-workflow.yml` = §4.2 con `actions/checkout@v7` y
    `actions/setup-node@v7` (R9). `.github/workflows/avances.yml` del portal = la plantilla con
    `run: node templates/avances.mjs push ...`. `templates/avances.yml` = ejemplo de §2 con
    comentarios en español.
12. **Contrato** (en este PR): §3.1/§3.2 (recorte, T44), §4.2 (acciones v7), §5/§5.1 (orden,
    límites, `405`, `500`, T45), §6 (formas de `detail_json`, data-model §4) y `templates/README.md`.
13. **Recorte de textos** (T44, R10): paso 7 de §3.2 en `cleanTaskText` (499 + `…`) y `cleanPhase`
    (299 + `…`), los dos idempotentes. El CLI recorta al leer y el portal vuelve a aplicarlos al
    sanear; los límites de `ingestPayloadSchema` (500 y 300) no cambian.

## Coordinación con 002

002-acceso se implementa en paralelo y también necesita D1 y `cloudflare:workers` en las pruebas del
portal. Este acuerdo es idéntico en los dos specs.

- **A1. Un solo arnés de D1 de pruebas**: `apps/portal/src/lib/server/testing/d1.ts`, que exporta
  `createTestD1(): Promise<{ db: D1Database; dispose(): Promise<void> }>`, con
  `getPlatformProxy({ persist: false, remoteBindings: false })` y aplicando `migrations/*.sql`
  partidas por `--> statement-breakpoint`. Los datos de prueba de cada spec van en helpers propios
  encima (002: usuarios/proyectos; 003: cliente, proyecto y token), nunca dentro de `d1.ts`. Los dos
  specs crean `d1.ts` con esta misma interfaz; quien haga merge segundo conserva una sola versión.
  En 003 el helper propio es `apps/portal/src/lib/server/ingest/test-fixtures.ts`.
- **A2. Un solo mecanismo para `cloudflare:workers` en pruebas**: alias de Vite en el bloque `test`
  del proyecto `server` de `vite.config.ts` (solo en pruebas, no en dev) hacia
  `apps/portal/src/lib/server/testing/cloudflare-workers.ts`, que exporta un `env` mutable (cada
  prueba lo llena con la D1 del arnés, el buzón falso de `EMAIL` y las vars) y un `waitUntil` que
  guarda las promesas para que la prueba pueda esperarlas. Nada de `vi.mock('cloudflare:workers')`.
  003 llena `env.DB` y `env.INGEST_RATE_LIMITER` (un doble); no usa `EMAIL`.
- **A3. Validación de correo en `packages/core`**: `packages/core/src/email.ts` con `emailSchema`
  (zod) y `normalizeEmail` (trim + minúsculas). La escribe 002; 003 no la necesita. `zod` va en
  `packages/core` con la versión 4.6.7 (los dos specs la agregan a core con la misma versión); el
  portal no agrega zod propio para esto.
- **A4.** `handleAuth` (002) no crea la instancia de Better Auth ni lee sesión en `/api/ingest` ni en
  `/api/admin`: esas rutas se autentican por token.
- **A5.** Cambios en `vite.config.ts` y `package.json` en bloques separados y mínimos. Quien haga merge
  segundo resuelve los choques en `docs/ESTADO.md`, `decisiones.md`, la cabecera de
  `especificacion-tecnica.md` y el lockfile (`pnpm install`), y lo anota en su handoff.

## Riesgos sin confirmar

| Riesgo | Por qué no se cerró | Cómo cerrarlo en la implementación |
|---|---|---|
| `getPlatformProxy` + `persist: false` en Vitest dentro del proyecto `server` del portal | Probado con un script de Node, no dentro de Vitest (que carga `vite.config.ts` con el plugin de SvelteKit) | Primera tarea de la fase de ingesta: `testing/d1.test.ts` abre `createTestD1()`, migra y consulta. Si falla dentro de Vitest, avisar al orquestador antes de cambiar nada (afecta a 002 por A1); la salida prevista es un proyecto de Vitest aparte sin plugins para `src/lib/server/**`, anotado en el handoff. |
| Líneas reales de `tasks.md` más largas que los topes del payload | Encontrado en la revisión: `specs/001-base/tasks.md` tiene una línea de 1050 caracteres; resuelto con el recorte de T44, sin probar todavía sobre el repo completo | `templates.test.ts` corre `push --all --dry-run` sobre la raíz del portal y exige código 0 y un payload que cumple `ingestPayloadSchema` (FR-029). |
| Importar `wrangler` en pruebas desde Vitest puede ser lento o pesado (~1 s por archivo) | No medido dentro de la suite | Un solo proxy por archivo de prueba (`beforeAll`), base limpia por prueba con `DELETE` de las tablas de dominio. |
| Determinismo del bundle entre máquinas (rutas absolutas en comentarios o nombres) | Solo se generó en esta máquina | `bundle.test.ts` corre en CI (Linux) y en local; si difieren, quitar comentarios legales/rutas (`legalComments: 'none'`, `sourcemap: false`) y volver a comparar. |
| esbuild incluye todo `zod` (~700 KB) aunque se use poco | Tamaño aceptado, no optimizado | Si pesa mucho para el repo del cliente, probar `zod/mini`; no bloquea. |
| `INGEST_RATE_LIMITER` local no cuenta igual que en producción | El binding local responde `success: true` | La regla de 429 se prueba con un doble; en producción se comprueba con el primer proyecto real (anotar en el handoff). |
| Peticiones sin token válido no tienen rate limit (cada una hace 1 lectura indexada en D1) | Decisión consciente (§5.1 limita por token) | Se acepta para la v1; si aparece abuso, agregar un rate limit por IP con el mismo binding (decisión nueva). |
| Condición de carrera de T21 | Aceptada por decisión | Sin acción. |
| Lockfile, `vite.config.ts`, `testing/` y `seed-local.ts` compartidos con 002 en paralelo | 002 puede agregar dependencias, tocar el seed o crear el arnés primero | Acuerdo A1 a A5: misma interfaz, bloques mínimos; el segundo en hacer merge resuelve y lo anota en su handoff. 003 no toca `schema.ts` ni `hooks.server.ts`. |

## Pendientes fuera de alcance

- `.github/workflows/ci.yml` de 001 sigue en `actions/checkout@v4` y `actions/setup-node@v4` (y
  `actions/cache@v4`), mientras que las plantillas de 003 usan v7 (research R9). 003 no lo toca; se
  anota en el handoff para un cambio aparte.

## Complexity Tracking

Sin violaciones de la constitución.
