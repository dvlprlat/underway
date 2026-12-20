# Contrato · Vista del proyecto, v1.1 (`/p/[slug]`)

Cambios sobre `specs/004-portal/contracts/project-view.md`. Lo que no se menciona aquí sigue igual. No
hay API pública nueva, ni cambios al payload, a `.avances.yml` o al esquema (FR-021).

## Ruta

| | |
|---|---|
| Método | `GET /p/[slug]`, SSR, **sin JavaScript de cliente** (`export const csr = false`, T76) |
| Acceso, errores, cabeceras, título | Sin cambios (004 y 002): 303 sin sesión, 404 idéntico para ajeno o inexistente, `Cache-Control: private, no-store` |

## `load` (`+page.server.ts`)

```ts
export const csr = false; // R3: sin hidratación; la lista de tareas no viaja dos veces

export const load: PageServerLoad = async (event) => {
  const project = await requireProjectMember(event, event.params.slug); // primera línea, siempre
  const user = event.locals.user!;
  const now = new Date();                                                 // una sola vez por petición
  const view = await loadProjectView(getPlatformDb(), project, user, now);
  event.setHeaders({ 'cache-control': 'private, no-store' });
  return { view, now };
};
```

## `apps/portal/src/lib/server/project-view.ts`

```ts
loadProjectView(db: Db, project: ProjectAccess, user: AuthUser, now: Date): Promise<ProjectView>
  // un db.batch() de 4 consultas (R2): config, spec_states (+ items_json), proyectos accesibles,
  // events de la ventana de 30 días. Todas filtradas por project.id

buildProjectView(input: ProjectViewInput & { events: StoredEvent[]; now: Date }): ProjectView
  // pura; tipos en data-model.md §3
```

Ninguna lanza por datos raros: config inválida → `kind: 'empty'`; evento o `items_json` ilegible →
se ignora (R5).

## `packages/core` (T75)

Exportadas desde `packages/core/src/index.ts`, en un bloque nuevo después del de `events.ts`:

```ts
parseStoredItems(json: string | null): VisibleTask[] | null
stageDateNotice(events: StoredEvent[], stageName: string, currentDate: string | null): StageDateNotice | null
specTaskNotices(events: StoredEvent[], specId: string): SpecTaskNotices
type StoredEvent, StageDateNotice, TaskChangeNotice, SpecTaskNotices, VisibleTask
```

Reglas y tabla de casos en data-model.md §2. Pruebas en `packages/core/src/notices.test.ts`.

## `apps/portal/src/lib/format.ts`

```ts
calendarDaysSince(isoDate: string, now: Date): number   // R7; después de formatCalendarDate
```

## Página y componentes (`apps/portal/src/lib/components/project/`)

Orden de la página `kind: 'ready'`, de arriba abajo:

1. `ProjectHeader` (sin cambios).
2. **`ClientPending`** (nuevo), solo si `view.pending.length > 0` (FR-003).
3. Lista de etapas (`StageSection`, con los cambios de abajo).

| Componente | Props | Salida |
|---|---|---|
| `ClientPending` (nuevo) | `items: PendingItemView[]`, `now: Date` | `<section aria-labelledby>` con `h2` "Lo que necesitamos de ti" y `<ul>`; por pendiente, el texto (`wrap-anywhere`) y la antigüedad: `project_pending_since` (plural) o `project_pending_since_today` con la fecha `formatCalendarDate(since)` |
| `StageSection` | `stage: StageView` | Igual que 004, más: con `dateNotice.kind === 'adjusted'`, después de "Fecha estimada: …" el texto `project_stage_date_adjusted`; con `removed`, en lugar de la fecha estimada, `project_stage_date_removed` |
| `SpecItem` | `spec: SpecView` | Igual que 004, más, después del resumen de avance: aviso de agregadas y luego de quitadas (si hay); al final, si `spec.tasks`, el desplegable `SpecTasks` |
| `SpecTasks` (nuevo) | `tasks: VisibleTask[]` | `<details>` sin `open`; `<summary>` con `project_spec_tasks_toggle`; `<ul>` con un `<li>` por tarea: marca `aria-hidden="true"`, estado en texto (`project_task_done` / `project_task_pending`) y `{task.text}` (nunca `{@html}`) |
| `ProjectHeader`, `ProgressSummary`, `ProgressBar`, `StatusLabel` | Sin cambios | |

Jerarquía de encabezados: `h1` proyecto → `h2` "Lo que necesitamos de ti" y `h2` de cada etapa → `h3`
de cada spec. Los avisos son párrafos (`<p>`), no encabezados ni regiones vivas. Sin `style=` (CSP);
textos largos con `wrap-anywhere`; contraste AA.

## Mensajes nuevos (`messages/es.json`, prefijo `project_`)

Se insertan juntos después de `project_spec_technical_note` y antes de `project_empty_title`
(acuerdo D4). No se reordena ni se reescribe ninguna clave existente.

| Clave | Texto |
|---|---|
| `project_pending_heading` | Lo que necesitamos de ti |
| `project_pending_since` | plural de `count`: "desde hace {countText} día ({date})" / "desde hace {countText} días ({date})" |
| `project_pending_since_today` | desde hoy ({date}) |
| `project_stage_date_adjusted` | Fecha ajustada · antes {date} |
| `project_stage_date_removed` | Sin fecha estimada · antes {date} |
| `project_spec_tasks_added` | plural de `count`: "Se agregó {countText} tarea · {date}" / "Se agregaron {countText} tareas · {date}" |
| `project_spec_tasks_removed` | plural de `count`: "Se quitó {countText} tarea · {date}" / "Se quitaron {countText} tareas · {date}" |
| `project_spec_tasks_toggle` | plural de `count`: "Ver la tarea" / "Ver las {countText} tareas" |
| `project_task_done` | Hecha |
| `project_task_pending` | Pendiente |

Fechas: `{date}` de pendientes y de "antes X" con `formatCalendarDate` (fechas de calendario, T52);
`{date}` de los avisos de tareas con `formatDate(at)` (instante en `America/Mexico_City`). `{countText}`
con `formatCount`. Los textos pueden ajustarse sin cambiar el sentido, salvo los fijados en el clarify
(T70 a T73).

## Comandos

| Comando (raíz) | Cambio |
|---|---|
| `pnpm demo:local` | Envía dos versiones del repo de ejemplo y borra los eventos de `demo` entre ambas (R11); deja pendientes, fecha ajustada y avisos de tareas agregadas y quitadas |
| `pnpm test:e2e` | Comprueba también los elementos nuevos; corre en CI (T74, R10) |
| `pnpm test:a11y` | Sin cambios de uso; mide la vista con los elementos nuevos (R12) |
