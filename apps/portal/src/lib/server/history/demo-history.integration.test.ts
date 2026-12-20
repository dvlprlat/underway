import { buildWeeks, dropCauses, recentChanges, stateProgress } from '@avances/core';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '#lib/server/db/index.js';
import { projectDays, projectMembers, projects, specStates, user } from '#lib/server/db/schema.js';
import { loadRecentDays, loadWeekEnds } from '#lib/server/history/load.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { buildSeedSql, createIngestToken } from '../../../../scripts/seed-local.js';
import {
	buildDemoHistorySql,
	buildDemoLargoHistory,
	buildDemoPastDays,
	DEMO_LARGO_CONFIG
} from '../../../../e2e/history-data.js';

describe('e2e/history-data.ts (T017)', () => {
	let d1: TestD1;

	beforeAll(async () => {
		d1 = await createTestD1();
	}, 30_000);

	afterAll(() => d1.dispose());

	it('genera 13 semanas con 84% (226 de 267), 9 etapas, 33 partes y bajadas con causas reales', () => {
		const now = new Date('2026-12-19T18:00:00Z');
		expect(DEMO_LARGO_CONFIG.etapas).toHaveLength(9);
		const allParts = DEMO_LARGO_CONFIG.etapas.flatMap((e) => e.specs);
		expect(allParts).toHaveLength(33);

		const history = buildDemoLargoHistory(now);
		expect(history).toHaveLength(13);

		const last = history[history.length - 1];
		expect(stateProgress(last.state)).toEqual({
			total: 267,
			done: 226,
			percent: 84,
			pendingSpecs: 11
		});

		const weeks = buildWeeks({ days: history, current: last, endDay: last.day });
		expect(weeks).toHaveLength(13);
		expect(weeks.map((w) => w.progress.percent)).toEqual([
			96, 100, 71, 74, 77, 80, 83, 86, 78, 82, 84, 86, 84
		]);

		const dropped = weeks.filter((w) => w.dropped);
		expect(dropped.length).toBeGreaterThanOrEqual(2);
		expect(dropCauses(dropped[0])).toEqual({
			more: { kind: 'stage_started', stageName: 'Expediente clínico', tasks: 66 },
			unfinished: 0
		});
		expect(dropCauses(dropped[1])).toEqual({
			more: { kind: 'stage_started', stageName: 'Cobros y facturas', tasks: 23 },
			unfinished: 0
		});
		expect(dropCauses(dropped[2])).toEqual({
			more: { kind: 'stage_more', stageName: 'Cobros y facturas', tasks: 17 },
			unfinished: 0
		});
	});

	it('genera 4 semanas pasadas de demo que cuadran con 16 de 29 (55%) y 6 terminadas en 7 días', () => {
		const now = new Date('2026-12-19T18:00:00Z');
		const past = buildDemoPastDays(now);
		expect(past).toHaveLength(4);
		expect(past.map((d) => stateProgress(d.state).percent)).toEqual([0, 14, 25, 37]);

		const currentDemo = {
			day: '2026-12-19',
			state: {
				stages: [
					{
						name: 'Base del sitio',
						date: '2026-12-20',
						parts: [
							{
								id: '001-base',
								title: 'Preparar el servidor y la base de datos',
								status: 'in_progress' as const,
								total: 4,
								done: 3
							},
							{
								id: '002-catalogo',
								title: 'Catálogo de productos',
								status: 'done' as const,
								total: 5,
								done: 5
							}
						]
					},
					{
						name: 'Venta en línea',
						date: null,
						parts: [
							{
								id: '003-carrito',
								title: 'Carrito de compras',
								status: 'in_progress' as const,
								total: 10,
								done: 5
							},
							{
								id: '004-pagos',
								title: 'Pagos con tarjeta',
								status: 'in_progress' as const,
								total: 10,
								done: 3
							},
							{
								id: '005-envios',
								title: 'Envíos a domicilio',
								status: 'defining' as const,
								total: 0,
								done: 0
							}
						]
					},
					{
						name: 'Después del lanzamiento',
						date: '2027-02-15',
						parts: [
							{
								id: '006-reportes',
								title: 'Reportes de ventas',
								status: 'planned' as const,
								total: 0,
								done: 0
							},
							{
								id: '007-app',
								title: 'Aplicación para el teléfono',
								status: 'not_started' as const,
								total: 0,
								done: 0
							}
						]
					}
				]
			}
		};
		expect(stateProgress(currentDemo.state)).toEqual({
			total: 29,
			done: 16,
			percent: 55,
			pendingSpecs: 3
		});

		const recent = recentChanges({ days: past, current: currentDemo });
		expect(recent?.partial).toBe(false);
		expect(recent?.changes.finished).toBe(6);
		expect(recent?.changes.tasksMore).toBe(4);
		expect(recent?.changes.tasksFewer).toBe(2);
	});

	it('el SQL se aplica dos veces seguidas en D1 local y deja membresías e historial correctos', async () => {
		const now = new Date('2026-12-19T18:00:00Z');
		const token = await createIngestToken();
		const seedStatements = buildSeedSql(token, 'tok-1', now.getTime())
			.split(';\n')
			.map((s) => s.trim())
			.filter(Boolean);
		await d1.db.batch(seedStatements.map((s) => d1.db.prepare(s)));

		const sqlStatements = buildDemoHistorySql(now)
			.split('\n')
			.map((s) => s.trim())
			.filter(Boolean);
		// Se aplica dos veces para comprobar que es repetible.
		await d1.db.batch(sqlStatements.map((s) => d1.db.prepare(s)));
		await d1.db.batch(sqlStatements.map((s) => d1.db.prepare(s)));

		const db = getDb(d1.db);
		const [largo] = await db.select().from(projects).where(eq(projects.slug, 'demo-largo'));
		expect(largo).toBeDefined();

		// cliente@example.com sigue solo en demo; varios@example.com tiene ambos
		const membershipsFor = async (email: string) => {
			const rows = await db
				.select({ slug: projects.slug })
				.from(projectMembers)
				.innerJoin(user, eq(user.id, projectMembers.userId))
				.innerJoin(projects, eq(projects.id, projectMembers.projectId))
				.where(eq(user.email, email));
			return rows.map((r) => r.slug).sort();
		};
		expect(await membershipsFor('cliente@example.com')).toEqual(['demo']);
		expect(await membershipsFor('varios@example.com')).toEqual(['demo', 'demo-largo']);

		// Los specs técnicos de demo-largo nunca tienen items_json; project_days nunca tiene texto de tareas
		const techRows = await db
			.select({ specId: specStates.specId, itemsJson: specStates.itemsJson })
			.from(specStates)
			.where(eq(specStates.projectId, largo.id));
		expect(techRows.find((r) => r.specId === '001-servidor')?.itemsJson).toBeNull();
		expect(techRows.find((r) => r.specId === '013-importar')?.itemsJson).toBeNull();

		const dayRows = await db.select().from(projectDays).where(eq(projectDays.projectId, largo.id));
		expect(dayRows).toHaveLength(13);
		for (const row of dayRows) {
			expect(row.stagesJson).not.toContain('Paso 1 de');
		}

		expect(await loadWeekEnds(db, largo.id)).toHaveLength(13);
		expect(await loadRecentDays(db, largo.id, '2026-12-19')).toHaveLength(2);
	});
});
