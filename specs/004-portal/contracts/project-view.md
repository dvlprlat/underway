# Contrato · Vista del proyecto (`/p/[slug]`)

Interfaces internas que construye 004 y que 006 (v1.1) extenderá. No hay API pública nueva.

## Ruta

| | |
|---|---|
| Método | `GET /p/[slug]` (SSR; sin form actions) |
| Sin sesión | 303 a `/login?redirectTo=%2Fp%2F<slug>` (002) |
| Sin acceso, inexistente o slug inválido | 404, misma página para los tres (002) |
| Sesión ilegible | 503 (002) |
| OK | 200, `Cache-Control: private, no-store`, cabeceras de §11, CSP con nonce |
| Título | `m.page_title({ page: <nombre del proyecto>, portal: m.portal_name() })` |

## `load` (`+page.server.ts`)

```ts
export const load: PageServerLoad = async (event) => {
  const project = await requireProjectMember(event, event.params.slug); // primera línea, siempre
  const user = event.locals.user!;                                       // garantizado por la guardia
  const view = await loadProjectView(getPlatformDb(), project, user);
  event.setHeaders({ 'cache-control': 'private, no-store' });
  return { view };
};
```

## `apps/portal/src/lib/server/project-view.ts`

```ts
loadProjectView(db: Db, project: ProjectAccess, user: AuthUser): Promise<ProjectView>
  // un db.batch(): config del proyecto, spec_states del proyecto, número de proyectos accesibles

buildProjectView(input: {
  project: ProjectAccess;
  configJson: string | null;
  configReceivedAt: Date | null;
  states: { specId: string; status: SpecStatus; total: number; done: number; updatedAt: Date }[];
  projectCount: number;
}): ProjectView   // pura; tipos en data-model.md
```

Ninguna de las dos lanza por datos raros: config inválida → `kind: 'empty'`.

## `apps/portal/src/lib/format.ts`

Puro, sin `$app/*`. Región `es-MX` (mapa desde el locale de Paraglide, T55).

```ts
formatCount(n: number): string                  // 10000 → "10,000"
formatCalendarDate(isoDate: string): string     // "2026-12-20" → "20 de diciembre de 2026" (UTC)
formatDate(at: Date): string                    // America/Mexico_City → "9 de diciembre de 2026"
formatTime(at: Date): string                    // America/Mexico_City, h23 → "14:05"
```

## Componentes (`apps/portal/src/lib/components/project/`)

Reciben datos ya calculados; no importan `$app/*` (R6). Todos los textos vienen de `m.*`.

| Componente | Props | Salida |
|---|---|---|
| `ProgressBar` | `percent: number` | `<svg aria-hidden="true" focusable="false">` con `rect` de fondo y `rect width="{percent}%"` |
| `ProgressSummary` | `progress: { percent, done, total }`, `large?` (el del proyecto, más grande) | Con `percent`: texto "60% · 12 de 20 tareas" + barra. Sin: "Sin tareas planeadas todavía", sin barra |
| `StatusLabel` | `status: SpecStatus` | Etiqueta de §3.3 |
| `SpecItem` | `spec: SpecView` | `h3` título, id secundario, estado, resumen si hay tareas, "Técnico" + nota (T51) |
| `StageSection` | `stage: StageView` | `h2` nombre, fecha estimada, resumen, nota plural de pendientes, `<ol>` de `SpecItem` |
| `ProjectHeader` | `header`, `progress?`, `lastUpdatedAt?`, `listHref?` | `h1`, cliente, estado, resumen, actualizado, enlace "Tus proyectos" si `listHref` |

## Mensajes nuevos (`messages/es.json`, prefijo `project_`)

Van en el lugar de `project_coming_soon`, que se elimina (Coordinación con 005 en `plan.md`).

| Clave | Texto |
|---|---|
| `project_status_active` | Activo |
| `project_status_finished` | Terminado |
| `project_status_finished_on` | Terminado · {date} |
| `project_progress` | {percent}% · {done} de {total} tareas |
| `project_no_tasks` | Sin tareas planeadas todavía |
| `project_updated_at` | Actualizado el {date}, {time} |
| `project_stage_estimated` | Fecha estimada: {date} |
| `project_stage_pending` | plural de `count`: "{countText} spec en definición o por iniciar" / "{countText} specs en definición o por iniciar" |
| `project_spec_status_not_started` | Por iniciar |
| `project_spec_status_defining` | En definición |
| `project_spec_status_planned` | Planeado |
| `project_spec_status_in_progress` | En desarrollo |
| `project_spec_status_done` | Terminado |
| `project_spec_technical` | Técnico |
| `project_spec_technical_note` | Parte técnica del proyecto: no cambia lo que ves, pero lo hace posible. Sus tareas cuentan en el porcentaje. |
| `project_empty_title` | Todavía no hay avance publicado |
| `project_empty_body` | El avance de este proyecto aparecerá aquí en cuanto el equipo lo envíe desde su repositorio. |
| `project_list_link` | Tus proyectos |
| `project_stages_heading` | Etapas (encabezado oculto visualmente si hace falta para la estructura) |

Los textos exactos pueden ajustarse en la implementación sin cambiar el sentido; la nota técnica es
literal (T51). `{done}`, `{total}` y `{countText}` llegan ya formateados con `formatCount`.

## Comandos locales (T50)

| Comando (raíz) | Qué hace |
|---|---|
| `pnpm demo:local` | Migra la D1 local, corre el seed, limpia `rate_limit` `avances:%` y hace `push --all` del repo de ejemplo contra `http://localhost:5174` (con `pnpm dev --port 5174 --strictPort` levantado) |
| `pnpm test:e2e` | Playwright (Chromium, 1 worker): proyecto `setup` con los datos de ejemplo, login con correo simulado, vista en 360 y 1280 px |
| `pnpm test:a11y` | Login con Playwright, cierra el navegador, Lighthouse (accesibilidad, móvil y escritorio) sobre `/p/demo`; falla si alguna puntuación es < 95; reporte en `apps/portal/e2e/.reports/` |
