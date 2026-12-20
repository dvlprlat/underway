import { avancesConfigSchema, newId, parseDayState } from '@avances/core';
import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '#lib/server/db/index.js';
import { projectDays, projects, snapshots, specStates } from '#lib/server/db/schema.js';
import {
	resetIngestTables,
	seedIngestFixtures,
	type IngestFixtures
} from '#lib/server/ingest/test-fixtures.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { BACKFILL_PAGE_SIZE, ensureHistory } from './backfill.js';

const BASE_CONFIG = avancesConfigSchema.parse({
	proyecto: 'demo',
	etapas: [
		{
			nombre: 'Base',
			fecha_estimada: '2026-12-05',
			specs: [
				{ id: '001-a', titulo: 'Parte A' },
				{ id: '002-b', titulo: 'Parte B', tecnico: true }
			]
		}
	]
});

const UPDATED_CONFIG = avancesConfigSchema.parse({
	proyecto: 'demo',
	etapas: [
		{
			nombre: 'Base',
			fecha_estimada: '2026-12-20',
			specs: [
				{ id: '001-a', titulo: 'Parte A' },
				{ id: '002-b', titulo: 'Parte B', tecnico: true },
				{ id: '003-c', titulo: 'Parte C' }
			]
		}
	]
});

function makePayload(options: {
	branch: string;
	config?: unknown;
	specs: {
		id: string;
		files: { spec: boolean; plan: boolean; tasks: boolean };
		tasks: { total: number; done: number };
		items?: { text: string; done: boolean; phase: string | null }[];
	}[];
}): string {
	return JSON.stringify({
		schemaVersion: 1,
		project: 'demo',
		branch: options.branch,
		commit: 'abc1234',
		baseCommit: null,
		sentAt: '2026-12-01T18:00:00Z',
		full: Boolean(options.config),
		...(options.config ? { config: options.config } : {}),
		specs: options.specs
	});
}

describe('ensureHistory (integración con D1, T015)', () => {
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

	it('reconstruye varias ramas y cambios de config, y nunca saca texto de tareas de la base', async () => {
		const db = getDb(d1.db);
		const secretText = 'SECRETO-TAREA-NO-DEBE-SALIR-DE-D1';

		await db
			.update(projects)
			.set({
				configJson: JSON.stringify(UPDATED_CONFIG),
				configReceivedAt: new Date('2026-12-08T18:00:00Z')
			})
			.where(eq(projects.id, fx.demo.projectId));

		await db.insert(snapshots).values([
			{
				id: newId(),
				projectId: fx.demo.projectId,
				branch: '001-a',
				commit: 'c1',
				baseCommit: null,
				receivedAt: new Date('2026-12-01T18:00:00Z'),
				payloadJson: makePayload({
					branch: '001-a',
					config: BASE_CONFIG,
					specs: [
						{
							id: '001-a',
							files: { spec: true, plan: true, tasks: true },
							tasks: { total: 4, done: 1 },
							items: [{ text: secretText, done: true, phase: null }]
						}
					]
				})
			},
			{
				id: newId(),
				projectId: fx.demo.projectId,
				branch: '002-b',
				commit: 'c2',
				baseCommit: 'c1',
				receivedAt: new Date('2026-12-02T18:00:00Z'),
				payloadJson: makePayload({
					branch: '002-b',
					specs: [
						{
							id: '002-b',
							files: { spec: true, plan: true, tasks: true },
							tasks: { total: 5, done: 5 }
						}
					]
				})
			},
			{
				id: newId(),
				projectId: fx.demo.projectId,
				branch: 'main',
				commit: 'c3',
				baseCommit: 'c2',
				receivedAt: new Date('2026-12-08T18:00:00Z'),
				payloadJson: makePayload({
					branch: 'main',
					config: UPDATED_CONFIG,
					specs: [
						{
							id: '001-a',
							files: { spec: true, plan: true, tasks: true },
							tasks: { total: 4, done: 4 },
							items: [{ text: secretText, done: true, phase: null }]
						}
					]
				})
			}
		]);

		// Estado vivo igual al último snapshot
		await db.insert(specStates).values([
			{
				projectId: fx.demo.projectId,
				specId: '001-a',
				status: 'done',
				tasksTotal: 4,
				tasksDone: 4,
				itemsJson: JSON.stringify([{ text: secretText, done: true, phase: null }]),
				hasSpec: true,
				hasPlan: true,
				hasTasks: true,
				updatedAt: new Date('2026-12-08T18:00:00Z')
			},
			{
				projectId: fx.demo.projectId,
				specId: '002-b',
				status: 'done',
				tasksTotal: 5,
				tasksDone: 5,
				itemsJson: null,
				hasSpec: true,
				hasPlan: true,
				hasTasks: true,
				updatedAt: new Date('2026-12-02T18:00:00Z')
			}
		]);

		// Verifica que ninguna consulta ni su resultado saquen `items_json` ni el texto de tareas.
		const leaked: string[] = [];
		const queries: string[] = [];
		const originalPrepare = d1.db.prepare.bind(d1.db);
		const wrapStatement = (stmt: D1PreparedStatement, query: string): D1PreparedStatement =>
			new Proxy(stmt, {
				get(sTarget, sProp, sReceiver) {
					const val = Reflect.get(sTarget, sProp, sReceiver) as unknown;
					if (sProp === 'all' || sProp === 'raw' || sProp === 'first') {
						return async (...args: unknown[]) => {
							const res = await (val as (...a: unknown[]) => Promise<unknown>).apply(sTarget, args);
							if (JSON.stringify(res).includes(secretText)) leaked.push(query);
							return res;
						};
					}
					if (sProp === 'bind') {
						return (...args: unknown[]) =>
							wrapStatement(
								(val as (...a: unknown[]) => D1PreparedStatement).apply(sTarget, args),
								query
							);
					}
					if (typeof val === 'function') {
						return (...args: unknown[]): unknown =>
							(val as (...a: unknown[]) => unknown).apply(sTarget, args);
					}
					return val;
				}
			});
		const trackedD1 = new Proxy(d1.db, {
			get(target, prop, receiver) {
				if (prop === 'prepare') {
					return (query: string) => {
						queries.push(query);
						return wrapStatement(originalPrepare(query), query);
					};
				}
				return Reflect.get(target, prop, receiver) as unknown;
			}
		});

		const now = new Date('2026-12-10T18:00:00Z');
		const ok = await ensureHistory(getDb(trackedD1), fx.demo.projectId, now);
		expect(ok).toBe(true);
		expect(leaked).toEqual([]);
		for (const q of queries) {
			expect(q.toLowerCase()).not.toContain('items_json');
		}

		const rows = await db
			.select()
			.from(projectDays)
			.where(eq(projectDays.projectId, fx.demo.projectId))
			.orderBy(asc(projectDays.day));

		expect(rows.map((r) => r.day)).toEqual(['2026-12-01', '2026-12-02', '2026-12-08']);
		for (const row of rows) {
			expect(row.stagesJson).not.toContain(secretText);
		}
		expect(parseDayState(rows[0].stagesJson)?.stages[0]).toEqual({
			name: 'Base',
			date: '2026-12-05',
			parts: [
				{ id: '001-a', title: 'Parte A', status: 'in_progress', total: 4, done: 1 },
				{ id: '002-b', title: 'Parte B', status: 'not_started', total: 0, done: 0 }
			]
		});
		expect(parseDayState(rows[1].stagesJson)?.stages[0].parts).toEqual([
			{ id: '001-a', title: 'Parte A', status: 'in_progress', total: 4, done: 1 },
			{ id: '002-b', title: 'Parte B', status: 'done', total: 5, done: 5 }
		]);
		expect(parseDayState(rows[2].stagesJson)?.stages[0]).toEqual({
			name: 'Base',
			date: '2026-12-20',
			parts: [
				{ id: '001-a', title: 'Parte A', status: 'done', total: 4, done: 4 },
				{ id: '002-b', title: 'Parte B', status: 'done', total: 5, done: 5 },
				{ id: '003-c', title: 'Parte C', status: 'not_started', total: 0, done: 0 }
			]
		});

		const [proj] = await db
			.select({ historyBackfilledAt: projects.historyBackfilledAt })
			.from(projects)
			.where(eq(projects.id, fx.demo.projectId));
		expect(proj.historyBackfilledAt).toEqual(now);
	});

	it('pagina en bloques de 200 snapshots y trocea los inserts de project_days (T130)', async () => {
		const db = getDb(d1.db);
		const totalSnapshots = BACKFILL_PAGE_SIZE + 5; // 205 snapshots -> 2 páginas
		const baseMs = Date.parse('2026-10-01T18:00:00Z');
		const rowsToSeed = Array.from({ length: totalSnapshots }, (_, i) => {
			// 35 días distintos (> DAYS_PER_INSERT = 24) para probar también el troceo de inserts
			const dayOffset = Math.floor(i / 6);
			const receivedAt = new Date(baseMs + dayOffset * 86_400_000 + (i % 6) * 60_000);
			return {
				id: `snap-${String(i).padStart(4, '0')}`,
				projectId: fx.demo.projectId,
				branch: 'main',
				commit: `c${i}`,
				baseCommit: null,
				receivedAt,
				payloadJson: makePayload({
					branch: 'main',
					config: i === 0 ? BASE_CONFIG : undefined,
					specs: [
						{
							id: '001-a',
							files: { spec: true, plan: true, tasks: true },
							tasks: { total: totalSnapshots, done: i + 1 }
						}
					]
				})
			};
		});

		// Inserta los 205 snapshots en trozos pequeños (8 columnas × 10 = 80 parámetros ≤ 100)
		for (let i = 0; i < rowsToSeed.length; i += 10) {
			await db.insert(snapshots).values(rowsToSeed.slice(i, i + 10));
		}

		const ok = await ensureHistory(db, fx.demo.projectId, new Date('2026-12-19T18:00:00Z'));
		expect(ok).toBe(true);

		const saved = await db
			.select()
			.from(projectDays)
			.where(eq(projectDays.projectId, fx.demo.projectId))
			.orderBy(asc(projectDays.day));

		// 205 snapshots repartidos de 6 en 6 → 35 días distintos
		expect(saved).toHaveLength(35);
		const lastDay = parseDayState(saved[saved.length - 1].stagesJson);
		expect(lastDay?.stages[0].parts[0].done).toBe(totalSnapshots);
	});

	it('dos corridas (en paralelo o seguidas) producen el mismo resultado y no pisan días ya guardados', async () => {
		const db = getDb(d1.db);
		const existingDay = {
			stages: [
				{
					name: 'Base',
					date: '2026-12-05',
					parts: [
						{ id: '001-a', title: 'Parte A', status: 'done' as const, total: 9, done: 9 },
						{ id: '002-b', title: 'Parte B', status: 'not_started' as const, total: 0, done: 0 }
					]
				}
			]
		};
		await db.insert(projectDays).values({
			projectId: fx.demo.projectId,
			day: '2026-12-01',
			stagesJson: JSON.stringify(existingDay),
			recordedAt: new Date('2026-12-01T20:00:00Z')
		});

		await db.insert(snapshots).values([
			{
				id: newId(),
				projectId: fx.demo.projectId,
				branch: 'main',
				commit: 'c1',
				baseCommit: null,
				receivedAt: new Date('2026-12-01T18:00:00Z'),
				payloadJson: makePayload({
					branch: 'main',
					config: BASE_CONFIG,
					specs: [
						{
							id: '001-a',
							files: { spec: true, plan: true, tasks: true },
							tasks: { total: 4, done: 1 }
						}
					]
				})
			},
			{
				id: newId(),
				projectId: fx.demo.projectId,
				branch: 'main',
				commit: 'c2',
				baseCommit: 'c1',
				receivedAt: new Date('2026-12-02T18:00:00Z'),
				payloadJson: makePayload({
					branch: 'main',
					specs: [
						{
							id: '001-a',
							files: { spec: true, plan: true, tasks: true },
							tasks: { total: 4, done: 2 }
						}
					]
				})
			}
		]);

		const now = new Date('2026-12-10T18:00:00Z');
		const [r1, r2] = await Promise.all([
			ensureHistory(db, fx.demo.projectId, now),
			ensureHistory(db, fx.demo.projectId, now)
		]);
		expect(r1).toBe(true);
		expect(r2).toBe(true);

		// Segunda corrida después de marcado tampoco cambia nada
		expect(await ensureHistory(db, fx.demo.projectId, new Date('2026-12-11T18:00:00Z'))).toBe(true);

		const rows = await db
			.select()
			.from(projectDays)
			.where(eq(projectDays.projectId, fx.demo.projectId))
			.orderBy(asc(projectDays.day));
		expect(rows.map((r) => r.day)).toEqual(['2026-12-01', '2026-12-02']);
		// El día que ya existía se conserva intacto (ON CONFLICT DO NOTHING)
		expect(parseDayState(rows[0].stagesJson)).toEqual(existingDay);
		expect(parseDayState(rows[1].stagesJson)?.stages[0].parts[0].done).toBe(2);
	});

	it('si el estado vivo difiere del repetido (reinicio anterior a 011), guarda el vivo hoy', async () => {
		const db = getDb(d1.db);
		await db
			.update(projects)
			.set({
				configJson: JSON.stringify(BASE_CONFIG),
				configReceivedAt: new Date('2026-12-01T18:00:00Z')
			})
			.where(eq(projects.id, fx.demo.projectId));

		await db.insert(snapshots).values({
			id: newId(),
			projectId: fx.demo.projectId,
			branch: 'main',
			commit: 'c1',
			baseCommit: null,
			receivedAt: new Date('2026-12-01T18:00:00Z'),
			payloadJson: makePayload({
				branch: 'main',
				config: BASE_CONFIG,
				specs: [
					{
						id: '001-a',
						files: { spec: true, plan: true, tasks: true },
						tasks: { total: 4, done: 2 }
					}
				]
			})
		});
		// spec_states está vacío (se reinició 001-a antes de 011)

		const ok = await ensureHistory(db, fx.demo.projectId, new Date('2026-12-15T18:00:00Z'));
		expect(ok).toBe(true);

		const rows = await db
			.select()
			.from(projectDays)
			.where(eq(projectDays.projectId, fx.demo.projectId))
			.orderBy(asc(projectDays.day));
		expect(rows.map((r) => r.day)).toEqual(['2026-12-01', '2026-12-15']);
		expect(parseDayState(rows[0].stagesJson)?.stages[0].parts[0].status).toBe('in_progress');
		expect(parseDayState(rows[1].stagesJson)?.stages[0].parts[0].status).toBe('not_started');
	});

	it('si la base falla, devuelve false y deja history_backfilled_at en NULL para reintentar', async () => {
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			const brokenD1 = {
				prepare: () => {
					throw new Error('D1 no disponible');
				}
			} as unknown as D1Database;

			const ok = await ensureHistory(
				getDb(brokenD1),
				fx.demo.projectId,
				new Date('2026-12-15T18:00:00Z')
			);
			expect(ok).toBe(false);
			expect(errorSpy).toHaveBeenCalledTimes(1);

			const [proj] = await getDb(d1.db)
				.select({ historyBackfilledAt: projects.historyBackfilledAt })
				.from(projects)
				.where(eq(projects.id, fx.demo.projectId));
			expect(proj.historyBackfilledAt).toBeNull();
		} finally {
			errorSpy.mockRestore();
		}
	});
});
