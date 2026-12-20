// Lecturas del historial diario para Resumen e Historial (spec 011, contracts/historial.md, R1).
// Todas filtran por `projectId`, leen solo `project_days` (nunca `items_json`) e ignoran filas
// cuyo JSON no cumpla `DayState` sin tumbar la página.
import { addDays, parseDayState, type DayEntry } from '@avances/core';
import { and, asc, desc, eq, lte, min, sql } from 'drizzle-orm';
import type { Db } from '#lib/server/db/index.js';
import { projectDays } from '#lib/server/db/schema.js';

export type StoredDay = DayEntry;

function parseRows(rows: readonly { day: string; stagesJson: string }[]): StoredDay[] {
	const out: StoredDay[] = [];
	const seen = new Set<string>();
	for (const row of rows) {
		if (seen.has(row.day)) continue;
		const state = parseDayState(row.stagesJson);
		if (!state) continue;
		seen.add(row.day);
		out.push({ day: row.day, state });
	}
	return out.sort((a, b) => a.day.localeCompare(b.day));
}

/**
 * Devuelve a lo más 2 filas para "últimos 7 días" en el Resumen: la última fila con
 * `day <= today - 7` (línea base) y la primera fila del proyecto (por si el historial empezó
 * dentro de los últimos 7 días).
 */
export async function loadRecentDays(
	db: Db,
	projectId: string,
	today: string
): Promise<StoredDay[]> {
	const cutoff = addDays(today, -7);
	const [baselineRows, firstRows] = await Promise.all([
		db
			.select({ day: projectDays.day, stagesJson: projectDays.stagesJson })
			.from(projectDays)
			.where(and(eq(projectDays.projectId, projectId), lte(projectDays.day, cutoff)))
			.orderBy(desc(projectDays.day))
			.limit(1),
		db
			.select({ day: projectDays.day, stagesJson: projectDays.stagesJson })
			.from(projectDays)
			.where(eq(projectDays.projectId, projectId))
			.orderBy(asc(projectDays.day))
			.limit(1)
	]);

	return parseRows([...firstRows, ...baselineRows]);
}

interface WeekEndRow {
	day: string;
	stages_json: string;
}

/**
 * Devuelve la última fila de cada semana lunes-domingo del proyecto, ordenada por día ascendente.
 * Usa `date(day, 'weekday 0', '-6 days')` (lunes de la semana en SQLite, research R1).
 */
export async function loadWeekEnds(db: Db, projectId: string): Promise<StoredDay[]> {
	const rows = await db.all<WeekEndRow>(sql`
		SELECT d.day, d.stages_json
		FROM project_days d
		INNER JOIN (
			SELECT MAX(day) AS max_day
			FROM project_days
			WHERE project_id = ${projectId}
			GROUP BY date(day, 'weekday 0', '-6 days')
		) w ON d.day = w.max_day
		WHERE d.project_id = ${projectId}
		ORDER BY d.day ASC
	`);

	return parseRows(rows.map((r) => ({ day: r.day, stagesJson: r.stages_json })));
}

/** Primer día registrado del proyecto, o `null` sin filas. `loadWeekEnds` no sirve: trae la última de cada semana. */
export async function loadFirstDay(db: Db, projectId: string): Promise<string | null> {
	const [row] = await db
		.select({ day: min(projectDays.day) })
		.from(projectDays)
		.where(eq(projectDays.projectId, projectId));
	return row?.day ?? null;
}
