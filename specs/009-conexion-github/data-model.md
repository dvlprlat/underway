# Data model · 009-conexion-github

Una migración aditiva (`apps/portal/migrations/0001_conexion_github.sql`, generada con
`pnpm db:generate` desde `schema.ts`). Convenciones de §6: ids de texto (`newId()`), fechas enteras en
epoch ms (`integer({ mode: 'timestamp_ms' })`), nombres en inglés y snake_case. Los ids de GitHub
(instalación, repo) son enteros que GitHub asigna y se guardan como `integer`.

## Tablas nuevas

### `github_installations`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | integer PK | id de la instalación en GitHub |
| `account_login` | text not null | cuenta u organización (solo para mostrar) |
| `account_id` | integer not null | id de la cuenta en GitHub (el dueño de sus repos, T123) |
| `account_type` | text not null | `User` u `Organization` |
| `status` | text not null | `active` \| `suspended` \| `deleted` |
| `created_at` | integer not null | primera vez que el portal la vio |
| `updated_at` | integer not null | último aviso o sincronización |

### `github_repositories`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | integer PK | id numérico del repo en GitHub (estable ante renombres y transferencias) |
| `installation_id` | integer not null → `github_installations.id` | instalación por la que hoy se tiene acceso |
| `full_name` | text not null | `cuenta/repo` vigente (solo para mostrar y para armar rutas de la API) |
| `available` | integer (boolean) not null | false si la instalación lo quitó, se borró o se suspendió |
| `updated_at` | integer not null | |

Índice: `installation_id`.

### `github_connections`

| Columna | Tipo | Notas |
|---|---|---|
| `id` | text PK | `newId()` |
| `project_id` | text not null **unique** → `projects.id`, `onDelete: 'cascade'` | un repo por proyecto (FR-004) |
| `repo_id` | integer not null **unique** | un proyecto por repo (FR-004); sin FK a `github_repositories` para que la conexión sobreviva si el repo deja de estar disponible |
| `owner_id` | integer not null | `account_id` de la cuenta dueña **al conectar**; no se actualiza (T123) |
| `installation_id` | integer not null | se actualiza si el repo vuelve por otra instalación (R10) |
| `repo_full_name` | text not null | nombre vigente; se refresca en cada lectura y aviso |
| `default_branch` | text | rama principal vista en la última lectura |
| `status` | text not null | `active` \| `no_access` |
| `needs_full_read` | integer (boolean) not null default false | la siguiente lectura es completa; solo lo ponen una lectura fallida (error o `timeout` detectado) y la reactivación (T104, T120, R10, R11) |
| `read_started_at` | integer | inicio de la lectura en curso; NULL al terminar. Con más de 45 s cuenta como `timeout` (T120) |
| `connected_by` | text → `user.id` (set null) | admin que conectó |
| `connected_at` | integer not null | |
| `last_attempt_at` | integer | inicio de la última lectura |
| `last_read_at` | integer | última lectura correcta |
| `last_read_branch` | text | |
| `last_read_commit` | text | SHA completo; la página muestra 7 caracteres |
| `last_error_code` | text | código de R11 o NULL |
| `last_error_detail` | text | JSON corto (≤ 2 KB), sin contenido de archivos |
| `last_error_at` | integer | |

Transiciones:

```
(sin fila) --conectarRepo--> active (se lee completo en la misma action)
active --empieza una lectura--> active (read_started_at = ahora)
active --lectura falla--> active (last_error_*, needs_full_read = true, read_started_at = NULL)
active --lectura encuentra read_started_at de más de 45 s--> active (timeout, needs_full_read = true)
active --lectura completa correcta--> active (last_read_*, needs_full_read = false)
active --lectura incremental correcta--> active (last_read_*, needs_full_read sin cambios)
active --repo quitado / instalación borrada o suspendida--> no_access
no_access --repo vuelve / unsuspend, mismo dueño--> active (needs_full_read = true)
active | no_access --el repo aparece con otro dueño--> no_access (owner_changed)
active | no_access --desconectarRepo (confirmado)--> (sin fila)
```

Los detalles de qué borra cada final (dos lecturas solapadas) están en R11.

Desconectar borra la fila; el avance (`spec_states`, `snapshots`, `events`) no se toca (T103).

### `github_deliveries`

| Columna | Tipo | Notas |
|---|---|---|
| `delivery_id` | text PK | `X-GitHub-Delivery` |
| `event` | text not null | `X-GitHub-Event` |
| `received_at` | integer not null | índice; se borran las de más de 7 días (R8) |

## Cambio a tabla existente

### `snapshots`

- Nueva columna `source` text not null default `'token'`, con valores `token` y `github`. Las filas
  existentes quedan como `token`. `payload_json` guarda el payload ya saneado, igual que hoy.

Ninguna otra tabla cambia. `ingest_tokens.last_used_at` solo lo actualiza el camino con token.

## Valores que viajan en memoria (no se guardan)

- **Token de instalación**: dura 1 h; uno por lectura, limitado al repo y a lectura (R6).
- **JWT de la App**: 9 minutos; uno por operación.
- **Contenido de archivos**: `.avances.yml` y `tasks.md`, solo mientras se arma el payload.

## Relación con el payload de ingesta

La lectura por la App produce un `IngestPayload` (§5.1, `schemaVersion: 1`, sin cambios de formato):

| Campo | Valor en modo App |
|---|---|
| `project` | `proyecto` del `.avances.yml` del commit leído, como el CLI; distinto del slug del proyecto conectado → `project_mismatch` (paso 6 de §5.1; el paso 8 sigue comparando la config efectiva) |
| `branch` | nombre de la rama (`ref` sin `refs/heads/`) o la rama principal en una lectura completa |
| `commit` | SHA completo leído |
| `baseCommit` | base elegida (R4) o `null` en lectura completa |
| `sentAt` | hora de la lectura |
| `full` | `true` en lectura completa o sin base |
| `config` | presente solo si el SHA del blob de `.avances.yml` cambió respecto de la base, o en lectura completa (T14, T121) |
| `specs` | `toPayloadSpec(readSpec(...), entrada)` de cada spec cambiado, con la entrada del `.avances.yml` **del commit leído**, no de la config guardada (T121) |
