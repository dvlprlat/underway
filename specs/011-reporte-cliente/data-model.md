# Data model: 011-reporte-cliente

Migración `0002_*` generada con `pnpm db:generate`. Solo agrega: una tabla y una columna que acepta `NULL`. El código
de `main` sigue funcionando con ella.

## ProjectDay (`project_days`)

| Columna | Tipo | Regla |
|---|---|---|
| `project_id` | text, → `projects`, borra en cascada | PK (`project_id`, `day`) |
| `day` | text | `AAAA-MM-DD` en `America/Mexico_City`, el día en que se recibió |
| `stages_json` | text | `DayState` (abajo). Nunca texto de tareas |
| `recorded_at` | integer, ms | Momento tomado antes de leer el estado. Un valor menor no pisa a uno mayor |

Sin índices extra: las consultas usan la PK. Una fila por día con actividad; el último estado del día gana.

## Project (`projects`), columna nueva

`history_backfilled_at` (integer ms, `NULL`): cuándo se rellenó el historial anterior. `NULL` = pendiente.

## DayState (JSON, esquema zod en `packages/core/src/history.ts`)

```ts
type DayState = {
	stages: {
		name: string;
		date: string | null; // AAAA-MM-DD
		parts: { id: string; title: string; status: SpecStatus; total: number; done: number }[];
	}[];
};
```

- Sale de la config vigente y de `spec_states`: solo partes que están en el plan; sin fila, `not_started` con 0 y 0.
- `id` sirve para seguir a una parte aunque cambie de título o de etapa. Nunca se muestra.
- El título se guarda porque una parte quitada del plan ya no está en la config.
- Una fila que no cumple el esquema se ignora al leer; nunca tumba la página.

## Derivados (no se guardan)

| Nombre | Qué es |
|---|---|
| `Week` | `week` (lunes), `state`, `progress`, `changes` contra la semana anterior, `dropped` |
| `StateChanges` | Cambios por parte y por fecha, y cuatro sumas: tareas de más, de menos, terminadas, terminadas menos |
| `BrandView` | `{ name, hasLogo }`: lo único de la marca que llega a las páginas |

## Config del Worker

| Nombre | Regla | Sin valor |
|---|---|---|
| `BRAND_NAME` | 1 a 60 caracteres, una línea | "Underway" |
| `BRAND_LOGO_SVG` | empieza con `<svg`, hasta 5 KB | ícono y nombre en texto |
| `BRAND_ICON_SVG` | empieza con `<svg`, hasta 5 KB | ícono de Underway |

Un valor que no cumple se ignora y deja un aviso en la consola, sin imprimirlo.
