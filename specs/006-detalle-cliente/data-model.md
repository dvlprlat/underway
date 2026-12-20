# Data model · 006-detalle-cliente

Sin tablas, columnas, migraciones ni cambios al payload o a `.avances.yml` (FR-021). Este spec **lee**
tres datos que 003 ya guarda y amplía los tipos de la vista que armó 004.

## 1. Lo que se lee (ya existe)

| Dato | Dónde | Forma (contrato §6 y §2) |
|---|---|---|
| Pendientes del cliente | `projects.config_json` → `pendientes_cliente` | `{ que: string (1–300), desde: 'AAAA-MM-DD' }[]`, `[]` por defecto. Ya lo entrega `parseStoredConfig` |
| Tareas de un spec | `spec_states.items_json` | JSON de `{ text: string (1–500), done: boolean, phase: string ≤ 300 \| null }[]`, o `NULL` (técnicos, `detalle: false`, o sin `tasks.md`) |
| Eventos | `events` (`type`, `spec_id`, `stage_name`, `detail_json`, `created_at`) | `tasks_added` / `tasks_removed`: `{ from: int, to: int }`, con `spec_id`. `date_changed`: `{ from: 'AAAA-MM-DD', to: 'AAAA-MM-DD' \| null }`, con `stage_name` y `spec_id` NULL |

Consulta nueva (R2), dentro del `db.batch()` de `loadProjectView`:

```text
events WHERE project_id = :projectId
         AND type IN ('tasks_added', 'tasks_removed', 'date_changed')
         AND created_at >= :now − 30 × 24 h
ORDER BY created_at ASC, id ASC
→ { specId, stageName, type, detailJson, createdAt }
```

Y `spec_states` agrega `itemsJson` a su `select`.

## 2. Core: `packages/core/src/notices.ts` (nuevo, T75)

Tipos de entrada (filas ya leídas, sin parsear):

```ts
interface StoredEvent {
  type: 'tasks_added' | 'tasks_removed' | 'date_changed';
  specId: string | null;
  stageName: string | null;
  detailJson: string;
  createdAt: Date;
}
```

Salidas:

```ts
interface StageDateNotice {
  kind: 'adjusted' | 'removed';  // removed = la etapa ya no tiene fecha (FR-009)
  before: string;                 // 'AAAA-MM-DD': la fecha antes del primer cambio de la ventana (T70)
}

interface TaskChangeNotice {
  count: number;                  // > 0, suma del tipo en la ventana (T71)
  at: Date;                       // created_at del evento más reciente de ese tipo
}

interface SpecTaskNotices {
  added: TaskChangeNotice | null;
  removed: TaskChangeNotice | null;   // T72
}

interface VisibleTask {
  text: string;
  done: boolean;                  // sin phase (FR-014)
}
```

Funciones (puras; ninguna lanza):

| Función | Regla |
|---|---|
| `parseStoredItems(json: string \| null): VisibleTask[] \| null` | `null` si `json` es `null`, no parsea o no cumple `taskItemSchema[]`; descarta `phase` |
| `stageDateNotice(events: StoredEvent[], stageName: string, currentDate: string \| null): StageDateNotice \| null` | Ver tabla de casos |
| `specTaskNotices(events: StoredEvent[], specId: string): SpecTaskNotices` | Suma por tipo; detalles inválidos o con `count ≤ 0` se ignoran |

`events` llega ya filtrado por proyecto y ventana, en orden ascendente; cada función filtra por su
etapa o spec y por tipo, y valida `detailJson` con su esquema (R5). Los eventos con detalle inválido se
descartan **antes** de elegir el más antiguo o el más reciente.

### Casos de `stageDateNotice` (fecha vigente = la de la config de hoy)

| Eventos en la ventana (más antiguo primero) | Fecha vigente | Resultado |
|---|---|---|
| ninguno | cualquiera | `null` |
| 12-20 → 01-10 | 01-10 | `adjusted`, antes 12-20 |
| 12-20 → 01-05, 01-05 → 01-10 | 01-10 | `adjusted`, antes 12-20 (T70) |
| 12-20 → 01-10, 01-10 → 12-20 | 12-20 | `null` (volvió a la original) |
| 12-20 → `null` | `null` | `removed`, antes 12-20 (FR-009) |
| 12-20 → `null` (y después se puso 01-15, que no genera evento, T42) | 01-15 | `adjusted`, antes 12-20 |
| 12-20 → 01-10 | 01-10, pero la etapa se renombró | `null`: el evento tiene el nombre viejo (Edge Case aceptado) |

### Casos de `specTaskNotices`

| Eventos del spec en la ventana | Resultado |
|---|---|
| ninguno | `{ added: null, removed: null }` |
| `tasks_added` 10 → 14 (día 2) | `added: { count: 4, at: día 2 }` |
| `tasks_added` 10 → 12 (día 2), 12 → 15 (día 8) | `added: { count: 5, at: día 8 }` (T71) |
| `tasks_removed` 20 → 16 (día 3) | `removed: { count: 4, at: día 3 }` (T72) |
| `added` +5 y `removed` −2 | los dos, sin restar (T72) |
| `status_changed` | no se lee (la consulta ni lo trae) |

## 3. Portal: tipos de la vista (`apps/portal/src/lib/server/project-view.ts`)

Cambios sobre los tipos de 004 (lo nuevo lleva el comentario `nuevo`):

```ts
interface SpecView {
  id; title; technical; status; total; done; percent;   // 004
  taskNotices: SpecTaskNotices;                          // nuevo: avisos de tareas
  tasks: VisibleTask[] | null;                           // nuevo: null = sin desplegable (R6)
}

interface StageView {
  name; estimatedDate; progress; specs;                  // 004
  dateNotice: StageDateNotice | null;                    // nuevo
}

interface PendingItemView {
  what: string;            // `que`
  since: string;           // `desde`, 'AAAA-MM-DD' (se formatea en el componente)
}

type ProjectView =
  | { kind: 'empty'; header }                                        // 004, sin cambios
  | { kind: 'ready'; header; progress; lastUpdatedAt; stages;        // 004
      pending: PendingItemView[] };                                  // nuevo, [] si no hay
```

`SpecStateInput` agrega `itemsJson: string | null`; `ProjectViewInput` agrega `events: StoredEvent[]`
y `now: Date`. `buildProjectView` sigue siendo pura.

Regla de `tasks` (R6): `parseStoredItems(itemsJson)` solo si la entrada de la config vigente tiene
`detalle: true` y el estado es `in_progress` o `done`; si el resultado es `[]` o `null`, `tasks = null`.

La antigüedad de un pendiente (días) **no** va en la vista: el componente la calcula con
`calendarDaysSince(since, now)` de `format.ts`, y `now` llega a la página desde el `load` (R7). Así la
vista no depende de la zona horaria y el formato vive en un solo módulo.

## 4. Portal: `apps/portal/src/lib/format.ts`

Una función nueva, insertada después de `formatCalendarDate` (acuerdo D4):

```ts
calendarDaysSince(isoDate: string, now: Date): number
  // días de calendario en America/Mexico_City entre 'AAAA-MM-DD' y el día de `now`; mínimo 0
```

| `isoDate` | `now` (hora de México) | Resultado |
|---|---|---|
| 2026-11-28 | 2026-12-10 10:00 | 12 |
| 2026-12-09 | 2026-12-10 00:30 | 1 |
| 2026-12-10 | 2026-12-10 23:59 | 0 |
| 2026-12-12 | 2026-12-10 | 0 (futuro, FR-002) |
| 2026-12-09 | 2026-12-10 05:00 UTC (= 9 dic 23:00 en México) | 0 |
