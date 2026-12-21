# Modelo de datos · 013-notificaciones

Migración `apps/portal/migrations/0003_correos_avance.sql`, generada con `pnpm db:generate` desde
`apps/portal/src/lib/server/db/schema.ts`. **Solo agrega** cinco tablas; no toca columnas ni tablas existentes (R11). Fechas
en epoch ms (`timestamp_ms`), días como `AAAA-MM-DD` en `America/Mexico_City` (como `project_days`).

## `project_notifications`

Preferencia de correos del proyecto y su línea base. Sin fila = apagado (todos los proyectos de hoy).

| Columna | Tipo | Notas |
|---|---|---|
| `project_id` | text PK → `projects.id` (cascade) | |
| `enabled` | integer boolean, not null | |
| `changed_at` | timestamp_ms, not null | Último encendido o apagado |
| `changed_by` | text → `user.id` (set null), nullable | Admin que lo cambió |
| `baseline_json` | text, nullable | `DayState` (core) de la línea base; NULL = vacía (R4) |
| `baseline_status` | text (`active`\|`finished`), nullable | Estado del proyecto en la línea base |
| `baseline_day` | text, nullable | Día al que corresponde la línea base |
| `baseline_skip_json` | text, nullable | JSON `{ id, day }[]`: partes cuyo avance se borró y el día de México del borrado (conserva las entradas con `day > compared_day` al mover la línea base) |
| `baseline_at` | timestamp_ms, nullable | Cuándo se fijó |

Reglas: `baseline_json` nunca tiene texto de tareas (es un `DayState`). Se escribe al encender, cuando sale un correo y en la
primera corrida con línea base vacía ([`contracts/tarea.md`](contracts/tarea.md)).

## `notification_optouts`

Baja de una persona en un proyecto. Se conserva al apagar y encender los correos, y al quitarla y volver a invitarla.

| Columna | Tipo | Notas |
|---|---|---|
| `user_id` | text → `user.id` (cascade) | PK compuesta |
| `project_id` | text → `projects.id` (cascade) | PK compuesta |
| `source` | text (`link`\|`one_click`\|`portal`), not null | Por dónde se dio de baja |
| `created_at` | timestamp_ms, not null | Se muestra en Personas y `/correos` |

Reactivar desde `/correos` borra la fila.

## `notification_global_optouts`

Baja de todo (presente y futuro).

| Columna | Tipo | Notas |
|---|---|---|
| `user_id` | text PK → `user.id` (cascade) | |
| `source` | text (`link`\|`portal`), not null | |
| `created_at` | timestamp_ms, not null | |

## `notification_runs`

Decisión de un proyecto en un día. Una fila por proyecto y día; la escribe solo la corrida que gana (R5).

| Columna | Tipo | Notas |
|---|---|---|
| `project_id` | text → `projects.id` (cascade) | PK compuesta |
| `day` | text | PK compuesta. Día de la corrida (`today`) |
| `run_id` | text, not null | Aleatorio; ata las demás escrituras del `batch` |
| `compared_day` | text, nullable | Día de la fila de `project_days` comparada |
| `baseline_day` | text, nullable | Día de la línea base anterior (para "desde el {día}") |
| `digest_json` | text, nullable | `ProgressDigest` (core); NULL = sin correo ese día |
| `created_at` | timestamp_ms, not null | |

## `notification_deliveries`

Un correo de avance a una persona. No guarda el cuerpo ni la dirección: se arma con `digest_json` y el `user` al enviar.

| Columna | Tipo | Notas |
|---|---|---|
| `project_id` | text → `projects.id` (cascade) | PK compuesta |
| `day` | text | PK compuesta |
| `user_id` | text → `user.id` (cascade) | PK compuesta |
| `status` | text (`pending`\|`sending`\|`sent`\|`failed`\|`skipped`), not null | |
| `attempts` | integer, not null, default 0 | Máximo 3 |
| `last_error_code` | text, nullable | Código del servicio de correo, nunca el mensaje ni el correo |
| `updated_at` | timestamp_ms, not null | |
| `sent_at` | timestamp_ms, nullable | "Último correo de avance" en Personas |

Índice: `notification_deliveries(day, status)` para el paso B.

## Transiciones

```
project_notifications:  (sin fila) ──encender──▶ enabled=1 ──apagar──▶ enabled=0 ──encender──▶ enabled=1
                        cada encendido fija la línea base

notification_deliveries: pending ──tomar──▶ sending ──ok──▶ sent
                                               │
                                               ├──error──▶ failed ──tomar (attempts<3)──▶ sending
                                               └──ya no elegible──▶ skipped
                         sending de más de 30 min ──▶ failed
```

## Lo que no cambia

`projects`, `project_members`, `project_days`, `events`, `spec_states` y las tablas de Better Auth quedan igual. Ninguna
tabla nueva guarda texto de tareas, correos en claro (fuera de `user`), tokens ni secretos.
