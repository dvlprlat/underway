# Handoff · 003-ingesta

- **Estado:** Terminado (pendiente de revisión del orquestador y merge del dueño)
- **Rama:** `003-ingesta` · **Merge a main:** pendiente
- **Agente y nivel:** Claude Code, Opus 5.5, esfuerzo `high` (worker de Orca)
- **Desbloquea:** 004-portal y 005-admin (junto con 002-acceso)

## Qué quedó hecho

Las 48 tareas de `specs/003-ingesta/tasks.md` quedaron marcadas, cada una en el commit que la implementa.

- **`packages/core`** (`@avances/core`, + `zod` 4.6.7): toda la lógica de dominio, solo con APIs web
  (corre en Node y en el Worker, que no tiene `nodejs_compat`). API pública en `src/index.ts`
  (`specs/003-ingesta/contracts/core-api.md`):
  - `config.ts`: `avancesConfigSchema` (objetos estrictos, ids únicos en todo el archivo, nombres de
    etapa únicos, `tecnico` → `detalle: false`, valores por defecto).
  - `issues.ts`: `formatIssues` traduce los issues de zod 4 a español con ruta (`etapas[1].specs[0].id`).
  - `tasks.ts` (§3.1), `clean.ts` (§3.2 con el recorte de T44, idempotente), `status.ts` (§3.3),
    `spec-reading.ts` (`readSpec`), `coverage.ts` (`checkCoverage`, `specEntries`).
  - `payload.ts`: `ingestPayloadSchema` con los límites de T45 y el mensaje de `schemaVersion` (T43).
  - `progress.ts` (§3.4): `percentOf`, `specProgress`, `stageProgress`, `projectProgress`.
  - `events.ts`: `diffSpec`, `diffStageDates`, `projectStatusChange` (T22, T41, T42).
  - `token.ts`: `createIngestToken`, `hashIngestToken`, `INGEST_TOKEN_PATTERN` (movidos desde el seed).
  - `fixtures/spec-kit-tasks.md`: 25 líneas reales de Spec Kit (incluida la T020 de 1050 caracteres).
- **`packages/cli`** (`@avances/cli` 0.1.0, + `yaml` 2.9.1, dev `esbuild` 0.28.2): `avances --version`,
  `validar` y `push [--all] [--base <sha>] [--dry-run]` (`src/args.ts`, `repo.ts`, `validar.ts`,
  `git.ts`, `push.ts`, `http.ts`); `run(args, deps)` con `cwd`, `env`, `fetch`, `sleep` y `now`
  inyectables. `scripts/bundle.ts` genera `templates/avances.mjs` (`pnpm bundle`, ~700 KB).
- **`apps/portal`**:
  - `POST /api/ingest` en `src/routes/api/ingest/+server.ts` (más `fallback` → `405` en JSON con
    `Allow: POST`), sobre `src/lib/server/ingest/`: `errors.ts`, `body.ts` (tope de 1 MB por cabecera
    y por bytes leídos), `auth.ts` (token por hash, solo no revocados), `plan.ts` (comprobaciones 6 a 9
    y cálculo puro de todas las filas) y `service.ts` (`handleIngest`: orden de T45, un solo
    `db.batch()`, `500 internal_error` ante cualquier excepción).
  - Pruebas compartidas con 002 en `src/lib/server/testing/` (ver "Coordinación con 002").
  - `scripts/seed-local.ts` importa `createIngestToken` de core (misma interfaz y comportamiento).
- **`templates/`**: `avances.mjs` (generado), `github-workflow.yml` (§4.2 con acciones v7),
  `avances.yml` (ejemplo comentado en español) y `README.md` (guía de adopción reescrita).
- **`.github/workflows/avances.yml`**: el portal se reporta a sí mismo con `templates/avances.mjs`.
- **Contrato**: `docs/contexto/especificacion-tecnica.md` §2, §3.2, §4.1 y §5.1 con las precisiones de
  la implementación (ver Desviaciones).
- **Pruebas**: 317 en total (core 138, cli 74, portal 105). Incluyen la ingesta contra D1 local real
  (escenarios 1 a 19 de US3, con `countIngestRows` en cada rechazo, SC-005) y la prueba de ramas de
  punta a punta (US4, SC-003) con el CLI real entregando sus peticiones a `handleIngest`.

## Cómo probarlo

```sh
pnpm install
pnpm check && pnpm test && pnpm lint
pnpm bundle && git status --short           # sin cambios: templates/avances.mjs ya está al día
node templates/avances.mjs validar          # Configuración válida: 7 specs en 6 etapas. (+ avisos)
node templates/avances.mjs push --all --dry-run > /dev/null   # código 0
pnpm db:migrate:local && pnpm db:seed:local # imprime el token de demo
pnpm dev
```

Después, `specs/003-ingesta/quickstart.md` §4 y §5 (repo de prueba y envío real con `AVANCES_URL` y
`AVANCES_TOKEN`).

Verificación desde un clon limpio (`git clone` local de la rama, 2026-12-08):

| Comando | Resultado | Tiempo |
|---|---|---|
| `pnpm install --frozen-lockfile` | OK | 3 s |
| `pnpm check` | 0 errores, 0 avisos | 18 s |
| `pnpm test` | core 138, cli 74, portal 105 pruebas en verde | 33 s (portal ~20 s; `service.test.ts` ~7 s, ramas ~1,4 s) |
| `pnpm lint` | Prettier y ESLint sin problemas | 23 s |
| `pnpm db:migrate:local` / `db:seed:local` | siguen funcionando (el seed imprime el token) | |

Quickstart recorrido a mano con `pnpm dev`: `push --all` del repo de prueba → "Enviado: 2 specs
(001-setup, 002-catalogo), 2 eventos."; en la D1 local, `001-setup` `in_progress` 2/1 con textos
limpios y `002-catalogo` `defining`; `401`, `400` (`schemaVersion: 2`), `405` y `413` por cabecera
responden JSON con `x-robots-tag: noindex`.

## Decisiones tomadas durante la implementación

- **Limpieza hasta un punto fijo** (`clean.ts`): los pasos 1 a 7 de §3.2 se aplican hasta que el texto
  no cambia (a lo más unas pocas pasadas). Garantiza `clean(clean(x)) === clean(x)` aun en casos raros
  (un recorte que deja media URL, `[P] T001 ...`, `T001 T002 ...`). Los pasos 1 y 2 se repiten juntos.
- **Marcas del paso 2**: `[P]`, `[USn]` y `[Story]` se quitan donde estén; las demás `[A-Z]{1,4}\d*`
  solo al inicio (así `Contract test for [endpoint]` conserva su texto).
- **Errores de zod en español sin tocar la configuración global de zod**: `formatIssues` traduce por
  `code`; los checks con mensaje propio (formato de `proyecto` e id de spec, ids repetidos,
  `schemaVersion`, coherencia de `items`) se escriben como `refine`/`superRefine`/`custom`, cuyo
  mensaje se conserva. Better Auth usa el mismo `zod`; por eso no se usó `z.config()`.
- **`--base` inexistente es error** (código 1), no se descarta: lo pidió la persona. Con `--all`,
  `baseCommit` es `null` salvo que también se pase `--base`; sin base posible, `full: true`.
- **`push` sin token no ejecuta git**: valida y sale con 0 antes de mirar la historia, así un repo que
  solo valida nunca falla por git. `--dry-run` sí arma el envío completo, con o sin token.
- **El CLI valida su propio envío** con `ingestPayloadSchema` antes de mandarlo: un spec de más de
  10 000 tareas falla en el CLI con la ruta del campo, no en el portal.
- **Config guardada inválida = sin config** en el portal (`parseStoredConfig`): no debería pasar,
  pero así un `push --all` la repara en lugar de dejar el proyecto atascado en `500`.
- **`detail` de `invalid_payload`**: lista `{ path, message }` en español; con un cuerpo que no es JSON,
  `[{ path: '', message: 'el cuerpo no es JSON válido' }]`.
- **Bundle**: la cabecera de §4 es la primera línea (se quita el `#!` que esbuild deja arriba). No
  contiene rutas absolutas de la máquina. Un comentario en el código no lo desactualiza (se quita al
  minificar); un cambio de código sí (comprobado).
- **Pruebas con D1**: el `beforeAll` que levanta `createTestD1()` tiene 30 s en los archivos de 003
  (en un clon limpio, la primera transformación es lenta). La prueba de enums de `schema.test.ts` usa
  imports estáticos: con `import()` dinámico pasó los 5 s en frío.

## Desviaciones del plan o de la especificación técnica

1. **Prueba del arnés: `testing/d1.integration.test.ts`, no `testing/d1.test.ts`** (T026). 002 ya
   había creado el arnés con ese nombre en su rama; para que el merge no choque, `d1.ts` y su prueba
   son copia exacta de los de `002-acceso` (ver "Coordinación con 002"). La interfaz es la de A1.
2. **Contrato precisado, sin cambiar formatos** (T045, ya aplicado en `especificacion-tecnica.md`):
   §2 (claves desconocidas son error, etapas únicas, espacios al borde), §3.2 (marcas del paso 2, URL
   = `esquema://`, punto fijo), §4.1 (`--base` inexistente, `baseCommit` y `full`), §5.1 (forma de
   `detail` y config guardada inválida). `schemaVersion` sigue en 1; no cambia el payload ni
   `.avances.yml`.
3. **`push` sin token avisa por stderr** (no stdout), como todo aviso según `contracts/cli.md`.

Nada de esto toca el acuerdo A1 a A5.

## Resolución de los riesgos del plan

| Riesgo | Cómo quedó |
|---|---|
| `getPlatformProxy` + `persist: false` dentro de Vitest | **Cerrado.** Corre en el proyecto `server` sin cambios de configuración (~1 s por proxy). No hizo falta un proyecto de Vitest aparte. |
| Líneas reales de `tasks.md` más largas que los topes | **Cerrado.** `templates.test.ts` corre `push --all --dry-run` sobre la raíz del portal: código 0, el envío cumple `ingestPayloadSchema` y ningún texto pasa de 500 (las de 1050 y 676 caracteres salen con 500). |
| Importar `wrangler` en pruebas, lento | **Medido.** Un proxy por archivo (`beforeAll`) y base limpia por prueba con `resetIngestTables`; `service.test.ts` (27 pruebas) tarda ~7 s, toda la suite del portal ~20 s. |
| Determinismo del bundle entre máquinas | **Mitigado.** `legalComments: 'none'`, `sourcemap: false`, sin rutas absolutas en la salida (comprobado con `grep`); idéntico en dos clones de esta máquina. Falta confirmarlo en CI de GitHub (Linux): si difiere, la prueba lo dirá con "Corre pnpm bundle". |
| esbuild incluye todo `zod` | **Aceptado.** ~700 KB; no se probó `zod/mini`. |
| `INGEST_RATE_LIMITER` local no cuenta igual | **Probado con un doble** (`429` y clave = id del token). En producción se comprueba con el primer proyecto real. |
| Peticiones sin token válido sin rate limit | **Aceptado para la v1**: cada una cuesta una lectura indexada en D1. |
| Condición de carrera de T21 | Aceptada por decisión; sin acción. |
| Archivos compartidos con 002 | Ver "Coordinación con 002": copias idénticas, bloques mínimos. |

## Coordinación con 002 (A1 a A5)

- **A1**: `apps/portal/src/lib/server/testing/d1.ts` y `d1.integration.test.ts` son **byte a byte**
  los de la rama `002-acceso` (commit `158cf0c` de su historia; se leyeron con `git show`, sin merge ni rebase). Al hacer merge,
  git ve el mismo contenido y no hay conflicto. Los datos de 003 van aparte en
  `src/lib/server/ingest/test-fixtures.ts` (`seedIngestFixtures`, `resetIngestTables`,
  `revokeToken`, `countIngestRows`).
- **A2**: `testing/cloudflare-workers.ts` y el bloque `alias` del proyecto `server` en
  `apps/portal/vite.config.ts` también son copia exacta de 002 (el import de `fileURLToPath` y el bloque
  `alias` son los de su commit `f647501`; después 002 agregó `server.watch` en otro bloque, que no choca
  con el de 003). Lo nuevo de 003 es `testing/cloudflare-workers.test.ts`. Sin `vi.mock`.
- **A3**: `zod` 4.6.7 en `packages/core/package.json` con el mismo bloque que 002. `email.ts` es de 002.
- **A4**: `/api/ingest` no usa sesión; 002 la salta en `handleAuth`.
- **A5**: cambios mínimos en `package.json` (script `bundle`) y en `apps/portal/package.json`
  (`@avances/cli` en `devDependencies`). Quien haga merge segundo: `pnpm install` para el lockfile y
  resolver `docs/ESTADO.md` (cada spec cambió solo su fila y su línea de bitácora).

## Tareas no completadas o justificadas

Ninguna sin marcar. Notas:

- **T026**: la prueba del arnés se llama `d1.integration.test.ts` (Desviación 1).
- **T023**: el escenario 10 de US2 (config inválida → `push` no envía, código 1) se prueba en el flujo
  completo (`push.test.ts`, bloque "avances push (flujo)"), que llegó con T025.

## Deuda técnica y riesgos

- **Textos de tareas muy técnicas quedan con comas sueltas**: §3.2 quita spans de código con rutas y
  tokens con `/`, pero no la puntuación que los rodeaba (`Crear ( , , ...)`). Es el contrato al pie de
  la letra; las tareas en lenguaje de negocio quedan bien. Si molesta en 006, agregar un paso 5b
  (quitar `( , )` y comas repetidas) con decisión registrada y sin romper la idempotencia.
- **CI no corrido en GitHub**: `bundle.test.ts` y las pruebas de git necesitan `git` (está en
  `ubuntu-latest`); las de D1 levantan workerd local (sin red ni credenciales).
- **`.github/workflows/ci.yml` sigue en `actions/checkout@v4` y `actions/setup-node@v4`** (y
  `actions/cache@v4`), mientras las plantillas usan v7 (research R9). Fuera de alcance: cambio aparte.
- **`wrangler` avisa "Missing required secrets"** al levantar el proxy en pruebas; no afecta.

## Lo que el siguiente agente necesita saber

- **004 (portal)**: usa `specProgress`, `stageProgress`, `projectProgress` y `percentOf` de
  `@avances/core` con un `Map<specId, { status, total, done }>` armado desde `spec_states`; un spec de
  la config sin fila es `not_started`. La config vigente está en `projects.config_json` (salida
  normalizada de `avancesConfigSchema`: `tecnico`/`detalle` siempre presentes). `items_json` es `NULL`
  en técnicos y `detalle: false`.
- **005 (admin)**: genera tokens con `createIngestToken()` de core (guarda `hash` y `prefix`, muestra
  `token` una vez). `admin proyecto estado` escribe `projects.status` y `closed_at`; ojo con T41: la
  **primera** config con `estado: activo` reabre un proyecto cerrado sin config (caso límite
  aceptado). Lo mismo pasa si la `config_json` guardada ya no cumple el esquema: el portal la trata
  como ausente (`parseStoredConfig`), así que la siguiente config con `estado: activo` también reabre
  un proyecto cerrado por admin. Si 005 escribe o migra `config_json`, que sea siempre la salida de
  `avancesConfigSchema`. `admin spec reiniciar` = borrar la fila de `spec_states`.
- **006 (avisos)**: formas de `events.detail_json` en §6. Un `push --all` inicial genera un
  `status_changed` por spec (de `not_started` a su estado); 003 los guarda todos. Orden de eventos de
  un envío: por spec (`tasks_*` antes que `status_changed`) y luego `date_changed`.
- **Para probar el portal con D1**: `createTestD1()` en `beforeAll` (con 30 s), datos propios encima,
  y `env` del módulo falso de `cloudflare:workers` (ver `routes/api/ingest/server.test.ts`).
- **Cualquier cambio en `packages/cli` o `packages/core`** exige `pnpm bundle` y versionar
  `templates/avances.mjs`; si no, `pnpm test` falla con "Corre pnpm bundle".
