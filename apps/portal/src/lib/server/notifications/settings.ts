// Preferencias y línea base de correos de avance por proyecto (spec 013, data-model.md, R4).
// Ninguna consulta lee `spec_states.items_json`: la línea base es siempre un `DayState`.
import {
	avancesConfigSchema,
	dayState,
	parseDayState,
	type AvancesConfig,
	type DayState,
	type SpecStateLike
} from '@avances/core';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { calendarDay } from '#lib/calendar.js';
import type { Db } from '#lib/server/db/index.js';
import { projectNotifications, projects, specStates } from '#lib/server/db/schema.js';

const baselineSkipEntrySchema = z.union([
	z.string().min(1),
	z.strictObject({
		id: z.string().min(1),
		day: z.iso.date()
	})
]);
const baselineSkipSchema = z.array(baselineSkipEntrySchema);

export interface ProjectNotificationSettings {
	enabled: boolean;
	changedAt: Date | null;
	changedBy: string | null;
	baseline: DayState | null;
	baselineStatus: 'active' | 'finished' | null;
	baselineDay: string | null;
	baselineSkip: string[];
	baselineAt: Date | null;
}

export interface NotificationChangeOptions {
	changedBy?: string | null;
	now?: Date;
}

export function parseStoredConfig(json: string | null): AvancesConfig | null {
	if (!json) return null;
	try {
		const raw: unknown = JSON.parse(json);
		const parsed = avancesConfigSchema.safeParse(raw);
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

export function parseBaselineSkip(json: string | null): string[] {
	if (!json) return [];
	try {
		const raw: unknown = JSON.parse(json);
		const parsed = baselineSkipSchema.safeParse(raw);
		if (!parsed.success) return [];
		return parsed.data.map((entry) => (typeof entry === 'string' ? entry : entry.id));
	} catch {
		return [];
	}
}

/**
 * Enciende los correos de avance de un proyecto y fija la línea base con su estado vivo
 * (`dayState` con la config vigente y `spec_states`, sin `items_json`), o vacía si todavía no
 * tiene config (FR-009, R4). Si ya estaban encendidos, no cambia nada ni reinicia la línea base
 * (T2-4). Conserva las bajas existentes.
 */
export async function enableNotifications(
	db: Db,
	projectId: string,
	options: NotificationChangeOptions = {}
): Promise<ProjectNotificationSettings> {
	const at = options.now ?? new Date();
	const changedBy = options.changedBy ?? null;

	const [existing, [project], stateRows] = await Promise.all([
		loadNotificationSettings(db, projectId),
		db
			.select({
				id: projects.id,
				status: projects.status,
				configJson: projects.configJson
			})
			.from(projects)
			.where(eq(projects.id, projectId))
			.limit(1),
		// Nunca se selecciona `items_json` (FR-005, constitución III).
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

	if (!project) {
		throw new Error(`enableNotifications: proyecto inexistente (${projectId})`);
	}

	if (existing.enabled) {
		return existing;
	}

	const config = parseStoredConfig(project.configJson);
	let baselineJson: string | null = null;
	let baselineStatus: 'active' | 'finished' | null = null;
	let baselineDay: string | null = null;
	let baselineAt: Date | null = null;

	if (config) {
		const statesById = new Map<string, SpecStateLike>(
			stateRows.map((row) => [
				row.specId,
				{ status: row.status, total: row.tasksTotal, done: row.tasksDone }
			])
		);
		baselineJson = JSON.stringify(dayState(config, statesById));
		baselineStatus = project.status;
		baselineDay = calendarDay(at);
		baselineAt = at;
	}

	await db
		.insert(projectNotifications)
		.values({
			projectId,
			enabled: true,
			changedAt: at,
			changedBy,
			baselineJson,
			baselineStatus,
			baselineDay,
			baselineSkipJson: null,
			baselineAt
		})
		.onConflictDoUpdate({
			target: projectNotifications.projectId,
			set: {
				enabled: true,
				changedAt: at,
				changedBy,
				baselineJson,
				baselineStatus,
				baselineDay,
				baselineSkipJson: null,
				baselineAt
			},
			setWhere: eq(projectNotifications.enabled, false)
		});

	return loadNotificationSettings(db, projectId);
}

/**
 * Apaga los correos de avance de un proyecto. Conserva la línea base y las bajas existentes
 * (contracts/tarea.md; al volver a encender se fijará una línea base nueva).
 */
export async function disableNotifications(
	db: Db,
	projectId: string,
	options: NotificationChangeOptions = {}
): Promise<void> {
	const at = options.now ?? new Date();
	const changedBy = options.changedBy ?? null;

	await db
		.insert(projectNotifications)
		.values({
			projectId,
			enabled: false,
			changedAt: at,
			changedBy,
			baselineJson: null,
			baselineStatus: null,
			baselineDay: null,
			baselineSkipJson: null,
			baselineAt: null
		})
		.onConflictDoUpdate({
			target: projectNotifications.projectId,
			set: {
				enabled: false,
				changedAt: at,
				changedBy
			}
		});
}

/** Carga la configuración actual de correos de avance de un proyecto (sin fila = apagado). */
export async function loadNotificationSettings(
	db: Db,
	projectId: string
): Promise<ProjectNotificationSettings> {
	const [row] = await db
		.select()
		.from(projectNotifications)
		.where(eq(projectNotifications.projectId, projectId))
		.limit(1);

	if (!row) {
		return {
			enabled: false,
			changedAt: null,
			changedBy: null,
			baseline: null,
			baselineStatus: null,
			baselineDay: null,
			baselineSkip: [],
			baselineAt: null
		};
	}

	return {
		enabled: row.enabled,
		changedAt: row.changedAt,
		changedBy: row.changedBy,
		baseline: row.baselineJson ? parseDayState(row.baselineJson) : null,
		baselineStatus: row.baselineStatus,
		baselineDay: row.baselineDay,
		baselineSkip: parseBaselineSkip(row.baselineSkipJson),
		baselineAt: row.baselineAt
	};
}
