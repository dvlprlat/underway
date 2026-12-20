import { avancesConfigSchema, parseDayState } from '@avances/core';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '#lib/server/db/index.js';
import { projectDays, projects, specStates } from '#lib/server/db/schema.js';
import {
	resetIngestTables,
	seedIngestFixtures,
	type IngestFixtures
} from '#lib/server/ingest/test-fixtures.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { recordProjectDay } from './record.js';

const CONFIG = avancesConfigSchema.parse({
	proyecto: 'demo',
	etapas: [
		{
			nombre: 'Base',
			fecha_estimada: '2026-12-20',
			specs: [
				{ id: '001-setup', titulo: 'Servidor', tecnico: true },
				{ id: '002-catalogo', titulo: 'Catálogo' }
			]
		}
	]
});

describe('recordProjectDay (integración con D1)', () => {
	let d1: TestD1;
	let fx: IngestFixtures;

	beforeAll(async () => {
		d1 = await createTestD1();
		fx = await seedIngestFixtures(d1.db);
	});

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await resetIngestTables(d1.db);
	});

	it('guarda y actualiza el día con upsert en hora de México y nunca guarda texto de tareas', async () => {
		const db = getDb(d1.db);
		const secretTask = 'Texto privado de tarea que nunca debe entrar a project_days';

		await db
			.update(projects)
			.set({
				configJson: JSON.stringify(CONFIG),
				configReceivedAt: new Date('2026-12-10T02:00:00Z')
			})
			.where(eq(projects.id, fx.demo.projectId));

		await db.insert(specStates).values({
			projectId: fx.demo.projectId,
			specId: '002-catalogo',
			status: 'in_progress',
			tasksTotal: 5,
			tasksDone: 2,
			itemsJson: JSON.stringify([{ text: secretTask, done: false, phase: null }]),
			hasSpec: true,
			hasPlan: true,
			hasTasks: true,
			updatedAt: new Date('2026-12-10T02:00:00Z')
		});

		// 02:00 UTC del 10 dic = 20:00 del 9 dic en México
		const t1 = new Date('2026-12-10T02:00:00Z');
		await recordProjectDay(db, fx.demo.projectId, t1, () => t1);

		let rows = await db
			.select()
			.from(projectDays)
			.where(eq(projectDays.projectId, fx.demo.projectId));
		expect(rows).toHaveLength(1);
		expect(rows[0].day).toBe('2026-12-09');
		expect(rows[0].stagesJson).not.toContain(secretTask);
		expect(rows[0].stagesJson).not.toContain('items');
		expect(parseDayState(rows[0].stagesJson)).toEqual({
			stages: [
				{
					name: 'Base',
					date: '2026-12-20',
					parts: [
						{ id: '001-setup', title: 'Servidor', status: 'not_started', total: 0, done: 0 },
						{ id: '002-catalogo', title: 'Catálogo', status: 'in_progress', total: 5, done: 2 }
					]
				}
			]
		});

		// Más tarde ese mismo día en México (04:00 UTC del 10 dic = 22:00 del 9 dic) actualiza la fila
		await db
			.update(specStates)
			.set({ tasksDone: 4 })
			.where(eq(specStates.projectId, fx.demo.projectId));

		const t2 = new Date('2026-12-10T04:00:00Z');
		await recordProjectDay(db, fx.demo.projectId, t2, () => t2);

		rows = await db.select().from(projectDays).where(eq(projectDays.projectId, fx.demo.projectId));
		expect(rows).toHaveLength(1);
		expect(rows[0].recordedAt).toEqual(t2);
		expect(parseDayState(rows[0].stagesJson)?.stages[0].parts[1].done).toBe(4);
	});

	it('un recorded_at menor nunca pisa una fila más reciente del mismo día', async () => {
		const db = getDb(d1.db);
		const t18 = new Date('2026-12-10T18:00:00Z');
		const t17 = new Date('2026-12-10T17:00:00Z');
		await db
			.update(projects)
			.set({
				configJson: JSON.stringify(CONFIG),
				configReceivedAt: t18
			})
			.where(eq(projects.id, fx.demo.projectId));

		await db.insert(specStates).values({
			projectId: fx.demo.projectId,
			specId: '002-catalogo',
			status: 'done',
			tasksTotal: 5,
			tasksDone: 5,
			itemsJson: null,
			hasSpec: true,
			hasPlan: true,
			hasTasks: true,
			updatedAt: t18
		});

		await recordProjectDay(db, fx.demo.projectId, t18, () => t18);

		// Cambia el estado en la tabla, pero se intenta registrar con una lectura anterior (17:00)
		await db
			.update(specStates)
			.set({ status: 'in_progress', tasksDone: 1 })
			.where(eq(specStates.projectId, fx.demo.projectId));

		await recordProjectDay(db, fx.demo.projectId, t18, () => t17);

		const [row] = await db
			.select()
			.from(projectDays)
			.where(eq(projectDays.projectId, fx.demo.projectId));
		expect(row.recordedAt).toEqual(t18);
		expect(parseDayState(row.stagesJson)?.stages[0].parts[1]).toMatchObject({
			status: 'done',
			done: 5
		});
	});

	it('orden intercalado: A recibido en t=1 y B en t=2; B guarda primero, luego A guarda y registra con t=4 > t=3 sin perder A', async () => {
		const db = getDb(d1.db);
		const t1 = new Date('2026-12-10T18:00:01Z');
		const t2 = new Date('2026-12-10T18:00:02Z');
		const t3 = new Date('2026-12-10T18:00:03Z');
		const t4 = new Date('2026-12-10T18:00:04Z');

		await db
			.update(projects)
			.set({ configJson: JSON.stringify(CONFIG), configReceivedAt: t1 })
			.where(eq(projects.id, fx.demo.projectId));

		// B termina primero (solo 002-catalogo existe) y registra con reloj en t=3.
		await db.insert(specStates).values({
			projectId: fx.demo.projectId,
			specId: '002-catalogo',
			status: 'in_progress',
			tasksTotal: 5,
			tasksDone: 3,
			itemsJson: null,
			hasSpec: true,
			hasPlan: true,
			hasTasks: true,
			updatedAt: t2
		});
		await recordProjectDay(db, fx.demo.projectId, t2, () => t3);

		// A (recibido en t=1 < t=2) termina después, lee ambos y registra con reloj en t=4 > t=3.
		await db.insert(specStates).values({
			projectId: fx.demo.projectId,
			specId: '001-setup',
			status: 'done',
			tasksTotal: 4,
			tasksDone: 4,
			itemsJson: null,
			hasSpec: true,
			hasPlan: true,
			hasTasks: true,
			updatedAt: t1
		});
		await recordProjectDay(db, fx.demo.projectId, t1, () => t4);

		const [row] = await db
			.select()
			.from(projectDays)
			.where(eq(projectDays.projectId, fx.demo.projectId));
		expect(row.day).toBe('2026-12-10');
		expect(row.recordedAt).toEqual(t4);
		expect(parseDayState(row.stagesJson)?.stages[0].parts).toEqual([
			{ id: '001-setup', title: 'Servidor', status: 'done', total: 4, done: 4 },
			{ id: '002-catalogo', title: 'Catálogo', status: 'in_progress', total: 5, done: 3 }
		]);
	});

	it('no hace nada si el proyecto aún no tiene config_json válida', async () => {
		const db = getDb(d1.db);
		await recordProjectDay(db, fx.demo.projectId, new Date('2026-12-10T18:00:00Z'));
		const rows = await db
			.select()
			.from(projectDays)
			.where(eq(projectDays.projectId, fx.demo.projectId));
		expect(rows).toHaveLength(0);
	});

	it('no selecciona la columna items_json al leer spec_states', async () => {
		const db = getDb(d1.db);
		await db
			.update(projects)
			.set({
				configJson: JSON.stringify(CONFIG),
				configReceivedAt: new Date('2026-12-10T18:00:00Z')
			})
			.where(eq(projects.id, fx.demo.projectId));

		const queries: string[] = [];
		const originalPrepare = d1.db.prepare.bind(d1.db);
		const trackedD1 = new Proxy(d1.db, {
			get(target, prop, receiver) {
				if (prop === 'prepare') {
					return (query: string) => {
						queries.push(query);
						return originalPrepare(query);
					};
				}
				return Reflect.get(target, prop, receiver) as unknown;
			}
		});

		await recordProjectDay(getDb(trackedD1), fx.demo.projectId, new Date('2026-12-10T18:00:00Z'));
		expect(queries.length).toBeGreaterThan(0);
		for (const q of queries) {
			expect(q.toLowerCase()).not.toContain('items_json');
		}
	});
});
