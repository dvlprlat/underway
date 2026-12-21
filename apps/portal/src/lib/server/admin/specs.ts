// Reinicio y lectura del estado guardado de specs (005 US6, 007 US5; data-model.md).
// Borra solo la fila de `spec_states`; conserva `snapshots` y `events`.
import { projectSlugSchema, specIdSchema, type SpecStatus } from '@avances/core';
import { and, asc, eq, sql } from 'drizzle-orm';
import { calendarDay } from '#lib/calendar.js';
import { describeError } from '#lib/server/auth/index.js';
import type { Db } from '#lib/server/db/index.js';
import { projectNotifications, projects, specStates } from '#lib/server/db/schema.js';
import { recordProjectDay } from '#lib/server/history/record.js';
import type { AdminDeps } from './deps.js';
import { AdminError } from './errors.js';

export interface SpecStateEntry {
	specId: string;
	status: SpecStatus;
	tasksDone: number;
	tasksTotal: number;
	branch: string | null;
	updatedAt: Date;
}

/** Lista los specs con estado guardado de un proyecto, ordenados por `spec_id`. */
export async function listSpecStates(
	{ db }: Pick<AdminDeps, 'db'>,
	projectSlug: string
): Promise<SpecStateEntry[]> {
	if (!projectSlugSchema.safeParse(projectSlug).success) {
		throw new AdminError('project_not_found');
	}
	const [project] = await db
		.select({ id: projects.id })
		.from(projects)
		.where(eq(projects.slug, projectSlug))
		.limit(1);
	if (!project) throw new AdminError('project_not_found');

	return db
		.select({
			specId: specStates.specId,
			status: specStates.status,
			tasksDone: specStates.tasksDone,
			tasksTotal: specStates.tasksTotal,
			branch: specStates.branch,
			updatedAt: specStates.updatedAt
		})
		.from(specStates)
		.where(eq(specStates.projectId, project.id))
		.orderBy(asc(specStates.specId));
}

export async function resetSpec(
	{
		db,
		now = () => new Date(),
		recordDay = recordProjectDay
	}: Pick<AdminDeps, 'db'> &
		Partial<Pick<AdminDeps, 'now'>> & {
			recordDay?: (db: Db, projectId: string, at: Date) => Promise<void>;
		},
	projectSlug: string,
	specId: string
): Promise<void> {
	if (!projectSlugSchema.safeParse(projectSlug).success) {
		throw new AdminError('project_not_found');
	}
	const [project] = await db
		.select({ id: projects.id })
		.from(projects)
		.where(eq(projects.slug, projectSlug))
		.limit(1);
	if (!project) throw new AdminError('project_not_found');

	if (!specIdSchema.safeParse(specId).success) {
		throw new AdminError('spec_state_not_found');
	}

	const at = now();
	const resetDay = calendarDay(at);

	// En el mismo `batch`: si el proyecto tiene fila en `project_notifications` y el spec existe,
	// guarda `{ id, day }` en `baseline_skip_json` sin duplicar (spec 013, R4, P1-2) y borra la
	// fila de `spec_states`. Si el spec no existe, el EXISTS evita tocar `project_notifications`.
	const [, deleted] = await db.batch([
		db
			.update(projectNotifications)
			.set({
				baselineSkipJson: sql`CASE
					WHEN EXISTS (
						SELECT 1 FROM json_each(COALESCE(${projectNotifications.baselineSkipJson}, '[]'))
						WHERE CASE WHEN json_type(value) = 'object' THEN json_extract(value, '$.id') ELSE value END = ${specId}
					) THEN (
						SELECT json_group_array(
							CASE
								WHEN (CASE WHEN json_type(value) = 'object' THEN json_extract(value, '$.id') ELSE value END) = ${specId}
								THEN json_object('id', ${specId}, 'day', ${resetDay})
								ELSE json(value)
							END
						)
						FROM json_each(COALESCE(${projectNotifications.baselineSkipJson}, '[]'))
					)
					ELSE json_insert(
						COALESCE(${projectNotifications.baselineSkipJson}, '[]'),
						'$[#]',
						json_object('id', ${specId}, 'day', ${resetDay})
					)
				END`
			})
			.where(
				and(
					eq(projectNotifications.projectId, project.id),
					sql`EXISTS (
						SELECT 1 FROM ${specStates}
						WHERE ${specStates.projectId} = ${project.id}
							AND ${specStates.specId} = ${specId}
					)`
				)
			),
		db
			.delete(specStates)
			.where(and(eq(specStates.projectId, project.id), eq(specStates.specId, specId)))
			.returning({ specId: specStates.specId })
	]);

	if (deleted.length === 0) throw new AdminError('spec_state_not_found');

	// Registro diario tras el reinicio (spec 011, R2, T154): si falla, no impide el reinicio.
	try {
		await recordDay(db, project.id, at);
	} catch (error) {
		console.error(
			'history: no se pudo registrar el día tras reiniciar el spec',
			describeError(error)
		);
	}
}
