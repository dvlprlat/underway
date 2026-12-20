# Implementation Plan: Conexión del repositorio con GitHub

**Branch**: `009-conexion-github` | **Date**: 2026-12-14 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/009-conexion-github/spec.md`

**Implementa (decidido por el dueño)**: Claude Code, Opus 5.5 · `high` (nivel Alto: firmas, llaves,
acceso a repos privados). Revisión independiente: Opus 5.5 · `high` (W3). Leer `AGENTS.md` primero y
luego `docs/handoff/003-ingesta.md`, `docs/handoff/005-admin.md`, `docs/handoff/007-admin-web.md` y
`docs/handoff/008-ayuda-admin.md`. **Una tarea por commit**, marcada en ese mismo commit.

## Summary

El portal se conecta a GitHub como una App de "solo lectura". El desarrollador la instala y elige los
repos en GitHub; el admin asigna repo → proyecto en `/admin/proyectos/[slug]`. Desde ahí, cada push
dispara un aviso firmado (webhook) y el portal lee de GitHub solo `.avances.yml` y `specs/*/tasks.md`
de lo que cambió. Arma el mismo `IngestPayload` que manda el CLI y lo guarda por el mismo camino que
`/api/ingest` (R1). El método con token no cambia.

Piezas:

- **Core**: `parseAvancesYaml` y `toPayloadSpec` pasan del CLI a `packages/core` (principio VI); el
  CLI las importa sin cambiar su salida.
- **Ingesta**: `applyIngest` se extrae de `handleIngest` sin cambiar `/api/ingest`; registra el origen
  (`snapshots.source`).
- **GitHub** (`apps/portal/src/lib/server/github/`): configuración, JWT con la llave PKCS#1,
  cliente REST, lector con lista permitida de rutas, comparación de árboles para saber qué cambió
  (R4), sincronización de instalaciones y conexiones.
- **Webhook** `POST /api/github/webhook`: firma antes de todo, entregas sin repetir, push en
  `waitUntil` (T104) e instalaciones antes de responder.
- **Admin**: sección "Repositorio de GitHub" con conectar, volver a leer, actualizar lista y
  desconectar (con confirmación), estado y errores en español; la guía de 008 presenta los dos
  métodos.
- **Datos**: una migración aditiva con 4 tablas y una columna.
- **Docs**: guía de registro de la App, guía para el desarrollador, contrato técnico, `AGENTS.md`.

## Technical Context

**Language/Version**: TypeScript 6.0.3 (estricto), Node 24, Workers con `compatibility_date`
2026-12-08.

**Primary Dependencies**: SvelteKit 3.5.0 + Svelte 5.60.2, `@sveltejs/adapter-cloudflare` 9.0.1,
wrangler 4.171.1 (workerd 1.20261203.1), drizzle-orm 0.45.4 / drizzle-kit 0.31.11, zod 4.6.7, Paraglide.
Nueva dependencia de `packages/core`: `yaml` 2.9.1 (ya la usa el CLI). Sin SDK de GitHub
(`fetch` + WebCrypto).

**Storage**: D1. Migración aditiva `0001_conexion_github.sql` (`data-model.md`).

**Testing**: Vitest 5.1.2 (core, cli, portal con `createTestD1`), con un falso de GitHub inyectado
como `fetch` (R14); Playwright y Lighthouse solo para la sección nueva de `/admin`.

**Target Platform**: Cloudflare Workers (Workers Paid), dominio `avances.astel.mx`.

**Project Type**: monorepo web (portal SvelteKit + paquetes `core` y `cli`).

**Performance Goals**: aviso respondido en < 1 s; push visible en el portal en < 1 min (SC-002); una
lectura típica con ~8 peticiones a GitHub y una completa de 50 specs con ~60, dentro de los 30 s de
`waitUntil` (V10).

**Constraints**: GitHub exige 2xx en 10 s y no reenvía solo (V8); 10 000 subpeticiones y 6
conexiones simultáneas por invocación (V10); 100 parámetros por consulta en D1 (V12); secretos de
hasta 5 KB; migraciones solo aditivas; nada de servicios nuevos aparte de GitHub (T118).

**Scale/Scope**: una instancia con decenas de proyectos y una o pocas instalaciones; repos con hasta
500 specs (límite de T45).

## Constitution Check

*GATE: antes de Phase 0 y otra vez después del diseño.*

| Principio | Cumplimiento |
|---|---|
| I. Transparencia | Mismo cálculo y eventos que la ingesta (R1); las fallas se ven en `/admin` (R11) y el avance no se maquilla. ✅ |
| II. Nada se queda fuera | `checkCoverage` corre igual que en el CLI: una carpeta de `specs/` sin entrada hace fallar la lectura (`coverage_missing`). Los enlaces simbólicos fallan en lugar de ocultarse (R5). ✅ |
| III. No se envía ni se guarda (2.0.0) | Dos barreras: `toPayloadSpec` y `sanitizePayload`; lista permitida de rutas en el lector; nada de contenido en registros (R9, R5). Prueba SC-005. ✅ |
| IV. Aislamiento | Un repo solo escribe en su proyecto (unicidad en `github_connections` y `project_mismatch`); todas las actions con `adminAction`; viewer → 404 (SC-007). ✅ |
| V. Mínima fricción | La vista del cliente no cambia; el alta del repo pasa de 5 pasos a 2 decisiones en GitHub y 2 en el portal. ✅ |
| VI. Una sola lógica | Parseo de YAML y armado de `PayloadSpec` en core, usados por CLI y portal; guardado único `applyIngest` (R1). ✅ |
| VII. Contratos explícitos | Especificación técnica actualizada en este plan (§1, §4.3, §5.4, §6, §9, §10, §11); el payload y `.avances.yml` no cambian (`schemaVersion` 1); migración aditiva. ✅ |
| VIII. Pruebas sobre el dominio | Pruebas de core para `parseAvancesYaml` y `toPayloadSpec`; integración de la frontera (firma, admin, aislamiento) y comparativa CLI/App (R14). ✅ |
| IX. Sin servicios nuevos sin decisión | GitHub (App y API REST) es un servicio externo nuevo para el portal: decisión T118, con el diseño elegido por el dueño. Sin Queues (T104). ✅ |
| X. Handoff | Handoff, `ESTADO.md` y tareas marcadas commit a commit. ✅ |

Sin violaciones; "Complexity Tracking" vacío.

## Project Structure

### Documentation (this feature)

```text
specs/009-conexion-github/
├── spec.md
├── plan.md                 # este archivo
├── research.md             # verificación V1–V19 y decisiones R1–R17
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── webhook.md          # POST /api/github/webhook
│   ├── github-reading.md   # core nuevo, applyIngest, módulos github/
│   ├── admin-github.md     # sección de /admin y textos
│   └── github-app.md       # registro de la App (base de la guía)
├── checklists/requirements.md
└── tasks.md                # /speckit-tasks
```

### Source Code (repository root)

```text
packages/core/src/
├── yaml.ts (+ test)                 # parseAvancesYaml (nuevo; dependencia yaml)
├── payload-spec.ts (+ test)         # toPayloadSpec (nuevo)
└── index.ts                         # exporta lo nuevo
packages/cli/src/
├── repo.ts, push.ts                 # usan core; misma salida
templates/avances.mjs                # regenerado (pnpm bundle)

apps/portal/
├── migrations/0001_conexion_github.sql (+ meta)
├── wrangler.jsonc                   # vars GITHUB_APP_CLIENT_ID, GITHUB_APP_SLUG ("" hasta registrar)
├── .dev.vars.example                # las cuatro piezas, comentadas
├── worker-configuration.d.ts        # pnpm gen
├── scripts/local-config.ts          # genera wrangler.local.jsonc (ignorado por git, T129)
├── messages/es.json                 # admin_github_*, admin_guide_method_*, admin_error_* nuevos
└── src/
    ├── lib/server/db/schema.ts      # 4 tablas + snapshots.source
    ├── lib/server/ingest/service.ts # applyIngest + handleIngest delega
    ├── lib/server/ingest/plan.ts    # tokenLastUsedAt opcional según origen
    ├── lib/server/auth/hook.ts      # isTokenRoute incluye /api/github/
    ├── lib/server/platform.ts       # getGithubDeps()
    ├── lib/server/github/           # config, jwt, client, reader, read-repo, sync, connections, webhook (+ tests, fake-github.ts)
    ├── lib/server/admin/errors.ts   # códigos nuevos
    ├── lib/components/admin/GithubSection.svelte (+ RepoGuide con los dos métodos)
    ├── routes/api/github/webhook/+server.ts (+ server.test.ts)
    └── routes/admin/proyectos/[slug]/+page.server.ts, +page.svelte
├── e2e/admin.e2e.ts, e2e/lighthouse.ts

docs/
├── guias/github-app.md              # registro de la App (contracts/github-app.md)
├── contexto/especificacion-tecnica.md, decisiones.md
├── handoff/009-conexion-github.md, ESTADO.md
templates/README.md                  # "Conectar con la App de GitHub" como camino principal
AGENTS.md                            # regla 4 y stack (GitHub App)
```

**Structure Decision**: se respeta la estructura del monorepo. Todo lo de GitHub vive en
`apps/portal/src/lib/server/github/` y solo `platform.ts` y las rutas importan `cloudflare:workers`.
Lo de dominio va a `packages/core`.

## Fases de implementación (para `/speckit-tasks`)

1. **Base**: migración y esquema; `applyIngest` (refactor con las pruebas de 003 intactas); core
   (`parseAvancesYaml`, `toPayloadSpec`) y CLI sobre core, con bundle regenerado; configuración de la
   App, JWT y cliente REST con el falso de GitHub.
2. **US1 (P1) · Conectar y leer**: lector y comparación de árboles, `readRepo` en modo completo,
   sincronización de instalaciones ("Actualizar lista"), servicios de conexión y la sección de
   `/admin` (conectar, estado). Es el MVP.
3. **US2 (P1) · Avisos de push**: ruta del webhook (firma, entregas, eventos), elección de base (R4),
   `waitUntil`, regla 3 de punta a punta y prueba comparativa CLI/App.
4. **US3 (P2) · Estado y errores**: errores traducidos, «Volver a leer todo» y autocurado.
5. **US4 (P2) · Bajas**: avisos de instalación (R10), `no_access`, reactivación y desconectar con
   confirmación.
6. **US6 (P2) · Instancia propia**: guía `docs/guias/github-app.md`, `.dev.vars.example`, sección
   oculta sin configuración, `templates/README.md`.
7. **US5 (P3) · Compatibilidad**: aviso de dos caminos; la suite completa de 003, 005 y 007 en verde.
8. **Cierre**: contrato técnico, `AGENTS.md`, e2e y accesibilidad, quickstart §1 a §3, handoff y
   `ESTADO.md`.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| El refactor de `handleIngest` cambia una respuesta de `/api/ingest` | Las pruebas de 003 no se tocan; `applyIngest` se extrae primero y se prueba con ellas antes de usarlo en la App. |
| `tree_sha` con SHA de commit no documentado | Se pide el commit primero (`git/commits/{sha}` → árbol), R4. |
| La comparación `{rama}...{sha}` con SHA no está clara en la doc (V14) | Ante `404`/`422`, lectura completa de la rama (como el CLI sin base). Se prueba con la App real (quickstart §4). |
| Llave PKCS#1 en WebCrypto (V1) | Conversión a PKCS#8 probada con llaves generadas en los dos formatos; quickstart §4 con la llave real. |
| `wrangler secret put` con PEM de varias líneas (V18) | La llave también se acepta con `\n` escritos; la guía da las dos formas. |
| Lectura en `waitUntil` cortada a los 30 s | Marca `read_started_at`; con más de 45 s cuenta como `timeout`, se ve en `/admin` y la siguiente lectura es completa (R3, T104, T120). |
| Dos lecturas solapadas y la más vieja se corta mientras la nueva termina bien: el `timeout` no se detecta (T120) | Aceptado; el siguiente push que toque esos specs o «Volver a leer todo» lo corrige. |
| Reenvío manual de un aviso viejo después de una lectura más nueva (T126) | Aceptado; la siguiente lectura lo corrige. |
| App instalada en una cuenta con nombre parecido (T124) | Cuenta y tipo destacados; conectar es manual. Sin lista de cuentas permitidas en este spec (aceptado). |
| Repo con más de 150 specs (T125) | La lectura completa solo desde «Volver a leer todo»; el umbral se mide en el quickstart §5. |
| `secrets.required` hace que en local se descarten las secretas de GitHub (comprobado) | Copia local generada con sus nombres; producción sin cambios (T129). T002 lo verifica en `dev` y `preview`. |
| Fallo heredado de 003: consultas de más de 100 parámetros en D1 (comprobado el límite) | T007 trocea eventos y `spec_states` dentro del mismo `batch` (T130). |
| Dos pushes seguidos terminan en desorden | Riesgo aceptado como T21; el siguiente push corrige. |
| Muchos repos ajenos en la lista (App pública) | La lista muestra la cuenta de cada repo; conectar exige elegir a mano (T101). |
| Formato nuevo del token de instalación (V7) | Ninguna validación de largo o prefijo. |
| Valores de la App de Astel en `wrangler.jsonc` antes del merge | El dueño registra la App y pasa client ID y nombre corto (no son secretos); sin ellos la sección queda oculta y el merge no rompe nada. |

## Complexity Tracking

Sin violaciones de la constitución que justificar.
