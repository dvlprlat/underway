// Pruebas de integración de `listSpecStates` y `resetSpec` en `lib/server/admin/specs.ts`.
import { avancesConfigSchema, parseDayState } from '@avances/core';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '#lib/server/db/index.js';
import { projectDays, projects, specStates } from '#lib/server/db/schema.js';
import { setSpecState } from '#lib/server/project-view-fixtures.js';
import { insertClient, insertProject } from '#lib/server/testing/access-fixtures.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { AdminError } from './errors.js';
import { listSpecStates, resetSpec } from './specs.js';
import { resetAdminTables } from './test-fixtures.js';

describe('admin/specs.ts · listSpecStates', () => {
	let d1: TestD1;

	beforeAll(async () => {
		d1 = await createTestD1();
	});

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await resetAdminTables(d1.db);
	});

	it('devuelve los specs del proyecto pedido ordenados por specId', async () => {
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
		const p1 = await insertProject(d1.db, { clientId: client.id, slug: 'tienda', name: 'Tienda' });
		const p2 = await insertProject(d1.db, { clientId: client.id, slug: 'otro', name: 'Otro' });

		const updatedAt = new Date('2026-12-10T18:00:00Z');
		await setSpecState(d1.db, p1.id, {
			specId: '002-catalogo',
			status: 'in_progress',
			total: 10,
			done: 4,
			updatedAt
		});
		await setSpecState(d1.db, p1.id, {
			specId: '001-base',
			status: 'done',
			total: 5,
			done: 5,
			updatedAt
		});
		await setSpecState(d1.db, p2.id, {
			specId: '009-ajeno',
			status: 'planned',
			total: 3,
			done: 0,
			updatedAt
		});
		await d1.db
			.prepare('UPDATE spec_states SET branch = ? WHERE project_id = ? AND spec_id = ?')
			.bind('main', p1.id, '001-base')
			.run();

		const list = await listSpecStates({ db: getDb(d1.db) }, 'tienda');
		expect(list).toEqual([
			{
				specId: '001-base',
				status: 'done',
				tasksDone: 5,
				tasksTotal: 5,
				branch: 'main',
				updatedAt
			},
			{
				specId: '002-catalogo',
				status: 'in_progress',
				tasksDone: 4,
				tasksTotal: 10,
				branch: null,
				updatedAt
			}
		]);
	});

	it('lanza AdminError(project_not_found) para proyecto inexistente o slug inválido', async () => {
		for (const slug of ['no-existe', 'SLUG_MALO']) {
			await expect(listSpecStates({ db: getDb(d1.db) }, slug)).rejects.toMatchObject({
				code: 'project_not_found'
			} satisfies Partial<AdminError>);
		}
	});

	it('resetSpec registra el día con la parte por empezar (not_started, 0/0)', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});
		const config = avancesConfigSchema.parse({
			proyecto: 'tienda',
			etapas: [
				{
					nombre: 'Base',
					specs: [
						{ id: '001-base', titulo: 'Base' },
						{ id: '002-catalogo', titulo: 'Catálogo' }
					]
				}
			]
		});
		const at = new Date('2026-12-15T18:00:00Z');
		await db
			.update(projects)
			.set({ configJson: JSON.stringify(config), configReceivedAt: at })
			.where(eq(projects.id, project.id));

		await setSpecState(d1.db, project.id, {
			specId: '001-base',
			status: 'done',
			total: 5,
			done: 5,
			updatedAt: at
		});
		await setSpecState(d1.db, project.id, {
			specId: '002-catalogo',
			status: 'in_progress',
			total: 10,
			done: 4,
			updatedAt: at
		});

		await resetSpec({ db, now: () => at }, 'tienda', '002-catalogo');

		const rows = await db.select().from(projectDays).where(eq(projectDays.projectId, project.id));
		expect(rows).toHaveLength(1);
		expect(rows[0].day).toBe('2026-12-15');
		expect(parseDayState(rows[0].stagesJson)?.stages[0].parts).toEqual([
			{ id: '001-base', title: 'Base', status: 'done', total: 5, done: 5 },
			{ id: '002-catalogo', title: 'Catálogo', status: 'not_started', total: 0, done: 0 }
		]);
	});

	it('una falla en recordProjectDay no impide el reinicio del spec', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});
		const at = new Date('2026-12-15T18:00:00Z');
		await setSpecState(d1.db, project.id, {
			specId: '001-base',
			status: 'in_progress',
			total: 5,
			done: 2,
			updatedAt: at
		});

		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			await expect(
				resetSpec(
					{
						db,
						now: () => at,
						recordDay: () => Promise.reject(new Error('fallo simulado'))
					},
					'tienda',
					'001-base'
				)
			).resolves.toBeUndefined();

			const remaining = await db
				.select()
				.from(specStates)
				.where(eq(specStates.projectId, project.id));
			expect(remaining).toHaveLength(0);
			expect(errorSpy).toHaveBeenCalledTimes(1);
		} finally {
			errorSpy.mockRestore();
		}
	});
});
