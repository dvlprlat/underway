# Contrato: historial

## `packages/core/src/history.ts` (puro, sin fechas del sistema ni zonas)

```ts
dayState(config: AvancesConfig, states: StatesById): DayState
parseDayState(json: string): DayState | null
stateProgress(state: DayState): GroupProgress        // misma suma que projectProgress
compareStates(before: DayState, after: DayState): StateChanges
weekOf(day: string): string                          // el lunes
addDays(day: string, n: number): string
buildWeeks(input: { days: {day, state}[]; current: {day, state}; endDay: string }): Week[]
dropCauses(week: Week): DropCauses                   // etapa única o varias, y terminadas menos
recentChanges(input: { days; current: {day, state} }): { since: string; partial: boolean; changes }
replaySnapshots(rows: { day; config: unknown; specs: unknown }[]): { day; state }[]
stageFinishedAt(stage, states, events: StatusEvent[]): Date | null
```

`stateProgress` y `projectProgress` comparten la suma de `progress.ts`: no se escribe dos veces.

### `compareStates`

"Cuenta" = `in_progress` o `done`. Para cada `id` de cualquiera de los dos estados, con 0 y 0 si no cuenta o no está:
`Δt = total después − antes`, `Δd = hechas después − antes`.

- `tasksMore = Σ max(Δt, 0)` · `tasksFewer = Σ max(−Δt, 0)` · `finished = Σ max(Δd, 0)` · `unfinished = Σ max(−Δd, 0)`

| Cambio | Condición | Texto |
|---|---|---|
| `added` | No estaba en el plan | "{parte}: se agregó al plan" + ", con N tareas" si cuenta |
| `removed` | Ya no está en el plan | "{parte}: se quitó del plan" + ", tenía N tareas" si contaba |
| `started` | No contaba y ahora está en desarrollo | "{parte}: empezó, con N tareas" |
| `finished` | Ahora `done` y antes no | "{parte}: se terminó" (+ ", con N tareas" si antes no contaba) |
| `reopened` | Antes `done`, ahora `in_progress` | "{parte}: volvió a desarrollo" |
| `stopped` | Contaba y ya no | "{parte}: volvió a quedar por empezar" |
| `more` / `fewer` | Cuenta en ambos y `Δt` ≠ 0 | "{parte}: N tareas más" / "N tareas menos" |
| `undone` | Cuenta en ambos y `Δd` < 0 | "{parte}: N tareas terminadas menos" |
| `date` | Etapa con el mismo nombre y fecha distinta, con fecha antes | "{etapa}: la fecha pasó del X al Y" / "{etapa}: ya no tiene fecha (antes, X)" |

De `added`, `removed`, `started`, `finished`, `reopened` y `stopped` sale a lo más uno por parte, en ese orden de
prioridad; `more`, `fewer` y `undone` pueden acompañar a `finished` o `reopened`. Cambiar de título, de etapa o entre
estados que no cuentan no es un cambio. Títulos: el de después; si se quitó, el guardado. Orden: el del plan, y al
final las quitadas y las fechas.

### `buildWeeks`

De la semana del primer día hasta la de `endDay`, sin huecos: una semana sin filas repite el estado anterior.
La semana de `current.day` usa `current` (el estado vivo). La primera no tiene cambios. `dropped` = las dos semanas tienen
porcentaje y bajó. `endDay`: hoy; en un proyecto terminado, lo más tarde entre su cierre y su última fila.

### `dropCauses`

1. `tasksMore` > 0. Si todo viene de una etapa que antes no tenía partes que contaran: "Empezó {etapa}, con N
   tareas". De una sola etapa: "{etapa}: N tareas más". De varias: "N tareas más en K partes".
2. `unfinished` > 0: "N tareas terminadas menos".

### `recentChanges`

Compara el estado vivo con la última fila de hace 7 días o más (`day ≤ hoy − 7`). Si no hay, con la primera fila:
`partial: true` y `since` es su día. Sin filas, no hay dato y el Resumen dice "Sin registro todavía".

### Casos obligatorios de prueba

Repetir el mismo estado → sin cambios. Pisar con la copia anterior y recuperar en la semana → sin cambios. La misma
bajada sin recuperar → `undone`. Reinicio y regreso. +6 y −4 en una parte → 2 más. +4 en una y −2 en otra → 4 más y 2
menos. Parte nueva, quitada, renombrada y movida. Primera fecha (sin cambio, T42). 100% → 71% con causa. Semana vacía.
Un solo día. Domingo y lunes seguidos. Cambio de año. Spec sin tareas. JSON inválido.

## `apps/portal/src/lib/server/history/`

```ts
recordProjectDay(db, projectId, now: Date): Promise<void>       // record.ts (R2)
ensureHistory(db, projectId, now: Date): Promise<boolean>       // backfill.ts (R3); false si falló
loadRecentDays(db, projectId, today): Promise<StoredDay[]>      // load.ts: línea base y primera fila
loadWeekEnds(db, projectId): Promise<StoredDay[]>               // load.ts: última fila de cada semana
loadFirstDay(db, projectId): Promise<string | null>             // load.ts: MIN(day), para "Hay registro desde" (FR-033)
```

- Todas filtran por `projectId`, que sale de la guardia o del token.
- Ninguna consulta lee `items_json` ni devuelve `payload_json` entero.
- `applyIngest` llama a `recordProjectDay` después de su `batch`, dentro de `try/catch`; `resetSpec`, igual.
- El día sale de `calendarDay(now)` en `format.ts` (la zona de T52).
- Inserciones del relleno en trozos que respeten los 100 parámetros de D1 (T130).
