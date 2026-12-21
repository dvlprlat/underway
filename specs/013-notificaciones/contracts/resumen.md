# Contrato · Resumen de cambios (`packages/core/src/digest.ts`)

Función pura, sin D1 ni textos en español. La usa la tarea diaria ([`tarea.md`](tarea.md)); la pinta la plantilla
([`correo.md`](correo.md)).

## Entrada

```ts
interface DigestSide {
  state: DayState;               // de core/history.ts: etapas, fecha, partes { id, title, status, total, done }
  status: 'active' | 'finished'; // projects.status
}

interface DigestInput {
  baseline: DigestSide;
  current: DigestSide & { closedAt: Date | null };
  technical: ReadonlySet<string>; // ids de partes con `tecnico: true` en la config vigente
  skip: ReadonlySet<string>;      // ids de baseline_skip_json (R4)
}

function progressDigest(input: DigestInput): ProgressDigest | null;
```

## Definiciones

- **Porcentaje**: `stateProgress(state)` de core (Σ hechas / Σ total de partes `in_progress` o `done`, entero hacia abajo).
  `null` si Σ total = 0.
- **Partes de la base / actuales**: todas las partes de todas las etapas, por `id`. Una parte que está en `skip` se trata
  como si en la base valiera lo mismo que ahora (no aporta cambios) y no entra en ninguna lista.
- **Parte terminada**: `status = done` ahora y, en la base, distinta de `done` o ausente.
- **Etapa terminada**: etapa actual (por `name`) con al menos una parte, todas `done`, y al menos una de sus partes era
  distinta de `done` o estaba ausente en la base. Se evalúa por id de parte, no por nombre de etapa.
- **Fecha movida**: etapa presente en ambos lados (por `name`), con `date` en la base no nula y distinta ahora (incluida
  `null`: fecha quitada). Una etapa que recibe su primera fecha no cuenta.
- **Parte reabierta**: `done` en la base y distinta de `done` ahora.
- **Parte quitada**: está en la base y no en el estado actual.
- **Tareas agregadas**: Σ max(0, total actual − total base contable) solo sobre partes que cuentan en el porcentaje
  ahora (`in_progress` o `done`, sin `skip`). Si en la base la parte no existía o no contaba (`not_started`,
  `defining`, `planned`), su total base contable es `0` (sus tareas acaban de entrar al porcentaje). Las partes que hoy
  siguen sin empezar no suman a `tasksAdded`.
- **Tareas quitadas**: Σ max(0, total base − total actual) por parte presente en ambos lados, más el total base de las
  partes quitadas.
- **Tareas terminadas**: Σ max(0, hechas actual − hechas base) por parte presente ahora.
- **Tareas desmarcadas**: Σ max(0, hechas base − hechas actual) por parte presente en ambos lados (sin `skip`).
- **Bajada**: porcentaje base y actual no nulos y actual < base. `big = base − actual ≥ 5`.

## Cuándo devuelve `null`

1. `baseline.status = finished` y `current.status = finished` (FR-012).
2. No hay ninguno de estos motivos (FR-001):
   - al menos una parte terminada (cuente o no dentro de una etapa terminada);
   - proyecto terminado (`active` → `finished`);
   - proyecto reabierto (`finished` → `active`);
   - al menos una fecha movida;
   - bajada con `big`.

## Salida

```ts
interface ProgressDigest {
  headline: 'project_finished' | 'project_reopened' | 'stages_finished' | 'parts_finished'
          | 'dates_moved' | 'percent_dropped';   // el motivo de más arriba en esta lista
  progress: { before: number | null; after: number | null; done: number; total: number };
  finishedStages: { name: string; parts: PartRef[] }[];   // en el orden de .avances.yml
  finishedParts: PartRef[];       // terminadas que NO están dentro de una etapa terminada
  movedDates: { stage: string; from: string; to: string | null }[];
  reopenedParts: (PartRef & { added: number })[];
  removedParts: (PartRef & { total: number })[];
  tasksAdded: number;
  tasksRemoved: number;
  tasksDone: number;
  tasksUndone: number;
  closedAt: string | null;        // ISO, solo con project_finished
}
interface PartRef { id: string; title: string; technical: boolean }
```

- `headline` decide el asunto y el título; todo lo demás se muestra si no está vacío (FR-002, FR-006).
- `progress.after`, `done` y `total` son los del estado actual: lo que mostraba el portal al cierre del día.
- Los títulos salen del estado actual (o de la base, para partes quitadas). Nunca hay texto de tareas (FR-005).

## Casos obligatorios en las pruebas

| # | Base → actual | Resultado |
|---|---|---|
| 1 | Una parte `in_progress` 9/10 → `done` 10/10 | `parts_finished`, 1 parte |
| 2 | Última parte de una etapa termina | `stages_finished`, la etapa con sus partes; `finishedParts` vacío |
| 3 | Etapa renombrada, ya terminada en la base | `null` |
| 4 | Parte movida a otra etapa ya terminada, sin cambio de estado | `null` |
| 5 | 80 % → 74 % por una parte nueva con 30 tareas, nada termina | `percent_dropped`, `tasksAdded` 30 |
| 6 | 62 % → 61 % | `null` |
| 7 | 62 % → 58 % → (sin correo) → 57 % frente a la misma base | `percent_dropped` (bajada acumulada de 5) |
| 8 | Termina una parte y el porcentaje baja de 70 % a 64 % | `parts_finished`, `before` 70, `after` 64 |
| 9 | Fecha de etapa `2026-12-20` → `2027-01-10` | `dates_moved` |
| 10 | Fecha `null` → `2026-12-20` | `null` |
| 11 | Fecha `2026-12-20` → `null` | `dates_moved`, `to` `null` |
| 12 | Proyecto `active` → `finished` | `project_finished` con `closedAt` |
| 13 | `finished` → `finished` con cambios | `null` |
| 14 | `finished` → `active` | `project_reopened` |
| 15 | Parte terminada se reabre (+3 tareas), nada más | `null` (solo se cuenta si sale correo por otro motivo) |
| 16 | Caso 15 junto con otra parte terminada | `parts_finished`, `reopenedParts` con `added` 3 |
| 17 | Parte con tareas pendientes sale del plan y el porcentaje sube | `null`; con otra parte terminada, `removedParts` la lista |
| 18 | Parte en `skip` pasa de `not_started` 0/0 a `done` 5/5 | `null` |
| 19 | Parte técnica termina | `parts_finished` con `technical: true` |
| 20 | Base con 0 tareas contables y actual con 0 | `null`; con partes terminadas sin tareas no hay "terminada" (una parte `done` tiene al menos una tarea) |
| 21 | 33 partes terminadas frente a una base igual | `null` |
