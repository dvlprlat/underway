# Handoff · 009-conexion-github

- **Estado:** Integrado y desplegado; App real probada en producción (T052, 2026-12-19)
- **Rama:** `009-conexion-github` · **Merge a main:** PR #17 (App activada en PR #18)
- **Agente y nivel:** Claude Code, workers de Orca: Opus 5.5 · `high` (T001 a T046) y Sonnet 5.5 (T047 a T054)
- **Desbloquea:** ninguno

## Qué quedó hecho

54 de 54 tareas de `specs/009-conexion-github/tasks.md`. El portal puede leer repos conectados con una GitHub App, además del envío con token de ingesta.

- **Core:** `packages/core/src/yaml.ts` (`parseAvancesYaml`, `declaredIdsOf`) y `payload-spec.ts` (`toPayloadSpec`). El CLI las usa (`repo.ts`, `push.ts`); bundle regenerado, CLI sigue en 0.2.0.
- **Ingesta:** `apps/portal/src/lib/server/ingest/service.ts` → `applyIngest`, guardado único para los orígenes `token` y `github`.
- **Corrección heredada de 003 (T130):** D1 rechaza más de 100 parámetros por consulta, así que un envío con 13 o más eventos, o más de 100 specs, fallaba. `applyIngest` inserta `events` de 12 en 12 y lee `spec_states` de 99 en 99, dentro del mismo `batch`, sin cambiar respuestas de `/api/ingest`. Pruebas en `ingest/apply.integration.test.ts`.
- **GitHub (`apps/portal/src/lib/server/github/`):** `config.ts`, `jwt.ts`, `client.ts`, `reader.ts` (lista permitida y `chooseBase`), `read-repo.ts` (lectura completa, push, autocurado, estados, T120), `sync.ts` (`syncInstallations`, `applyInstallationEvent`), `connections.ts`, `section.ts` (datos de la página, solo D1), `webhook.ts`, `errors.ts`, `deps.ts`; para pruebas, `fake-github.ts` y `test-fixtures.ts`. Ruta: `src/routes/api/github/webhook/+server.ts`. `getGithubDeps()` en `lib/server/platform.ts`.
- **Admin:** actions `conectarRepo`, `actualizarRepos`, `releerRepo` y `desconectarRepo` en `src/routes/admin/proyectos/[slug]/+page.server.ts`; `GithubSection.svelte`, `github-text.ts` y `RepoGuide.svelte` (con `withApp`). Códigos nuevos en `lib/server/admin/errors.ts` (`PortalAdminErrorCode`; `/api/admin` sigue solo con los de 005).
- **Datos:** `apps/portal/migrations/0001_conexion_github.sql`, solo aditiva (cuatro tablas y `snapshots.source`); aplicada solo en local.
- **Docs:** `docs/guias/github-app.md`, `templates/README.md`, especificación técnica, `AGENTS.md`, constitución 2.1.0 (T131).

## Cómo probarlo

Desde un clon limpio, con Node 24 y pnpm 12.26.0. Las suites pesadas van una a la vez (14 GB de RAM); antes de cada una, `pgrep -af "(bin/vitest|playwright|lighthouse)"`.

```sh
pnpm install --frozen-lockfile
pnpm db:migrate:local && pnpm db:seed:local
pnpm check
VITEST_MAX_WORKERS=2 pnpm test
pnpm lint
pnpm bundle && git status --short        # sin cambios
pnpm test:e2e                            # necesita apps/portal/.dev.vars.e2e
# a11y: terminal 1
cd apps/portal && AVANCES_ENV_FILE=.dev.vars.e2e pnpm dev --port 5174 --strictPort
# a11y: terminal 2
pnpm test:a11y
```

`apps/portal/.dev.vars.e2e` está ignorado por git: lleva `BETTER_AUTH_SECRET`, `ADMIN_TOKEN`, `PUBLIC_ORIGIN=http://localhost:5174` y una App de prueba (client ID, nombre corto, llave RSA generada con openssl en una línea con `\n` y secreto del webhook aleatorio). El job `navegador` de `.github/workflows/ci.yml` muestra cómo generarlo.

### Resultados

| Tarea | Resultado |
|---|---|
| T001 (punto de partida) | `pnpm check` 0/0; core 212, cli 110, portal 541 (863) |
| T045 (compatibilidad) | Ingesta 51, `/api/ingest` 4, admin 58, rutas de admin 41, CLI 110. De las pruebas de 003, 005 y 007 solo cambian las que nombra el plan |
| T048 | `pnpm check` 0 errores y 0 avisos; core 223, cli 110, portal 765 (1098); `pnpm lint` en verde; `pnpm bundle` sin cambios |
| T049 | `pnpm test:e2e` 14/14 |
| T050 | Accesibilidad 100 en móvil y escritorio para `/p/demo`, `/admin` y `/admin/proyectos/demo` (con la sección de GitHub) |
| T051 sin App | Webhook `404` JSON con `x-robots-tag: noindex`; `/admin/proyectos/demo` responde 200 sin la sección |
| T051 con App de prueba | `ping` firmado `200`; firma alterada `401` |
| T051 en `preview` (4173) | `ping` con `Content-Type: application/json` y sin `Origin`: `200`, sin `403` de CSRF; firma alterada `401` |
| T052 | Hecha en producción el 2026-12-19 (ver abajo) |

En T048 falló una prueba de 001 (`lib/server/testing/d1.integration.test.ts`) porque tenía la lista fija de tablas sin las cuatro de 009. Se actualizó la lista; no era un fallo del código.

En T051, el caso "sin App" se corrió con un archivo de variables temporal (piezas de GitHub vacías) en `AVANCES_ENV_FILE`, puerto 5174, en lugar de `.dev.vars`.

## Decisiones tomadas durante la implementación

- `GithubError.kind` agrega `forbidden` (403 sin señales de límite, p. ej. instalación suspendida → `no_access`), `too_large` e `invalid_response` a los cuatro del contrato.
- `conectarRepo` responde éxito con `alert` si la lectura falla (la conexión quedó hecha y el error se ve en la sección); `releerRepo` con lectura fallida responde 422 con el texto del código.
- `actualizarRepos` con GitHub caído responde 502 con el texto de R11.
- Una lectura de push sin base (lectura completa de una rama que no es la principal) no borra `needs_full_read`: solo la lectura completa de la principal lo hace.
- `readRepo(deps, { id }, mode)` recibe la conexión por id y la vuelve a leer al empezar.
- Los secretos no se registran: un error inesperado se registra solo por su nombre, y la configuración de la App no se deja serializar ni inspeccionar.
- `planIngest` acepta `source` opcional (`token` por defecto) para no cambiar `plan.test.ts`.
- T131: enmienda de la constitución a 2.1.0 ("un token o un repo conectado solo escribe en su proyecto").

## Desviaciones del plan o de la especificación técnica

La especificación técnica ya refleja lo implementado (§4.3, §6 y §9 ajustados en T047).

1. **Copia de config para `preview`:** usa `wrangler.local.preview.jsonc`, hecha a partir de la config del build, porque `wrangler.local.jsonc` no tiene `main` ni `assets` (T129). Hace falta `pnpm build` antes de `pnpm preview`.
2. **`AVANCES_ENV_FILE` se carga en `process.env`:** `adapter-cloudflare` copia `.dev.vars` a `process.env` aunque haya `envFiles`, y wrangler le da prioridad. `vite.config.ts` carga primero el archivo de pruebas. En `vite dev`, `.dev.vars` todavía se abre, pero ningún valor llega al Worker si el archivo de pruebas define todas sus claves. La afirmación de research R6 ("con `envFiles`, `.dev.vars` no se lee") no es cierta para `vite dev`.
3. **`zod` 4.6.7 como dependencia directa de `apps/portal`** (ya estaba en el lockfile; ningún paquete nuevo). Lo piden los esquemas de respuestas y avisos de GitHub. Cambia la premisa de T75 ("el portal no depende de `zod`").
4. **Heap del lint:** `pnpm lint` corre ESLint con `--max-old-space-size=4096` (como el job `verificar` del CI desde el PR #16). El lint con tipos de todo el monorepo pasa el límite por defecto de Node (~2 GB); pico medido 3.1 GB. Es acumulado, no de un archivo. Evitar parámetros genéricos de zod en firmas (uno provocó falta de memoria; se usa `ResponseSchema<T>`).
5. **Pruebas:** en T031 la comparación CLI/App ignora también los SHA de commit (el falso de GitHub no calcula SHA de git). En T040, "la página no pinta la sección" se cubre con `github: null` en el `load` y el `{#if data.github}`, sin renderizar `+page.svelte` fuera de SvelteKit. La entrega de push repetida se prueba en T030; en T026, con `ping`.

## Tareas no completadas o justificadas

Ninguna. **T052 (prueba con la App real)** se hizo el 2026-12-19 en producción, no en local como decía quickstart §4: así se probaron también los avisos, que no llegan a `localhost`. App "Underway" (`underwayapp`), repo privado `dvlprlat/underway-demo`, proyecto `underway-demo`.

| Qué | Resultado |
|---|---|
| Llave PKCS#1 (V1), token pedido solo para el repo (V7), árbol desde el commit (V13) | GitHub los aceptó; lectura al conectar: 3 specs, conteos correctos. No se intentó leer otro repo con ese token |
| Push a `main` | Solo se actualizó el spec cambiado, en unos 3 s (SC-002: menos de 1 min) |
| Push de una rama nueva (V14) | Base común correcta con el SHA; unos 3 s |
| Texto de specs técnicos o con `detalle: false` | No aparece en `spec_states.items_json` ni en `snapshots.payload_json` |
| `.avances.yml` roto | `coverage_missing` con el spec que falta; el avance no cambió. Al corregirlo, el siguiente push leyó todo y borró el error |
| Cambiar la instalación de "todos los repos" a uno solo | **Falla encontrada y corregida (T133):** los otros 62 repos seguían como disponibles hasta pulsar «Actualizar lista» |

## Deuda técnica y riesgos

- **Push forzado a la rama principal (riesgo aceptado en la tabla de T102):** la base común es el propio commit nuevo, así que se responde "sin cambios" (igual que el CLI en `main`). Lo que cambió ese push no se guarda hasta un push posterior que toque esos specs o «Volver a leer todo». Propuesta para después: lectura completa en ese caso.
- Dos lecturas solapadas: si la más vieja se corta y la nueva termina bien, ese `timeout` no se detecta (T120). Dos pushes seguidos pueden terminar en desorden (como T21).
- Reenvío manual de un aviso viejo tras una lectura más nueva: guarda el estado viejo hasta la siguiente lectura (T126).
- La App instalada en una cuenta con nombre parecido aparece en la lista: conectar es manual y muestra cuenta y tipo; no hay lista de cuentas permitidas (T124).
- Más de 150 specs: la lectura completa solo desde «Volver a leer todo» (T125). El umbral se mide en producción.
- Lectura en `waitUntil` cortada a los 30 s: cuenta como `timeout`, se ve en `/admin` y la siguiente es completa (T104, T120).
- La comparación con SHA (V14) no está clara en la documentación de GitHub, aunque funcionó en la prueba real: ante `404`/`422` se hace lectura completa de la rama.
- **El autocurado pisa avance de otras ramas (riesgo aceptado):** tras una falla pasajera (T104) se lee completa la rama principal, y esa lectura reemplaza el avance de los specs que avanzan en otras ramas con la copia de la principal (equivale a un `push --all` desde `main`) hasta que cada rama vuelva a hacer push. Posible mejora: que el autocurado no pise specs cuyo último avance vino de otra rama.
- **`waitUntil` cortado antes del `catch` de `runPush` (riesgo aceptado):** la entrega ya quedó registrada, así que un reenvío manual desde GitHub responde `duplicate` durante 7 días. Lo cubre el autocurado.

**Quedan para el dueño después del merge (quickstart §5):**

1. `npx wrangler secret list` en `apps/portal`: aparecen `GITHUB_APP_PRIVATE_KEY` y `GITHUB_WEBHOOK_SECRET` (se cargan con `wrangler secret put`).
2. En la App (Settings → Developer settings → la App → Advanced), el `ping` o la primera entrega de instalación respondió `200`.
3. Conectar el repo del portal al proyecto `avances`. App y token conviven (T103) y la página avisa de los dos caminos.
4. Marcar una tarea, push: el conteo se ve en `/p/avances` en menos de 1 minuto y la entrega respondió `202`.
5. Anotar cuánto tarda una lectura completa real y cuántas peticiones hace.
6. Opcional: revocar el token del portal y borrar su workflow.

## Lo que el siguiente agente necesita saber

- Todo guardado de avance pasa por `applyIngest`; no escribir `spec_states` ni `events` por otro camino.
- Consultas D1 con listas: a lo más 100 parámetros por consulta; trocear dentro del `batch`.
- En local, las secretas de GitHub llegan al Worker por las copias que genera `scripts/local-config.ts` (T129). `dev` y `preview` se arrancan con `pnpm`, no con `vite` o `wrangler` directo.
- `pnpm test:e2e` y `test:a11y` usan el puerto 5174 y `.dev.vars.e2e`.
- El login de admin permite 3 códigos por hora por correo: tras varias suites seguidas, un script de navegador puede fallar con "No llegó el correo con el código" sin que haya un fallo del código.

## Experiencia del agente

- **Qué funcionó:** contratos y `research.md` cerrados antes de implementar; el falso de GitHub permitió probar lecturas, webhook y paridad con el CLI sin red. Las notas intermedias permitieron cambiar de agente sin perder contexto.
- **Qué costó:** el límite de uso cortó la implementación una vez (en T029); el lint pasó el heap de Node; las variables locales (`secrets.required`, adapter y `process.env`) se comportan distinto de lo que decía la investigación.
