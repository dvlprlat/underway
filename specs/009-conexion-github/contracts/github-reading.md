# Contrato · Lectura de un repo y piezas compartidas

## `packages/core` (nuevo, exportado en `src/index.ts`, con pruebas)

```ts
// yaml.ts · depende de `yaml` 2.9.1 (se agrega a core; el CLI deja de importarlo directo)
export type ConfigParse =
  | { ok: true; config: AvancesConfig }
  // errors: mismas líneas que hoy arma `readConfig` del CLI (YAML y esquema).
  // declaredIds: ids de spec legibles aunque el esquema falle ([] si el YAML está roto o vacío);
  // `declaredIdsOf` pasa del CLI a core para que `validar` siga listando los faltantes.
  | { ok: false; errors: string[]; declaredIds: string[] };
export function parseAvancesYaml(text: string): ConfigParse;

// payload-spec.ts
export function toPayloadSpec(reading: SpecReading, entry: { detalle: boolean } | undefined): PayloadSpec;
// items solo si entry?.detalle === true (principio III)
```

El CLI (`repo.ts`, `push.ts`) pasa a usar estas dos funciones sin cambiar su salida ni sus mensajes.
Hay que regenerar `templates/avances.mjs` (`pnpm bundle`) y la versión del CLI **no** cambia (el
comportamiento es idéntico). Si `bundle.test.ts` lo exige, se sube la versión de parche y se anota en
el handoff.

## `apps/portal/src/lib/server/ingest/service.ts` (refactor sin cambio de comportamiento)

```ts
export type IngestSource =
  | { kind: 'token'; tokenId: string }
  | { kind: 'github'; connectionId: string };

export interface ApplyDeps { db: Db; now: number; newId?: () => string }

/** Pasos 6 a 9 de §5.1, lectura de spec_states, planIngest y un solo db.batch. */
export async function applyIngest(
  deps: ApplyDeps,
  target: { projectId: string; projectSlug: string; configJson: string | null; status: ProjectStatus },
  source: IngestSource,
  payload: IngestPayload
): Promise<ApplyResult>; // { ok: true, snapshotId, updatedSpecs, events } | { ok: false, code, detail? }
```

`handleIngest` conserva su firma y sus respuestas: autentica, limita, lee y valida el cuerpo como hoy y
delega en `applyIngest`. Las pruebas existentes de `/api/ingest` no cambian. Con `source.kind ===
'github'` no se toca `ingest_tokens` y `snapshots.source = 'github'`.

## `apps/portal/src/lib/server/github/` (nuevo)

| Módulo | Responsabilidad |
|---|---|
| `config.ts` | `readGithubAppConfig(env)` → `{ clientId, slug, privateKey, webhookSecret } \| null` (null si falta o está vacía alguna pieza) |
| `jwt.ts` | `importAppKey(pem)` (PKCS#1 → PKCS#8, acepta `\n` escritos) y `createAppJwt(key, clientId, now)` (RS256, iat −60 s, exp +9 min) |
| `client.ts` | `createGithubClient({ fetch, config, now })`: `request(path, { token, accept })` con las cabeceras de R6, URL base fija, errores tipados (`GithubError` con `kind`: `not_found`, `rate_limited`, `unavailable`, `unauthorized`; sin cabeceras ni cuerpo de la respuesta, T127), respeta `retry-after` sin reintentar dentro de la lectura; `installationToken(installationId, repoId?)` (con repo: `contents` y `metadata` de lectura; sin repo, para sincronizar: solo `metadata`); `listInstallations()`; `listInstallationRepos(token)` (paginado de 100) |
| `reader.ts` | Único módulo que baja contenido. `readCommit(client, token, repo, sha)` → `reading` (árbol del commit: entrada de `.avances.yml`, `specs: Map<id, { treeSha, hasSpec, hasPlan, tasks }>`, `unsupported: string[]`); `readBlob(reading, target)` con `target: 'config' \| { specId }`: saca ruta y SHA del árbol leído, exige `blob` con modo `100644` o `100755`, tope 1 MB (T122); no acepta rutas. `chooseBase(...)` (tabla de R4) |
| `read-repo.ts` | `readRepo(deps, connection, mode)` con `mode` = `{ kind: 'full' }` o `{ kind: 'push', push }`: comprueba `id` y `owner.id` del repo, baja el `.avances.yml` del commit leído (T121), arma el `IngestPayload` (core: `parseAvancesYaml`, `checkCoverage`, `readSpec`, `toPayloadSpec`) y llama a `applyIngest`; a lo más 6 peticiones simultáneas; marca y estado de la conexión (R11, T120) |
| `sync.ts` | `syncInstallations(deps)` (botón "Actualizar lista", R7) y `applyInstallationEvent(deps, event)` (R10) |
| `connections.ts` | `listAvailableRepos`, `getConnection(projectId)`, `connectRepo(deps, projectSlug, repoId, userId)`, `disconnectRepo(deps, projectSlug)`; errores como `AdminError` con códigos nuevos (`repo_not_available`, `repo_already_connected`, `project_already_connected`, `github_not_configured`) |
| `webhook.ts` | `handleGithubWebhook(deps)` (contrato `webhook.md`) |

`platform.ts` agrega `getGithubDeps()` (lee `env`, `waitUntil` y `fetch`). Ningún otro módulo de
`lib/server/github/` importa `cloudflare:workers`.

## Validación de la lectura (mismas reglas que el CLI y `/api/ingest`)

Antes de llamar a `applyIngest`, `readRepo` comprueba en este orden y, si falla, registra el error sin
guardar avance:

0. Ninguna entrada no admitida (T122) → `unsupported_entry` con la lista en `last_error_detail`.
1. `.avances.yml` existe en el commit leído → si no, `config_missing`. Se baja en **toda** lectura que
   tenga algo que guardar, incremental o completa, aunque no haya cambiado (T121).
2. `parseAvancesYaml` → `config_invalid` con las primeras líneas de `errors` en `last_error_detail` (≤ 2 KB).
3. `checkCoverage(config, specDirs)` con la config del commit: carpetas de `specs/` sin entrada → `coverage_missing` con la
   lista (regla 2; el CLI falla igual).
4. `toPayloadSpec` con las entradas de esa misma config (`detalle`, `tecnico`); el payload lleva
   `config` solo si su blob cambió respecto de la base o la lectura es completa.
5. El payload cumple `ingestPayloadSchema` (límites de T45) → `limits_exceeded` con el detalle.
6. `applyIngest`: `project_mismatch`, `missing_config` (se trata como `config_missing` y marca lectura
   completa), `unknown_spec` → mismo código.

El `GET /repos/{full_name}` devuelve un `id` distinto de `repo_id` → la conexión pasa a `no_access`
(T127); `owner.id` distinto de `owner_id` → `no_access` con `owner_changed` (T123). En los dos casos
no se lee nada más.

Errores de GitHub: `404` del repo o del commit → `no_access` (la conexión pasa a `no_access` solo si
el token de instalación tampoco se puede crear para ese repo); `403/429` por límite →
`github_rate_limited`; `5xx` o red → `github_unavailable`; `401` al crear el token o llave que no se
importa → `app_misconfigured`.
