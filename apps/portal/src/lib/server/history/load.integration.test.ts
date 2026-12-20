import { type DayState } from '@avances/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '#lib/server/db/index.js';
import { projectDays } from '#lib/server/db/schema.js';
import {
	resetIngestTables,
	seedIngestFixtures,
	type IngestFixtures
} from '#lib/server/ingest/test-fixtures.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { loadRecentDays, loadWeekEnds } from './load.js';

function makeState(done: number, total = 10): DayState {
	return {
		stages: [
			{
				name: 'Base',
				date: null,
				parts: [
					{
						id: '001-a',
						title: 'Parte A',
						status: done === total ? 'done' : 'in_progress',
						total,
						done
					}
				]
			}
		]
	};
}

describe('loadRecentDays y loadWeekEnds (integración con D1, T016)', () => {
	let d1: TestD1;
	let fx: IngestFixtures;

	beforeAll(async () => {
		d1 = await createTestD1();
		fx = await seedIngestFixtures(d1.db);
	}, 30_000);

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await resetIngestTables(d1.db);
	});

	it('loadWeekEnds separa domingo y lunes seguidos y toma solo el último día de cada semana', async () => {
		const db = getDb(d1.db);
		const at = new Date('2026-12-21T18:00:00Z');
		// Semana del lunes 2026-12-14: martes (15), viernes (18) y domingo (20) -> gana el domingo (20).
		// Semana del lunes 2026-12-21: lunes (21) -> semana aparte.
		await db.insert(projectDays).values([
			{
				projectId: fx.demo.projectId,
				day: '2026-12-15',
				stagesJson: JSON.stringify(makeState(1)),
				recordedAt: at
			},
			{
				projectId: fx.demo.projectId,
				day: '2026-12-18',
				stagesJson: JSON.stringify(makeState(3)),
				recordedAt: at
			},
			{
				projectId: fx.demo.projectId,
				day: '2026-12-20',
				stagesJson: JSON.stringify(makeState(5)),
				recordedAt: at
			},
			{
				projectId: fx.demo.projectId,
				day: '2026-12-21',
				stagesJson: JSON.stringify(makeState(8)),
				recordedAt: at
			}
		]);

		const weeks = await loadWeekEnds(db, fx.demo.projectId);
		expect(weeks.map((w) => w.day)).toEqual(['2026-12-20', '2026-12-21']);
		expect(weeks[0].state.stages[0].parts[0].done).toBe(5);
		expect(weeks[1].state.stages[0].parts[0].done).toBe(8);
	});

	it('con una sola fila devuelve esa sola fila sin duplicarla en loadRecentDays ni loadWeekEnds', async () => {
		const db = getDb(d1.db);
		const at = new Date('2026-12-10T18:00:00Z');
		await db.insert(projectDays).values({
			projectId: fx.demo.projectId,
			day: '2026-12-10',
			stagesJson: JSON.stringify(makeState(4)),
			recordedAt: at
		});

		// Cuando esa única fila es además <= hoy - 7, first y baseline son el mismo día: se deduplica.
		const recent = await loadRecentDays(db, fx.demo.projectId, '2026-12-19');
		expect(recent).toHaveLength(1);
		expect(recent[0].day).toBe('2026-12-10');

		// Cuando esa única fila es reciente (> hoy - 7), devuelve solo esa primera fila.
		const recentShort = await loadRecentDays(db, fx.demo.projectId, '2026-12-12');
		expect(recentShort).toHaveLength(1);
		expect(recentShort[0].day).toBe('2026-12-10');

		const weeks = await loadWeekEnds(db, fx.demo.projectId);
		expect(weeks).toHaveLength(1);
		expect(weeks[0].day).toBe('2026-12-10');
	});

	it('loadRecentDays devuelve a lo más 2 filas: primera fila y línea base <= hoy - 7', async () => {
		const db = getDb(d1.db);
		const at = new Date('2026-12-19T18:00:00Z');
		await db.insert(projectDays).values([
			{
				projectId: fx.demo.projectId,
				day: '2026-12-01',
				stagesJson: JSON.stringify(makeState(1)),
				recordedAt: at
			},
			{
				projectId: fx.demo.projectId,
				day: '2026-12-05',
				stagesJson: JSON.stringify(makeState(2)),
				recordedAt: at
			},
			{
				projectId: fx.demo.projectId,
				day: '2026-12-11',
				stagesJson: JSON.stringify(makeState(4)),
				recordedAt: at
			},
			{
				projectId: fx.demo.projectId,
				day: '2026-12-15',
				stagesJson: JSON.stringify(makeState(7)),
				recordedAt: at
			},
			{
				projectId: fx.demo.projectId,
				day: '2026-12-18',
				stagesJson: JSON.stringify(makeState(9)),
				recordedAt: at
			}
		]);

		// hoy = 2026-12-19 → cutoff = 2026-12-12 → primera = 2026-12-01, baseline = 2026-12-11
		const recent = await loadRecentDays(db, fx.demo.projectId, '2026-12-19');
		expect(recent.map((r) => r.day)).toEqual(['2026-12-01', '2026-12-11']);
		expect(recent[1].state.stages[0].parts[0].done).toBe(4);
	});

	it('ignora filas con JSON ilegible sin fallar', async () => {
		const db = getDb(d1.db);
		const at = new Date('2026-12-19T18:00:00Z');
		await db.insert(projectDays).values([
			{ projectId: fx.demo.projectId, day: '2026-12-01', stagesJson: '{roto', recordedAt: at },
			{
				projectId: fx.demo.projectId,
				day: '2026-12-10',
				stagesJson: JSON.stringify(makeState(6)),
				recordedAt: at
			},
			{
				projectId: fx.demo.projectId,
				day: '2026-12-18',
				stagesJson: '{"stages":"no"}',
				recordedAt: at
			}
		]);

		const weeks = await loadWeekEnds(db, fx.demo.projectId);
		expect(weeks.map((w) => w.day)).toEqual(['2026-12-10']);

		const recent = await loadRecentDays(db, fx.demo.projectId, '2026-12-19');
		expect(recent.map((r) => r.day)).toEqual(['2026-12-10']);
	});

	it('otro proyecto nunca aparece en loadRecentDays ni en loadWeekEnds', async () => {
		const db = getDb(d1.db);
		const at = new Date('2026-12-19T18:00:00Z');
		await db.insert(projectDays).values([
			{
				projectId: fx.demo.projectId,
				day: '2026-12-10',
				stagesJson: JSON.stringify(makeState(2)),
				recordedAt: at
			},
			{
				projectId: fx.otro.projectId,
				day: '2026-12-10',
				stagesJson: JSON.stringify(makeState(9)),
				recordedAt: at
			},
			{
				projectId: fx.otro.projectId,
				day: '2026-12-18',
				stagesJson: JSON.stringify(makeState(10)),
				recordedAt: at
			}
		]);

		const demoWeeks = await loadWeekEnds(db, fx.demo.projectId);
		expect(demoWeeks.map((w) => w.day)).toEqual(['2026-12-10']);
		expect(demoWeeks[0].state.stages[0].parts[0].done).toBe(2);

		const demoRecent = await loadRecentDays(db, fx.demo.projectId, '2026-12-19');
		expect(demoRecent.map((r) => r.day)).toEqual(['2026-12-10']);
		expect(demoRecent[0].state.stages[0].parts[0].done).toBe(2);
	});
});
