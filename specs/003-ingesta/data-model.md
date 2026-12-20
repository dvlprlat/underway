# Data Model: 003-ingesta

No hay tablas ni columnas nuevas: todo existe desde 001 (§6, `apps/portal/src/lib/server/db/schema.ts`).
Este documento fija las formas de datos de `packages/core` y cómo la ingesta llena cada columna.

## 1. Configuración (`.avances.yml` → `AvancesConfig`)

Esquema zod `avancesConfigSchema` en `packages/core/src/config.ts`. Objetos **estrictos** (una clave
desconocida, como `fecha_estimda`, es error). Se valida dos veces: en el CLI sobre el YAML y en el
portal sobre `payload.config`. Lo que se envía y se guarda en `projects.config_json` es la salida del
esquema (con valores por defecto aplicados), de modo que validarla de nuevo da lo mismo.

| Campo | Tipo (salida) | Regla |
|---|---|---|
| `proyecto` | `string` | `^[a-z0-9]+(-[a-z0-9]+)*$`, 1 a 64 |
| `estado` | `'activo' \| 'terminado'` | por defecto `activo` |
| `etapas` | `Etapa[]` | al menos 1; nombres únicos (se identifican por nombre, T42) |
| `etapas[].nombre` | `string` | 1 a 120, sin espacios al borde |
| `etapas[].fecha_estimada` | `string \| undefined` | `z.iso.date()` (rechaza fechas imposibles) |
| `etapas[].specs` | `SpecEntry[]` | al menos 1 |
| `specs[].id` | `string` | nombre de carpeta: `^[A-Za-z0-9][A-Za-z0-9._-]*$`, máx. 100 (no se impone el formato `NNN-nombre`: Spec Kit también numera con fecha); único en todo el archivo |
| `specs[].titulo` | `string` | 1 a 200 |
| `specs[].tecnico` | `boolean` | por defecto `false` |
| `specs[].detalle` | `boolean` | por defecto `true`; **`false` si `tecnico` es `true`** (transform) |
| `pendientes_cliente` | `Pendiente[]` | por defecto `[]` |
| `pendientes_cliente[].que` | `string` | 1 a 300 |
| `pendientes_cliente[].desde` | `string` | `z.iso.date()` |

Mensajes en español con la ruta (`etapas[1].specs[0].id: ...`), vía un mapa de errores propio
(`formatIssues(issues)` de `issues.ts`), no los mensajes en inglés de zod.

Cobertura contra `specs/` (`checkCoverage(config, dirs)` en `packages/core/src/coverage.ts`):

- `missing`: directorios de `specs/` sin entrada → **error** (principio II).
- `notInBranch`: entradas sin directorio → **aviso**.
- Solo cuentan los directorios directos de `specs/` cuyo nombre no empieza con `.`.

## 2. Lectura de un spec (`SpecReading`)

`packages/core/src/spec-reading.ts` recibe el contenido de los archivos (no lee disco: eso lo hace el
CLI) y devuelve:

```ts
type SpecFiles = { spec: boolean; plan: boolean; tasks: boolean };
type TaskItem = { text: string; done: boolean; phase: string | null };
type SpecReading = {
  id: string;
  files: SpecFiles;
  tasks: { total: number; done: number };
  items: TaskItem[]; // texto limpio (§3.2, ≤ 500) y fase recortada (≤ 300)
  status: Exclude<SpecStatus, 'not_started'>;
};
```

- `parseTasks(md)` (§3.1): línea recortada que coincide con `^- \[( |x|X)\] (.+)$`; fase = último
  encabezado `^## (.+)$` fuera de bloques de código (texto completo, `null` si no hay); bloques con
  ` ``` ` (o `~~~`) se ignoran; subtareas con sangría cuentan.
- `cleanTaskText(raw)` (§3.2): pasos 1 a 7 en orden; el paso 5 se repite hasta que no quede
  preposición colgante; el paso 7 (T44) recorta a 500 caracteres: si `text.length > 500`, toma 499,
  quita espacios al final (y un medio par sustituto suelto) y agrega `…`. Idempotente (research R10):
  un texto de 500 o menos ya no se recorta, y los pasos 1 a 6 no cambian un texto ya limpio.
- `cleanPhase(raw)`: recorta espacios y, si pasa de 300, recorta a 299 + `…` (T44). `parseTasks`
  entrega la fase cruda; `readSpec` y el saneado del portal aplican `cleanPhase`.
- `deriveSpecStatus(files, total, done)` (§3.3), sin `not_started` (ese estado es "no hay fila").

## 3. Envío (`IngestPayload`, `schemaVersion: 1`)

Esquema `ingestPayloadSchema` en `packages/core/src/payload.ts`, estricto. Forma de §5.1:

| Campo | Tipo | Regla |
|---|---|---|
| `schemaVersion` | `1` | `z.literal(1)`; otro valor → mensaje "actualiza `.github/avances.mjs`" (T43) |
| `project` | `string` | mismo formato que `proyecto` |
| `branch` | `string` | 1 a 255 |
| `commit` | `string` | `^[0-9a-f]{7,64}$` |
| `baseCommit` | `string \| null` | mismo formato o `null` (`--all` sin base) |
| `sentAt` | `string` | `z.iso.datetime()` (solo informativo) |
| `full` | `boolean` | `true` con `--all` |
| `config` | `AvancesConfig \| undefined` | `avancesConfigSchema` |
| `specs` | `PayloadSpec[]` | 0 a 500; ids únicos dentro del envío (T45) |
| `specs[].id` | `string` | mismo formato que en la config |
| `specs[].files` | `SpecFiles` | |
| `specs[].tasks` | `{ total, done }` | enteros ≥ 0, `done ≤ total`, `total ≤ 10 000` |
| `specs[].items` | `TaskItem[] \| undefined` | máx. 10 000; `text` 1 a 500, `phase` máx. 300 o `null` (el CLI ya recorta, T44) |

`status` no viaja: el portal lo deriva (FR-025). Si `items` viene, su longitud debe ser igual a
`tasks.total` y las hechas a `tasks.done`; si no, `invalid_payload`. Estos límites son contrato
(§5.1, decisión T45) y se repiten en `contracts/ingest-api.md`.

Un envío con `config` y `specs: []` es válido (solo cambió `.avances.yml`). Uno sin `config` y con
`specs: []` también lo es (no genera cambios); el CLI no lo manda.

## 4. Cómo la ingesta llena cada tabla

Todo en un solo `db.batch()` (T21), en este orden:

**`snapshots`** (1 fila): `id` = `newId()`, `project_id`, `branch`, `commit`, `base_commit`,
`received_at` = `now`, `payload_json` = payload **saneado** (research R11).

**`projects`** (update, solo si vino `config`): `config_json` = config normalizada,
`config_received_at` = `now`; y `status`/`closed_at` según §5 de este documento.

**`spec_states`** (upsert por `(project_id, spec_id)`, uno por spec recibido):

| Columna | Valor |
|---|---|
| `status` | `deriveSpecStatus(files, total, done)` recalculado en el portal |
| `tasks_total`, `tasks_done` | del envío |
| `items_json` | `JSON.stringify(items limpios)` si la config efectiva tiene `detalle: true` para ese spec; si no, `NULL` |
| `has_spec`, `has_plan`, `has_tasks` | `files.*` |
| `branch`, `commit` | del envío |
| `snapshot_id` | el del snapshot de este envío |
| `updated_at` | `now` |

**`events`** (0 a N filas): `id` = `newId()`, `project_id`, `snapshot_id`, `created_at` = `now`, y:

| `type` | `spec_id` | `stage_name` | `detail_json` | Cuándo |
|---|---|---|---|---|
| `tasks_added` | id | `NULL` | `{"from":10,"to":12}` | total sube **y** total anterior > 0 (T22) |
| `tasks_removed` | id | `NULL` | `{"from":10,"to":8}` | total baja |
| `status_changed` | id | `NULL` | `{"from":"planned","to":"in_progress"}` | estado distinto del guardado; sin fila guardada cuenta como `not_started` |
| `date_changed` | `NULL` | nombre de la etapa | `{"from":"2026-12-20","to":"2027-01-10"}` o `{"from":"2026-12-20","to":null}` | fecha de una etapa (misma `nombre`) cambia de valor o se quita; nunca al poner la primera (T42) |

Orden de eventos dentro de un envío: por spec en el orden del payload (`tasks_*` antes que
`status_changed`), después `date_changed` en el orden de las etapas. Un spec puede generar dos
eventos en el mismo envío (por ejemplo, de 10 a 12 tareas y de `done` a `in_progress`).

Las formas de `detail_json` son contrato para 006; se agregan a §6 de la especificación técnica.

**`ingest_tokens`** (update): `last_used_at` = `now` del token usado.

## 5. Estado del proyecto (T41)

Entrada: `config` recibida, `config_json` guardada (puede ser `NULL`), `projects.status` y `closed_at`
actuales.

| `estado` guardado | `estado` recibido | Efecto |
|---|---|---|
| (sin config) | `activo` | `status = active`, `closed_at = NULL` |
| (sin config) | `terminado` | `status = finished`, `closed_at = now` |
| igual al recibido | igual | **sin cambio** (respeta un cierre o reapertura hecho por admin) |
| `activo` | `terminado` | `status = finished`, `closed_at = now` |
| `terminado` | `activo` | `status = active`, `closed_at = NULL` |

Sin `config` en el envío: el proyecto no cambia (salvo `last_used_at` del token, que es otra tabla).

Caso límite aceptado (coherente con T41): si el admin cerró un proyecto **antes** de que llegara su
primera config (005 lo permite), la primera config con `estado: activo` lo reabre (fila "sin config →
activo"), porque no hay `estado` guardado con el que comparar. Se documenta en el spec y en el
handoff; el admin lo vuelve a cerrar, o el repo declara `estado: terminado`.

Consecuencia para 006: un `push --all` inicial (o el primero de un spec) genera un `status_changed`
por spec, de `not_started` al estado derivado. 006 decide si muestra esos avisos o los agrupa; 003
los guarda todos.

## 6. Cálculo de avance (`packages/core/src/progress.ts`)

Solo funciones puras; 003 las implementa y prueba, 004 las usa.

```ts
type SpecProgress = { status: SpecStatus; total: number; done: number; percent: number | null };
type GroupProgress = {
  total: number;           // Σ total de specs in_progress y done
  done: number;
  percent: number | null;  // null cuando total = 0 → "Sin tareas planeadas todavía"
  pendingSpecs: number;    // specs not_started, defining o planned ("N specs en definición o por iniciar")
};
```

- `percent = Math.floor(done * 100 / total)`; nunca 100 si falta una tarea.
- `stageProgress(stage, statesById)` y `projectProgress(config, statesById)`; un spec de la config sin
  estado guardado cuenta como `not_started`. Los técnicos cuentan.
