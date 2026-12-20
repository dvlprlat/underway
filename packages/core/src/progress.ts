// Cálculo del avance (§3.4, data-model.md §6). 003 lo implementa y prueba; 004 lo muestra.
// Solo cuentan las tareas de specs `in_progress` y `done` (los técnicos también); el % se redondea
// hacia abajo y siempre se muestra junto al conteo.
import type { AvancesConfig, Etapa } from './config.ts';
import type { SpecStatus } from './status.ts';

/** Lo que importa de una fila de `spec_states` para el cálculo. */
export interface SpecStateLike {
	status: SpecStatus;
	total: number;
	done: number;
}

export interface SpecProgress {
	status: SpecStatus;
	total: number;
	done: number;
	/** `null` cuando el spec no tiene tareas. */
	percent: number | null;
}

export interface GroupProgress {
	/** Σ total de los specs `in_progress` y `done`. */
	total: number;
	done: number;
	/** `null` cuando `total` es 0: "Sin tareas planeadas todavía". */
	percent: number | null;
	/** Specs `not_started`, `defining` o `planned`: "N specs en definición o por iniciar". */
	pendingSpecs: number;
}

export type StatesById = ReadonlyMap<string, SpecStateLike>;

const COUNTED: ReadonlySet<SpecStatus> = new Set(['in_progress', 'done']);

/** Entero hacia abajo: nunca 100 si falta una tarea. `null` si no hay tareas. */
export function percentOf(done: number, total: number): number | null {
	if (total <= 0) return null;
	return Math.floor((done * 100) / total);
}

/** Un spec sin estado guardado cuenta como `not_started`. */
export function specProgress(state: SpecStateLike | undefined): SpecProgress {
	if (!state) return { status: 'not_started', total: 0, done: 0, percent: null };
	return { ...state, percent: percentOf(state.done, state.total) };
}

/** Suma compartida por etapas, proyectos y estados diarios (spec 011, principio VI). */
export function sumStates(states: Iterable<SpecStateLike | undefined>): GroupProgress {
	let total = 0;
	let done = 0;
	let pendingSpecs = 0;
	for (const state of states) {
		if (state && COUNTED.has(state.status)) {
			total += state.total;
			done += state.done;
		} else {
			pendingSpecs += 1;
		}
	}
	return { total, done, percent: percentOf(done, total), pendingSpecs };
}

function sum(specIds: readonly string[], statesById: StatesById): GroupProgress {
	return sumStates(specIds.map((id) => statesById.get(id)));
}

export function stageProgress(stage: Etapa, statesById: StatesById): GroupProgress {
	return sum(
		stage.specs.map((s) => s.id),
		statesById
	);
}

export function projectProgress(config: AvancesConfig, statesById: StatesById): GroupProgress {
	return sum(
		config.etapas.flatMap((e) => e.specs.map((s) => s.id)),
		statesById
	);
}
