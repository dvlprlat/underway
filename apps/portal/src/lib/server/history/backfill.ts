// Relleno único del historial anterior a 011 (spec 011, research R3, T155).
//
// En la primera visita a un proyecto con `projects.history_backfilled_at IS NULL`, repite sus
// envíos guardados en páginas de 200 sin sacar `items` ni `payload_json` completo de la base,
// inserta los días que falten con `ON CONFLICT DO NOTHING` respetando el límite de 100 parámetros
// de D1 (T130) y marca `history_backfilled_at`. Si falla, devuelve `false` y el siguiente intento
// lo reintenta.
import {
	avancesConfigSchema,
	createSnapshotReplayer,
	dayState,
	type AvancesConfig,
	type DayState,
	type SpecStateLike
} from '@avances/core';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { calendarDay } from '#lib/format.js';
import { describeError } from '#lib/server/auth/index.js';
import type { Db } from '#lib/server/db/index.js';
import { projectDays, projects, specStates } from '#lib/server/db/schema.js';

export const BACKFILL_PAGE_SIZE = 200;
/** 4 columnas por fila en `project_days` → 24 filas = 96 parámetros (≤ 100 de D1, T130). */
const DAYS_PER_INSERT = 24;

interface SnapshotPageRow {
	id: string;
	received_at: number;
	config: string | null;
	specs: string | null;
}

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

function chunk<T>(items: readonly T[], size: number): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
	return out;
}

async function fetchSnapshotPage(
	db: Db,
	projectId: string,
	cursor: { receivedAt: number; id: string } | null
): Promise<SnapshotPageRow[]> {
	// Nunca devuelve `payload_json` entero ni `$.specs[*].items` (principio III, research R3).
	const cursorClause = cursor
		? sql`AND (s.received_at, s.id) > (${cursor.receivedAt}, ${cursor.id})`
		: sql``;

	return db.all<SnapshotPageRow>(sql`
		SELECT
			s.id,
			s.received_at,
			json_extract(s.payload_json, '$.config') AS config,
			(
				SELECT json_group_array(
					json_object(
						'id', json_extract(j.value, '$.id'),
						'files', json_extract(j.value, '$.files'),
						'tasks', json_extract(j.value, '$.tasks')
					)
				)
				FROM json_each(s.payload_json, '$.specs') j
			) AS specs
		FROM snapshots s
		WHERE s.project_id = ${projectId} ${cursorClause}
		ORDER BY s.received_at, s.id
		LIMIT ${BACKFILL_PAGE_SIZE}
	`);
}

export async function ensureHistory(db: Db, projectId: string, now: Date): Promise<boolean> {
	try {
		const [project] = await db
			.select({
				configJson: projects.configJson,
				historyBackfilledAt: projects.historyBackfilledAt
			})
			.from(projects)
			.where(eq(projects.id, projectId))
			.limit(1);

		if (!project || project.historyBackfilledAt !== null) return true;

		const replayer = createSnapshotReplayer();
		const recordedAtByDay = new Map<string, Date>();
		let cursor: { receivedAt: number; id: string } | null = null;

		for (;;) {
			const page = await fetchSnapshotPage(db, projectId, cursor);
			for (const row of page) {
				const receivedAt = new Date(row.received_at);
				const day = calendarDay(receivedAt);
				const emitted = replayer.push({ day, config: row.config, specs: row.specs });
				if (emitted) {
					recordedAtByDay.set(day, receivedAt);
				}
			}
			if (page.length < BACKFILL_PAGE_SIZE) break;
			const last = page[page.length - 1];
			cursor = { receivedAt: last.received_at, id: last.id };
		}

		const byDay = new Map<string, { state: DayState; recordedAt: Date }>();
		for (const entry of replayer.days()) {
			byDay.set(entry.day, {
				state: entry.state,
				recordedAt: recordedAtByDay.get(entry.day) ?? now
			});
		}

		// Límite conocido (R3): los reinicios anteriores a 011 no quedaron fechados. Si el estado vivo
		// difiere del último día repetido, guardamos el vivo con la fecha de hoy.
		const liveConfig = parseStoredConfig(project.configJson);
		if (liveConfig) {
			const liveRows = await db
				.select({
					specId: specStates.specId,
					status: specStates.status,
					tasksTotal: specStates.tasksTotal,
					tasksDone: specStates.tasksDone
				})
				.from(specStates)
				.where(eq(specStates.projectId, projectId));

			const liveStates = new Map<string, SpecStateLike>(
				liveRows.map((r) => [
					r.specId,
					{ status: r.status, total: r.tasksTotal, done: r.tasksDone }
				])
			);
			const liveState = dayState(liveConfig, liveStates);
			const replayed = replayer.days();
			const lastReplayed = replayed[replayed.length - 1];
			if (!lastReplayed || JSON.stringify(lastReplayed.state) !== JSON.stringify(liveState)) {
				byDay.set(calendarDay(now), { state: liveState, recordedAt: now });
			}
		}

		const rowsToInsert = [...byDay.entries()].map(([day, { state, recordedAt }]) => ({
			projectId,
			day,
			stagesJson: JSON.stringify(state),
			recordedAt
		}));

		for (const batch of chunk(rowsToInsert, DAYS_PER_INSERT)) {
			await db
				.insert(projectDays)
				.values(batch)
				.onConflictDoNothing({ target: [projectDays.projectId, projectDays.day] });
		}

		await db
			.update(projects)
			.set({ historyBackfilledAt: now })
			.where(and(eq(projects.id, projectId), isNull(projects.historyBackfilledAt)));

		return true;
	} catch (error) {
		console.error('history: no se pudo rellenar el historial del proyecto', describeError(error));
		return false;
	}
}
