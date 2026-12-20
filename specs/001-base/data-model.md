# Modelo de datos · 001-base

Traducción de `docs/contexto/especificacion-tecnica.md` §6 a columnas concretas. Si algo aquí
contradice §6, manda §6 y este archivo se corrige.

Convenciones: ids `text` (UUID v7, `newId()` de `packages/core`); fechas `integer` en epoch ms
(`timestamp_ms`); booleanos `integer` (`boolean`); JSON como `text`. Todas las llaves foráneas hacia
`projects` usan `ON DELETE CASCADE`; hacia `user`, también en `project_members`. D1 aplica llaves
foráneas por defecto.

## Tablas del dominio

### `clients`

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | text | PK |
| `slug` | text | NOT NULL, UNIQUE |
| `name` | text | NOT NULL |
| `created_at` | integer (ms) | NOT NULL |

### `projects`

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | text | PK |
| `client_id` | text | NOT NULL, FK → `clients.id` |
| `slug` | text | NOT NULL, UNIQUE (índice de §6) |
| `name` | text | NOT NULL |
| `status` | text | NOT NULL, `active` \| `finished`, default `active` |
| `closed_at` | integer (ms) | NULL |
| `config_json` | text | NULL hasta la primera config recibida |
| `config_received_at` | integer (ms) | NULL |
| `created_at` | integer (ms) | NOT NULL |

### `project_members`

| Columna | Tipo | Reglas |
|---|---|---|
| `project_id` | text | NOT NULL, FK → `projects.id` (cascade) |
| `user_id` | text | NOT NULL, FK → `user.id` (cascade) |
| `created_at` | integer (ms) | NOT NULL |

PK (`project_id`, `user_id`). Índice en `user_id`.

### `ingest_tokens`

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | text | PK |
| `project_id` | text | NOT NULL, FK → `projects.id` (cascade) |
| `token_hash` | text | NOT NULL, UNIQUE (índice de §6); SHA-256 en hex |
| `prefix` | text | NOT NULL; primeros 6 caracteres del token |
| `created_at` | integer (ms) | NOT NULL |
| `last_used_at` | integer (ms) | NULL |
| `revoked_at` | integer (ms) | NULL |

### `snapshots`

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | text | PK |
| `project_id` | text | NOT NULL, FK → `projects.id` (cascade) |
| `branch` | text | NOT NULL |
| `commit` | text | NOT NULL |
| `base_commit` | text | NULL |
| `received_at` | integer (ms) | NOT NULL |
| `payload_json` | text | NOT NULL |

### `spec_states`

| Columna | Tipo | Reglas |
|---|---|---|
| `project_id` | text | NOT NULL, FK → `projects.id` (cascade) |
| `spec_id` | text | NOT NULL |
| `status` | text | NOT NULL, `not_started` \| `defining` \| `planned` \| `in_progress` \| `done` |
| `tasks_total` | integer | NOT NULL, default 0 |
| `tasks_done` | integer | NOT NULL, default 0 |
| `items_json` | text | NULL (specs técnicos o `detalle: false`) |
| `has_spec` | integer (bool) | NOT NULL, default false |
| `has_plan` | integer (bool) | NOT NULL, default false |
| `has_tasks` | integer (bool) | NOT NULL, default false |
| `branch` | text | NULL |
| `commit` | text | NULL |
| `snapshot_id` | text | NULL, FK → `snapshots.id` |
| `updated_at` | integer (ms) | NOT NULL |

PK (`project_id`, `spec_id`).

### `events`

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | text | PK |
| `project_id` | text | NOT NULL, FK → `projects.id` (cascade) |
| `spec_id` | text | NULL |
| `stage_name` | text | NULL |
| `type` | text | NOT NULL, `tasks_added` \| `tasks_removed` \| `status_changed` \| `date_changed` |
| `detail_json` | text | NOT NULL |
| `snapshot_id` | text | NULL, FK → `snapshots.id` |
| `created_at` | integer (ms) | NOT NULL |

Índice (`project_id`, `created_at`).

Los valores permitidos de `status` y `type` se declaran como `enum` de Drizzle (tipos en TS); no se
agrega `CHECK` en SQL, para que agregar un valor nuevo no exija recrear la tabla (T20).

## Tablas de Better Auth

Generadas con el CLI de Better Auth (research R4): `user`, `session`, `account`, `verification`,
`rateLimit` (tabla SQL `rate_limit`, así la nombra el CLI). Campo adicional en `user`: `is_admin` (integer boolean, NOT NULL, default false). No se
editan a mano salvo el ajuste de nombres de columna descrito en R4.

## Lo que crea el seed local

| Entidad | Valores |
|---|---|
| Usuario admin | `admin@example.com`, `is_admin = true` |
| Usuario miembro | `cliente@example.com`, `is_admin = false` |
| Cliente | slug `ejemplo`, nombre "Cliente de ejemplo" |
| Proyecto | slug `demo`, nombre "Proyecto demo", `status = active`, cliente `ejemplo` |
| Miembro | `cliente@example.com` en `demo` |
| Token de ingesta | uno activo para `demo`; los anteriores quedan con `revoked_at` |
