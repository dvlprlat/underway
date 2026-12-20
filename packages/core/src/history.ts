// Lógica pura del historial de avance por día y por semana (spec 011, contracts/historial.md).
// Sin fechas del sistema ni zonas horarias: recibe días `AAAA-MM-DD` ya resueltos en la zona
// del portal (`America/Mexico_City`).
import { z } from 'zod';
import { avancesConfigSchema, type AvancesConfig, type Etapa } from './config.ts';
import { sumStates, type GroupProgress, type StatesById, type SpecStateLike } from './progress.ts';
import { deriveSpecStatus, SPEC_STATUSES } from './status.ts';

export const dayPartSchema = z
	.strictObject({
		id: z.string().min(1),
		title: z.string().min(1),
		status: z.enum(SPEC_STATUSES),
		total: z.number().int().min(0),
		done: z.number().int().min(0)
	})
	.refine((part) => part.done <= part.total, {
		message: 'done no puede ser mayor que total'
	});

export const dayStageSchema = z.strictObject({
	name: z.string().min(1),
	date: z.iso.date().nullable(),
	parts: z.array(dayPartSchema)
});

export const dayStateSchema = z.strictObject({
	stages: z.array(dayStageSchema)
});

export type DayPart = z.output<typeof dayPartSchema>;
export type DayStage = z.output<typeof dayStageSchema>;
export type DayState = z.output<typeof dayStateSchema>;

/**
 * Arma el estado diario a partir de la config vigente y `spec_states`.
 * Solo incluye partes del plan actual; sin estado guardado cuenta como `not_started` con 0 y 0.
 * Nunca guarda texto de tareas.
 */
export function dayState(config: AvancesConfig, states: StatesById): DayState {
	return {
		stages: config.etapas.map((etapa) => ({
			name: etapa.nombre,
			date: etapa.fecha_estimada ?? null,
			parts: etapa.specs.map((spec) => {
				const state = states.get(spec.id);
				return state
					? {
							id: spec.id,
							title: spec.titulo,
							status: state.status,
							total: state.total,
							done: state.done
						}
					: {
							id: spec.id,
							title: spec.titulo,
							status: 'not_started' as const,
							total: 0,
							done: 0
						};
			})
		}))
	};
}

/** Valida el JSON guardado en `project_days.stages_json`. Devuelve `null` si es inválido. */
export function parseDayState(json: string): DayState | null {
	try {
		const raw: unknown = JSON.parse(json);
		const parsed = dayStateSchema.safeParse(raw);
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

/** Progreso total de un `DayState`, compartiendo la misma suma que `projectProgress`. */
export function stateProgress(state: DayState): GroupProgress {
	return sumStates(state.stages.flatMap((stage) => stage.parts));
}

const ISO_DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseIsoDay(day: string): Date {
	const match = ISO_DAY_PATTERN.exec(day);
	if (!match) throw new Error(`Día ISO inválido: "${day}"`);
	const year = Number(match[1]);
	const month = Number(match[2]);
	const date = Number(match[3]);
	const utc = new Date(Date.UTC(year, month - 1, date));
	if (
		utc.getUTCFullYear() !== year ||
		utc.getUTCMonth() !== month - 1 ||
		utc.getUTCDate() !== date
	) {
		throw new Error(`Día ISO inexistente: "${day}"`);
	}
	return utc;
}

function formatIsoDay(utc: Date): string {
	const y = String(utc.getUTCFullYear()).padStart(4, '0');
	const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
	const d = String(utc.getUTCDate()).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

/** Suma (o resta) `n` días calendario a una fecha `AAAA-MM-DD`. */
export function addDays(day: string, n: number): string {
	const utc = parseIsoDay(day);
	utc.setUTCDate(utc.getUTCDate() + n);
	return formatIsoDay(utc);
}

/** Lunes (`AAAA-MM-DD`) de la semana lunes-domingo a la que pertenece `day`. */
export function weekOf(day: string): string {
	const utc = parseIsoDay(day);
	const offsetFromMonday = (utc.getUTCDay() + 6) % 7;
	utc.setUTCDate(utc.getUTCDate() - offsetFromMonday);
	return formatIsoDay(utc);
}

export type StateChange =
	| { kind: 'added'; partId: string; title: string; stageName: string; tasks: number | null }
	| { kind: 'removed'; partId: string; title: string; stageName: string; tasks: number | null }
	| { kind: 'started'; partId: string; title: string; stageName: string; tasks: number }
	| { kind: 'finished'; partId: string; title: string; stageName: string; tasks: number | null }
	| { kind: 'reopened'; partId: string; title: string; stageName: string }
	| { kind: 'stopped'; partId: string; title: string; stageName: string }
	| { kind: 'more'; partId: string; title: string; stageName: string; count: number }
	| { kind: 'fewer'; partId: string; title: string; stageName: string; count: number }
	| { kind: 'undone'; partId: string; title: string; stageName: string; count: number }
	| { kind: 'date'; stageName: string; from: string; to: string | null };

export type ScopeIncreaseSource =
	| { kind: 'stage_started'; stageName: string; tasks: number }
	| { kind: 'stage_more'; stageName: string; tasks: number }
	| { kind: 'multiple_more'; tasks: number; parts: number };

export interface StateChanges {
	items: StateChange[];
	tasksMore: number;
	tasksFewer: number;
	finished: number;
	unfinished: number;
	/** Origen de `tasksMore` cuando es mayor que 0; lo usa `dropCauses`. */
	moreSource: ScopeIncreaseSource | null;
}

export interface Week {
	/** Lunes (`AAAA-MM-DD`) de la semana. */
	week: string;
	state: DayState;
	progress: GroupProgress;
	/** Cambios contra la semana anterior; `null` en la primera semana. */
	changes: StateChanges | null;
	/** `true` si ambas semanas tienen porcentaje y bajó. */
	dropped: boolean;
}

export interface DropCauses {
	more: ScopeIncreaseSource | null;
	unfinished: number;
}

function countsForProgress(status: DayPart['status']): boolean {
	return status === 'in_progress' || status === 'done';
}

interface IndexedPart {
	part: DayPart;
	stageName: string;
}

function indexParts(state: DayState): Map<string, IndexedPart> {
	const map = new Map<string, IndexedPart>();
	for (const stage of state.stages) {
		for (const part of stage.parts) {
			map.set(part.id, { part, stageName: stage.name });
		}
	}
	return map;
}

/**
 * Compara dos estados completos del proyecto, parte por parte y por fecha de etapa
 * (contracts/historial.md, T156). Cambiar de título, de etapa o entre estados que no cuentan
 * no genera cambio.
 */
export function compareStates(before: DayState, after: DayState): StateChanges {
	const beforeParts = indexParts(before);
	const afterParts = indexParts(after);
	const beforeStages = new Map(before.stages.map((s) => [s.name, s]));

	const items: StateChange[] = [];
	let tasksMore = 0;
	let tasksFewer = 0;
	let finished = 0;
	let unfinished = 0;
	let partsWithMore = 0;
	const stagesWithMore = new Set<string>();

	const accumulate = (
		beforeEntry: IndexedPart | undefined,
		afterEntry: IndexedPart | undefined
	) => {
		const beforeCounts = beforeEntry !== undefined && countsForProgress(beforeEntry.part.status);
		const afterCounts = afterEntry !== undefined && countsForProgress(afterEntry.part.status);
		const beforeTotal = beforeCounts ? beforeEntry.part.total : 0;
		const beforeDone = beforeCounts ? beforeEntry.part.done : 0;
		const afterTotal = afterCounts ? afterEntry.part.total : 0;
		const afterDone = afterCounts ? afterEntry.part.done : 0;

		const deltaTotal = afterTotal - beforeTotal;
		const deltaDone = afterDone - beforeDone;

		if (deltaTotal > 0) {
			tasksMore += deltaTotal;
			partsWithMore += 1;
			if (afterEntry) stagesWithMore.add(afterEntry.stageName);
		} else if (deltaTotal < 0) {
			tasksFewer += -deltaTotal;
		}

		if (deltaDone > 0) {
			finished += deltaDone;
		} else if (deltaDone < 0) {
			unfinished += -deltaDone;
		}

		return { beforeCounts, afterCounts, deltaTotal, deltaDone };
	};

	// 1. Partes presentes en el plan actual, en el orden del plan.
	for (const stage of after.stages) {
		for (const afterPart of stage.parts) {
			const beforeEntry = beforeParts.get(afterPart.id);
			const afterEntry: IndexedPart = { part: afterPart, stageName: stage.name };
			const { beforeCounts, afterCounts, deltaTotal, deltaDone } = accumulate(
				beforeEntry,
				afterEntry
			);

			if (!beforeEntry) {
				items.push({
					kind: 'added',
					partId: afterPart.id,
					title: afterPart.title,
					stageName: stage.name,
					tasks: afterCounts ? afterPart.total : null
				});
			} else if (!beforeCounts && afterPart.status === 'in_progress') {
				items.push({
					kind: 'started',
					partId: afterPart.id,
					title: afterPart.title,
					stageName: stage.name,
					tasks: afterPart.total
				});
			} else if (afterPart.status === 'done' && beforeEntry.part.status !== 'done') {
				items.push({
					kind: 'finished',
					partId: afterPart.id,
					title: afterPart.title,
					stageName: stage.name,
					tasks: beforeCounts ? null : afterPart.total
				});
			} else if (beforeEntry.part.status === 'done' && afterPart.status === 'in_progress') {
				items.push({
					kind: 'reopened',
					partId: afterPart.id,
					title: afterPart.title,
					stageName: stage.name
				});
			} else if (beforeCounts && !afterCounts) {
				items.push({
					kind: 'stopped',
					partId: afterPart.id,
					title: afterPart.title,
					stageName: stage.name
				});
			}

			// Cambios de tareas cuando cuenta en ambos estados (pueden acompañar a finished o reopened).
			if (beforeCounts && afterCounts) {
				if (deltaTotal > 0) {
					items.push({
						kind: 'more',
						partId: afterPart.id,
						title: afterPart.title,
						stageName: stage.name,
						count: deltaTotal
					});
				} else if (deltaTotal < 0) {
					items.push({
						kind: 'fewer',
						partId: afterPart.id,
						title: afterPart.title,
						stageName: stage.name,
						count: -deltaTotal
					});
				}
				if (deltaDone < 0) {
					items.push({
						kind: 'undone',
						partId: afterPart.id,
						title: afterPart.title,
						stageName: stage.name,
						count: -deltaDone
					});
				}
			}
		}
	}

	// 2. Partes quitadas del plan, en el orden que tenían antes.
	for (const stage of before.stages) {
		for (const beforePart of stage.parts) {
			if (afterParts.has(beforePart.id)) continue;
			const beforeEntry: IndexedPart = { part: beforePart, stageName: stage.name };
			const { beforeCounts } = accumulate(beforeEntry, undefined);
			items.push({
				kind: 'removed',
				partId: beforePart.id,
				title: beforePart.title,
				stageName: stage.name,
				tasks: beforeCounts ? beforePart.total : null
			});
		}
	}

	// 3. Fechas de etapas con el mismo nombre que ya tenían fecha antes (T42).
	for (const afterStage of after.stages) {
		const beforeStage = beforeStages.get(afterStage.name);
		if (beforeStage && beforeStage.date !== null && beforeStage.date !== afterStage.date) {
			items.push({
				kind: 'date',
				stageName: afterStage.name,
				from: beforeStage.date,
				to: afterStage.date
			});
		}
	}

	let moreSource: ScopeIncreaseSource | null = null;
	if (tasksMore > 0) {
		const singleStage = stagesWithMore.size === 1 ? [...stagesWithMore][0] : undefined;
		if (singleStage !== undefined) {
			const beforeStage = beforeStages.get(singleStage);
			const stageHadCounted =
				beforeStage !== undefined && beforeStage.parts.some((p) => countsForProgress(p.status));
			moreSource = stageHadCounted
				? { kind: 'stage_more', stageName: singleStage, tasks: tasksMore }
				: { kind: 'stage_started', stageName: singleStage, tasks: tasksMore };
		} else {
			moreSource = { kind: 'multiple_more', tasks: tasksMore, parts: partsWithMore };
		}
	}

	return { items, tasksMore, tasksFewer, finished, unfinished, moreSource };
}

/** Causas de una bajada de porcentaje en una semana (contracts/historial.md). */
export function dropCauses(week: Pick<Week, 'changes'>): DropCauses {
	if (!week.changes) return { more: null, unfinished: 0 };
	return {
		more: week.changes.tasksMore > 0 ? week.changes.moreSource : null,
		unfinished: week.changes.unfinished
	};
}

export interface DayEntry {
	day: string;
	state: DayState;
}

export interface BuildWeeksInput {
	days: readonly DayEntry[];
	current: DayEntry;
	endDay: string;
}

/**
 * Construye la serie semanal sin huecos desde la semana del primer día registrado hasta `endDay`.
 * Cada semana toma el último estado guardado en esa semana (lunes a domingo); una semana sin filas
 * repite el estado anterior; la semana de `current.day` usa el estado vivo (`current.state`).
 */
export function buildWeeks({ days, current, endDay }: BuildWeeksInput): Week[] {
	if (days.length === 0) return [];

	const sorted = [...days].sort((a, b) => a.day.localeCompare(b.day));
	const firstDay = sorted[0];
	if (!firstDay) return [];

	const byWeek = new Map<string, DayState>();
	for (const entry of sorted) {
		byWeek.set(weekOf(entry.day), entry.state);
	}

	const firstWeek = weekOf(firstDay.day);
	const rawEndWeek = weekOf(endDay);
	const lastWeek = rawEndWeek < firstWeek ? firstWeek : rawEndWeek;
	const currentWeek = weekOf(current.day);

	const weeks: Week[] = [];
	let prevWeek: Week | null = null;

	for (let w = firstWeek; w <= lastWeek; w = addDays(w, 7)) {
		const state: DayState =
			w === currentWeek ? current.state : (byWeek.get(w) ?? prevWeek?.state ?? current.state);
		const progress = stateProgress(state);
		const changes = prevWeek ? compareStates(prevWeek.state, state) : null;
		const dropped =
			prevWeek !== null &&
			prevWeek.progress.percent !== null &&
			progress.percent !== null &&
			progress.percent < prevWeek.progress.percent;

		const week: Week = { week: w, state, progress, changes, dropped };
		weeks.push(week);
		prevWeek = week;
	}

	return weeks;
}

export interface RecentChangesInput {
	days: readonly DayEntry[];
	current: DayEntry;
}

export interface RecentChangesResult {
	/** Inicio de la ventana (`hoy - 7` o el primer día registrado si hay menos de 7 días). */
	since: string;
	/** `true` si el registro empezó dentro de los últimos 7 días (etiqueta "Desde el {fecha}"). */
	partial: boolean;
	changes: StateChanges;
}

/**
 * Calcula los cambios de los últimos 7 días (o desde el primer día registrado si el historial es
 * más corto, FR-012 a FR-014). Devuelve `null` si aún no hay ninguna fila en el historial.
 */
export function recentChanges({ days, current }: RecentChangesInput): RecentChangesResult | null {
	if (days.length === 0) return null;

	const sorted = [...days].sort((a, b) => a.day.localeCompare(b.day));
	const cutoff = addDays(current.day, -7);

	let baseline: DayEntry | null = null;
	for (const entry of sorted) {
		if (entry.day <= cutoff) {
			baseline = entry;
		} else {
			break;
		}
	}

	if (baseline) {
		return {
			since: cutoff,
			partial: false,
			changes: compareStates(baseline.state, current.state)
		};
	}

	const first = sorted[0];
	if (!first) return null;
	return {
		since: first.day,
		partial: true,
		changes: compareStates(first.state, current.state)
	};
}

export interface SnapshotReplayRow {
	day: string;
	/** Config JSON (objeto o texto JSON) del snapshot, o `null`/`undefined` si no vino config. */
	config: unknown;
	/** Arreglo de `{ id, files, tasks }` (objeto o texto JSON), nunca texto de tareas. */
	specs: unknown;
}

const replayFilesSchema = z.object({
	spec: z.boolean(),
	plan: z.boolean(),
	tasks: z.boolean()
});

const replayTasksSchema = z
	.object({
		total: z.number().int().min(0),
		done: z.number().int().min(0)
	})
	.refine((t) => t.done <= t.total);

const replaySpecSchema = z.object({
	id: z.string().min(1),
	files: replayFilesSchema,
	tasks: replayTasksSchema
});

function maybeParseJson(value: unknown): unknown {
	if (typeof value !== 'string') return value;
	try {
		return JSON.parse(value);
	} catch {
		return null;
	}
}

function parseReplaySpec(raw: unknown): z.output<typeof replaySpecSchema> | null {
	const candidate = maybeParseJson(raw);
	if (typeof candidate !== 'object' || candidate === null) return null;
	const obj = candidate as Record<string, unknown>;
	const normalized = {
		id: obj.id,
		files: maybeParseJson(obj.files),
		tasks: maybeParseJson(obj.tasks)
	};
	const parsed = replaySpecSchema.safeParse(normalized);
	return parsed.success ? parsed.data : null;
}

export interface SnapshotReplayer {
	/** Procesa una fila (en orden cronológico) y devuelve el estado resultante si ya hay config válida. */
	push(row: SnapshotReplayRow): DayEntry | null;
	/** Estados finales por día procesados hasta ahora, en orden de aparición. */
	days(): DayEntry[];
	/** Última config válida vista durante la repetición. */
	currentConfig(): AvancesConfig | null;
	/** Último estado acumulado de cada spec. */
	currentStates(): StatesById;
}

/**
 * Repetidor incremental de snapshots para el relleno paginado (research R3): aplica cada envío en
 * orden cronológico, deriva el estado con `deriveSpecStatus` (principio VI) y conserva el último
 * estado de cada día. Nunca lee ni guarda texto de tareas.
 */
export function createSnapshotReplayer(): SnapshotReplayer {
	let config: AvancesConfig | null = null;
	const states = new Map<string, SpecStateLike>();
	const byDay = new Map<string, DayState>();

	return {
		push(row: SnapshotReplayRow): DayEntry | null {
			if (row.config !== null && row.config !== undefined) {
				const parsedConfig = avancesConfigSchema.safeParse(maybeParseJson(row.config));
				if (parsedConfig.success) {
					config = parsedConfig.data;
				}
			}

			if (row.specs !== null && row.specs !== undefined) {
				const rawSpecs = maybeParseJson(row.specs);
				if (Array.isArray(rawSpecs)) {
					for (const rawSpec of rawSpecs) {
						const spec = parseReplaySpec(rawSpec);
						if (!spec) continue;
						const status = deriveSpecStatus(spec.files, spec.tasks.total, spec.tasks.done);
						states.set(spec.id, { status, total: spec.tasks.total, done: spec.tasks.done });
					}
				}
			}

			if (!config) return null;
			const state = dayState(config, states);
			byDay.set(row.day, state);
			return { day: row.day, state };
		},
		days(): DayEntry[] {
			return [...byDay.entries()].map(([day, state]) => ({ day, state }));
		},
		currentConfig(): AvancesConfig | null {
			return config;
		},
		currentStates(): StatesById {
			return states;
		}
	};
}

/** Repite una secuencia ordenada de envíos y devuelve el último `DayState` de cada día (R3). */
export function replaySnapshots(rows: readonly SnapshotReplayRow[]): DayEntry[] {
	const replayer = createSnapshotReplayer();
	for (const row of rows) {
		replayer.push(row);
	}
	return replayer.days();
}

export interface StatusEvent {
	specId: string | null;
	detailJson: string;
	createdAt: Date;
}

const statusDetailSchema = z.object({
	from: z.enum(SPEC_STATUSES),
	to: z.enum(SPEC_STATUSES)
});

/**
 * Fecha en que se terminó una etapa (research R6, FR-022): el último evento `status_changed` a
 * `done` de cada parte da su fecha y la de la etapa es la mayor. Devuelve `null` si alguna parte no
 * está terminada, le falta el evento o pasó de `not_started` a `done` (llegó ya terminada).
 */
export function stageFinishedAt(
	stage: Pick<Etapa, 'specs'>,
	states: StatesById,
	events: readonly StatusEvent[]
): Date | null {
	if (stage.specs.length === 0) return null;
	for (const spec of stage.specs) {
		if (states.get(spec.id)?.status !== 'done') return null;
	}

	const latestDoneBySpec = new Map<string, { from: (typeof SPEC_STATUSES)[number]; at: Date }>();
	for (const event of events) {
		if (!event.specId) continue;
		const parsed = statusDetailSchema.safeParse(maybeParseJson(event.detailJson));
		if (!parsed.success || parsed.data.to !== 'done') continue;
		const prev = latestDoneBySpec.get(event.specId);
		if (!prev || event.createdAt.getTime() >= prev.at.getTime()) {
			latestDoneBySpec.set(event.specId, { from: parsed.data.from, at: event.createdAt });
		}
	}

	let latest: Date | null = null;
	for (const spec of stage.specs) {
		const record = latestDoneBySpec.get(spec.id);
		if (!record || record.from === 'not_started') return null;
		if (!latest || record.at.getTime() > latest.getTime()) {
			latest = record.at;
		}
	}

	return latest;
}
