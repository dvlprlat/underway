# Contrato: API pública de `@avances/core`

Lo que exporta `packages/core/src/index.ts` al cerrar 003. La usan el CLI, el portal y, después, 004
y 005. Funciones puras salvo donde se indica; sin acceso a disco, red ni base de datos.

Core corre también dentro del Worker del portal, que **no** tiene `nodejs_compat` (solo `nodejs_als`,
ver `apps/portal/wrangler.jsonc`): nada de `Buffer`, `process` ni módulos `node:*` en
`packages/core/src` (salvo en archivos `*.test.ts`). Se usan `btoa`, `TextEncoder` y Web Crypto.

| Módulo | Exporta | Notas |
|---|---|---|
| `id.ts` | `newId()` | De 001 |
| `config.ts` | `avancesConfigSchema`, `type AvancesConfig`, `type Etapa`, `type SpecEntry` | data-model §1 |
| `issues.ts` | `formatIssues(issues) → { path, message }[]` | Errores de zod en español con la ruta |
| `coverage.ts` | `checkCoverage(config, specDirs) → { missing, notInBranch }`, `specEntries(config) → Map<id, SpecEntry & { etapa }>` | |
| `tasks.ts` | `parseTasks(md) → { text, done, phase }[]` (texto crudo) | §3.1 |
| `clean.ts` | `cleanTaskText(raw) → string`, `cleanPhase(raw) → string`, `MAX_TASK_TEXT = 500`, `MAX_PHASE = 300` | §3.2 con el paso 7 (recorte a 500 con `…`, T44); `cleanPhase` recorta la fase a 300 con `…`; las dos idempotentes |
| `status.ts` | `SPEC_STATUSES`, `type SpecStatus`, `deriveSpecStatus(files, total, done)` | §3.3 |
| `spec-reading.ts` | `readSpec({ id, specMd?, planMd?, tasksMd? }) → SpecReading` | Combina los tres anteriores; `null` = archivo ausente |
| `payload.ts` | `ingestPayloadSchema`, `type IngestPayload`, `type PayloadSpec`, `SCHEMA_VERSION = 1` | data-model §3 |
| `progress.ts` | `specProgress`, `stageProgress`, `projectProgress`, `percentOf(done, total)` | data-model §6 |
| `events.ts` | `diffSpec(prev, next) → EventDraft[]`, `diffStageDates(prevConfig, nextConfig) → EventDraft[]`, `projectStatusChange(prevConfig, nextConfig) → 'finish' \| 'reopen' \| null`, `type EventDraft` | data-model §4 y §5 |
| `token.ts` | `INGEST_TOKEN_PATTERN`, `createIngestToken()`, `hashIngestToken(token)` (async, Web Crypto) | Se mueven desde `apps/portal/scripts/seed-local.ts`. Sin `Buffer`: base64url con `btoa` sobre los 32 bytes de `crypto.getRandomValues` (y `+`→`-`, `/`→`_`, sin `=`); hash SHA-256 con `crypto.subtle.digest` pasado a hex desde el `Uint8Array`. Mismo formato que el seed de 001 |

`SPEC_STATUSES` de core y el de `schema.ts` del portal deben ser el mismo arreglo. `schema.ts` **no**
importa de core (lo cargan drizzle-kit y el CLI de Better Auth con sus propios cargadores, que no
están probados con los imports `.ts` de core): una prueba del portal compara los dos arreglos.
