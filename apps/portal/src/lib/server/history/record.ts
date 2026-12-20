// Registro diario del estado del proyecto (spec 011, research R2, T154).
//
// Corre después de `db.batch()` en la ingesta o tras un reinicio de spec. Relee la config vigente
// y `spec_states` (sin `items_json`) y guarda el estado completo del proyecto en `project_days` con
// un upsert que ignora escrituras cuyo `recorded_at` sea menor al ya guardado.
import {
	avancesConfigSchema,
	dayState,
	type AvancesConfig,
	type SpecStateLike
} from '@avances/core';
import { eq, sql } from 'drizzle-orm';
import { calendarDay } from '#lib/format.js';
import type { Db } from '#lib/server/db/index.js';
import { projectDays, projects, specStates } from '#lib/server/db/schema.js';

function parseStoredConfig(json: string | null): AvancesConfig | null {
	if (!json) return null;
	try {
		const raw: unknown = JSON.parse(json);
		const parsed = avancesConfigSchema.safeParse(raw);
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

export async function recordProjectDay(
	db: Db,
	projectId: string,
	receivedAt: Date,
	clock: () => Date = () => new Date()
): Promise<void> {
	// `day` sale de la hora de recepción; `recordedAt` se toma justo antes del SELECT del estado
	// (data-model.md) para que un envío recibido antes pero guardado después (que ya ve ambos
	// cambios) no quede descartado por uno recibido después pero guardado antes.
	const day = calendarDay(receivedAt);
	const recordedAt = clock();

	const [[project], stateRows] = await Promise.all([
		db
			.select({ configJson: projects.configJson })
			.from(projects)
			.where(eq(projects.id, projectId))
			.limit(1),
		// Nunca se selecciona `items_json`: el historial no guarda texto de tareas (FR-037).
		db
			.select({
				specId: specStates.specId,
				status: specStates.status,
				tasksTotal: specStates.tasksTotal,
				tasksDone: specStates.tasksDone
			})
			.from(specStates)
			.where(eq(specStates.projectId, projectId))
	]);

	const config = parseStoredConfig(project?.configJson ?? null);
	if (!config) return;

	const statesById = new Map<string, SpecStateLike>(
		stateRows.map((row) => [
			row.specId,
			{ status: row.status, total: row.tasksTotal, done: row.tasksDone }
		])
	);

	const stagesJson = JSON.stringify(dayState(config, statesById));

	await db
		.insert(projectDays)
		.values({
			projectId,
			day,
			stagesJson,
			recordedAt
		})
		.onConflictDoUpdate({
			target: [projectDays.projectId, projectDays.day],
			set: {
				stagesJson: sql`excluded.stages_json`,
				recordedAt: sql`excluded.recorded_at`
			},
			setWhere: sql`excluded.recorded_at >= ${projectDays.recordedAt}`
		});
}
