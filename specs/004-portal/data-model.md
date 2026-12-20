# Data Model · 004-portal

Sin cambios de esquema ni migraciones. La vista **lee** tablas que existen desde 001 y que llena 003
(§6 de la especificación técnica). Lo nuevo es el modelo en memoria que arma `buildProjectView`.

## Lo que se lee

| Tabla | Columnas | Para qué |
|---|---|---|
| `projects` (vía `requireProjectMember`) | `id`, `slug`, `name`, `status`, `closed_at` + `clients.name` | Encabezado y estado (T41: la tabla manda, no `config.estado`) |
| `projects` | `config_json`, `config_received_at` | Config vigente (con `parseStoredConfig`) y parte de la última actualización |
| `spec_states` | `spec_id`, `status`, `tasks_total`, `tasks_done`, `updated_at` (filtro `project_id`) | Estado y conteo por spec; última actualización |
| `projects` / `project_members` | `count(*)` | Proyectos accesibles: todos para admin (T32), membresías para los demás (enlace a la lista, R8) |

No se leen `items_json`, `events`, `snapshots` ni `pendientes_cliente` (v1.1).

## Modelo de la vista (`ProjectView`)

```text
ProjectView =
  | { kind: 'empty', header: Header }                       # sin config o config inválida (FR-014)
  | { kind: 'ready', header: Header, progress: GroupProgress,
      lastUpdatedAt: Date | null, stages: StageView[] }

Header      = { name, clientName, status: 'active' | 'finished', closedAt: Date | null,
                projectCount: number }
StageView   = { name, estimatedDate: string | null (YYYY-MM-DD), progress: GroupProgress,
                specs: SpecView[] }
SpecView    = { id, title, technical: boolean, status: SpecStatus, total, done,
                percent: number | null }
GroupProgress (de @avances/core) = { total, done, percent: number | null, pendingSpecs }
```

## Reglas

- **Orden**: etapas y specs en el orden de `config.etapas` y `etapa.specs`.
- **Estado de un spec**: fila de `spec_states` si existe; si no, `not_started` con 0 tareas
  (`specProgress(undefined)`).
- **Filas huérfanas**: `spec_states` de ids que no están en la config se ignoran (no se muestran ni
  suman). Sí cuentan para `lastUpdatedAt` (fueron envíos recibidos).
- **% y conteo**: `projectProgress`, `stageProgress` y `specProgress` de core (§3.4). `percent: null`
  → "Sin tareas planeadas todavía" (etapa y proyecto) o nada (spec) y sin barra.
- **`pendingSpecs`**: specs `not_started`, `defining` o `planned` de la etapa; nota solo si > 0.
- **`lastUpdatedAt`**: `max(config_received_at, max(updated_at))`; `null` solo si no hay ninguno
  (no debería pasar con `kind: 'ready'`, pero la vista lo tolera sin mostrar fecha).
- **Técnico**: `technical = spec.tecnico`; cuenta en todos los totales.
- **Fechas**: `estimatedDate` se queda como texto `YYYY-MM-DD` y se formatea con `timeZone: 'UTC'`;
  `closedAt` y `lastUpdatedAt` se formatean en `America/Mexico_City` (T52, T55).

## Etiquetas de estado (§3.3)

| `status` | Etiqueta | Muestra % y conteo |
|---|---|---|
| `not_started` | Por iniciar | No |
| `defining` | En definición | No |
| `planned` | Planeado | No |
| `in_progress` | En desarrollo | Sí |
| `done` | Terminado | Sí |
