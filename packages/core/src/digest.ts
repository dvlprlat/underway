// Comparación pura entre la línea base y el estado actual del proyecto para los correos de avance
// (spec 013, contracts/resumen.md). Sin D1, sin fechas del sistema y sin textos en español.
import { z } from 'zod';
import { stateProgress, type DayPart, type DayState } from './history.ts';
import { sumStates } from './progress.ts';

export type DigestProjectStatus = 'active' | 'finished';

export interface DigestSide {
	state: DayState;
	status: DigestProjectStatus;
}

export interface DigestInput {
	baseline: DigestSide;
	current: DigestSide & { closedAt: Date | null };
	/** Ids de partes con `tecnico: true` en la config vigente. */
	technical: ReadonlySet<string>;
	/** Ids de `baseline_skip_json` (partes cuyo avance se borró desde la línea base, R4). */
	skip: ReadonlySet<string>;
}

export const DIGEST_HEADLINES = [
	'project_finished',
	'project_reopened',
	'stages_finished',
	'parts_finished',
	'dates_moved',
	'percent_dropped'
] as const;

export type DigestHeadline = (typeof DIGEST_HEADLINES)[number];

export const partRefSchema = z.strictObject({
	id: z.string().min(1),
	title: z.string().min(1),
	technical: z.boolean()
});

export const finishedStageDigestSchema = z.strictObject({
	name: z.string().min(1),
	parts: z.array(partRefSchema)
});

export const movedDateDigestSchema = z.strictObject({
	stage: z.string().min(1),
	from: z.iso.date(),
	to: z.iso.date().nullable()
});

export const reopenedPartDigestSchema = partRefSchema.extend({
	added: z.number().int().min(0)
});

export const removedPartDigestSchema = partRefSchema.extend({
	total: z.number().int().min(0)
});

export const progressDigestSchema = z.strictObject({
	headline: z.enum(DIGEST_HEADLINES),
	progress: z.strictObject({
		before: z.number().int().min(0).max(100).nullable(),
		after: z.number().int().min(0).max(100).nullable(),
		done: z.number().int().min(0),
		total: z.number().int().min(0)
	}),
	finishedStages: z.array(finishedStageDigestSchema),
	finishedParts: z.array(partRefSchema),
	movedDates: z.array(movedDateDigestSchema),
	reopenedParts: z.array(reopenedPartDigestSchema),
	removedParts: z.array(removedPartDigestSchema),
	tasksAdded: z.number().int().min(0),
	tasksRemoved: z.number().int().min(0),
	tasksDone: z.number().int().min(0),
	tasksUndone: z.number().int().min(0),
	closedAt: z.string().nullable()
});

export type PartRef = z.output<typeof partRefSchema>;
export type FinishedStageDigest = z.output<typeof finishedStageDigestSchema>;
export type MovedDateDigest = z.output<typeof movedDateDigestSchema>;
export type ReopenedPartDigest = z.output<typeof reopenedPartDigestSchema>;
export type RemovedPartDigest = z.output<typeof removedPartDigestSchema>;
export type ProgressDigest = z.output<typeof progressDigestSchema>;

/** Valida el JSON guardado en `notification_runs.digest_json`. Devuelve `null` si es inválido. */
export function parseProgressDigest(json: string): ProgressDigest | null {
	try {
		const raw: unknown = JSON.parse(json);
		const parsed = progressDigestSchema.safeParse(raw);
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

/** Una parte terminada real tiene `status === 'done'` y al menos una tarea (caso 20). */
function isFinishedPart(part: DayPart | undefined): boolean {
	return part !== undefined && part.status === 'done' && part.total > 0;
}

/** Partes que entran en el porcentaje (`in_progress` y `done`, igual que `progress.ts`). */
function isCountedPart(part: DayPart | undefined): boolean {
	return part !== undefined && (part.status === 'in_progress' || part.status === 'done');
}

function indexParts(state: DayState): Map<string, DayPart> {
	const map = new Map<string, DayPart>();
	for (const stage of state.stages) {
		for (const part of stage.parts) {
			map.set(part.id, part);
		}
	}
	return map;
}

function toPartRef(part: DayPart, technical: ReadonlySet<string>): PartRef {
	return {
		id: part.id,
		title: part.title,
		technical: technical.has(part.id)
	};
}

/**
 * Compara la línea base con el estado actual y devuelve un resumen estructurado si hubo algún hito
 * que amerite correo (FR-001), o `null` si no se debe mandar correo.
 */
export function progressDigest(input: DigestInput): ProgressDigest | null {
	const { baseline, current, technical, skip } = input;

	// FR-012: un proyecto terminado no manda más correos hasta que se reabra.
	if (baseline.status === 'finished' && current.status === 'finished') {
		return null;
	}

	const baselineParts = indexParts(baseline.state);
	const currentParts = indexParts(current.state);

	// Para medir el porcentaje base y las bajadas, toda parte en `skip` vale en la base lo mismo
	// que en el estado actual (R4): no aporta bajada ni subida ficticia.
	const effectiveBaselineParts: DayPart[] = [];
	const seenBaselineIds = new Set<string>();
	for (const stage of baseline.state.stages) {
		for (const part of stage.parts) {
			seenBaselineIds.add(part.id);
			if (skip.has(part.id)) {
				const cur = currentParts.get(part.id);
				if (cur) effectiveBaselineParts.push(cur);
			} else {
				effectiveBaselineParts.push(part);
			}
		}
	}
	for (const id of skip) {
		if (!seenBaselineIds.has(id)) {
			const cur = currentParts.get(id);
			if (cur) effectiveBaselineParts.push(cur);
		}
	}

	const baselineProgress = sumStates(effectiveBaselineParts);
	const currentProgress = stateProgress(current.state);

	// Partes recién terminadas, reabiertas y conteos de tareas sobre las partes actuales.
	const newlyFinishedIds = new Set<string>();
	const reopenedParts: ReopenedPartDigest[] = [];
	let tasksAdded = 0;
	let tasksRemoved = 0;
	let tasksDone = 0;
	let tasksUndone = 0;

	for (const stage of current.state.stages) {
		for (const part of stage.parts) {
			if (skip.has(part.id)) continue;
			const basePart = baselineParts.get(part.id);

			if (isFinishedPart(part) && !isFinishedPart(basePart)) {
				newlyFinishedIds.add(part.id);
			} else if (isFinishedPart(basePart) && !isFinishedPart(part)) {
				const baseTotal = basePart?.total ?? 0;
				reopenedParts.push({
					...toPartRef(part, technical),
					added: Math.max(0, part.total - baseTotal)
				});
			}

			const baseDone = basePart ? basePart.done : 0;
			// Solo cuenta en `tasksAdded` lo que entra al porcentaje (`in_progress` o `done` ahora; T2-5).
			if (isCountedPart(part)) {
				const baseCountedTotal = isCountedPart(basePart) && basePart ? basePart.total : 0;
				tasksAdded += Math.max(0, part.total - baseCountedTotal);
			}
			if (basePart) {
				tasksRemoved += Math.max(0, basePart.total - part.total);
				tasksUndone += Math.max(0, basePart.done - part.done);
			}
			tasksDone += Math.max(0, part.done - baseDone);
		}
	}

	// Partes quitadas del plan (presentes en la base y ausentes en el estado actual).
	const removedParts: RemovedPartDigest[] = [];
	for (const stage of baseline.state.stages) {
		for (const basePart of stage.parts) {
			if (skip.has(basePart.id) || currentParts.has(basePart.id)) continue;
			removedParts.push({
				...toPartRef(basePart, technical),
				total: basePart.total
			});
			tasksRemoved += basePart.total;
		}
	}

	// Etapas terminadas: al menos una parte, todas terminadas ahora, y al menos una recién terminada.
	const finishedStages: FinishedStageDigest[] = [];
	const finishedStagePartIds = new Set<string>();
	for (const stage of current.state.stages) {
		if (stage.parts.length === 0) continue;
		const allDone = stage.parts.every((part) => isFinishedPart(part));
		const anyNewlyFinished = stage.parts.some((part) => newlyFinishedIds.has(part.id));
		if (allDone && anyNewlyFinished) {
			finishedStages.push({
				name: stage.name,
				parts: stage.parts.map((part) => toPartRef(part, technical))
			});
			for (const part of stage.parts) {
				finishedStagePartIds.add(part.id);
			}
		}
	}

	// Partes terminadas sueltas (no pertenecen a una etapa terminada).
	const finishedParts: PartRef[] = [];
	for (const stage of current.state.stages) {
		for (const part of stage.parts) {
			if (newlyFinishedIds.has(part.id) && !finishedStagePartIds.has(part.id)) {
				finishedParts.push(toPartRef(part, technical));
			}
		}
	}

	// Fechas estimadas movidas o quitadas (por nombre de etapa; primera fecha no cuenta).
	const baselineStages = new Map(baseline.state.stages.map((s) => [s.name, s]));
	const movedDates: MovedDateDigest[] = [];
	for (const stage of current.state.stages) {
		const baseStage = baselineStages.get(stage.name);
		if (baseStage && baseStage.date !== null && baseStage.date !== stage.date) {
			movedDates.push({
				stage: stage.name,
				from: baseStage.date,
				to: stage.date
			});
		}
	}

	const projectFinished = baseline.status === 'active' && current.status === 'finished';
	const projectReopened = baseline.status === 'finished' && current.status === 'active';
	const beforePercent = baselineProgress.percent;
	const afterPercent = currentProgress.percent;
	const bigDrop =
		beforePercent !== null && afterPercent !== null && beforePercent - afterPercent >= 5;

	let headline: DigestHeadline | null = null;
	if (projectFinished) {
		headline = 'project_finished';
	} else if (projectReopened) {
		headline = 'project_reopened';
	} else if (finishedStages.length > 0) {
		headline = 'stages_finished';
	} else if (finishedParts.length > 0) {
		headline = 'parts_finished';
	} else if (movedDates.length > 0) {
		headline = 'dates_moved';
	} else if (bigDrop) {
		headline = 'percent_dropped';
	}

	if (headline === null) {
		return null;
	}

	return {
		headline,
		progress: {
			before: beforePercent,
			after: afterPercent,
			done: currentProgress.done,
			total: currentProgress.total
		},
		finishedStages,
		finishedParts,
		movedDates,
		reopenedParts,
		removedParts,
		tasksAdded,
		tasksRemoved,
		tasksDone,
		tasksUndone,
		closedAt:
			headline === 'project_finished' && current.closedAt ? current.closedAt.toISOString() : null
	};
}
