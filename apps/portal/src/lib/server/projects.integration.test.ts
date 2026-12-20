// listProjectsForUser: los proyectos de cada persona; un admin ve todos (T049, decisión T32).
import { avancesConfigSchema } from '@avances/core';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { getDb, type Db } from './db/index.js';
import { projects as projectsTable, specStates } from './db/schema.js';
import { createTestD1, type TestD1 } from './testing/d1.js';
import {
	addMember,
	insertClient,
	insertProject,
	insertUser,
	type UserFixture
} from './testing/access-fixtures.js';
import { findProjectAccess, listProjectsForUser } from './projects.js';
import { loadReportHeader } from './report.js';
import type { AuthUser } from './auth/types.js';

const asUser = (u: UserFixture): AuthUser => ({ id: u.id, email: u.email, isAdmin: u.isAdmin });

describe('listProjectsForUser', () => {
	let d1: TestD1;
	let db: Db;
	let member: UserFixture;
	let stranger: UserFixture;
	let admin: UserFixture;

	beforeAll(async () => {
		d1 = await createTestD1();
		db = getDb(d1.db);
		const zeta = await insertClient(d1.db, { slug: 'zeta', name: 'Zeta Corp' });
		const acme = await insertClient(d1.db, { slug: 'acme', name: 'Acme' });
		const tienda = await insertProject(d1.db, {
			clientId: zeta.id,
			slug: 'tienda',
			name: 'Tienda'
		});
		const app = await insertProject(d1.db, { clientId: acme.id, slug: 'app', name: 'app móvil' });
		await insertProject(d1.db, { clientId: acme.id, slug: 'web', name: 'Web' });
		await insertProject(d1.db, {
			clientId: zeta.id,
			slug: 'archivo',
			name: 'Archivo',
			status: 'finished'
		});
		member = await insertUser(d1.db, { email: 'miembro@example.com' });
		stranger = await insertUser(d1.db, { email: 'ajeno@example.com' });
		admin = await insertUser(d1.db, { email: 'admin@example.com', isAdmin: true });
		await addMember(d1.db, tienda.id, member.id);
		await addMember(d1.db, app.id, member.id);
	});
	afterAll(() => d1.dispose());

	it('un miembro ve solo sus proyectos, ordenados por nombre sin distinguir mayúsculas', async () => {
		const projects = await listProjectsForUser(db, asUser(member));
		expect(projects.map((p) => [p.slug, p.clientName])).toEqual([
			['app', 'Acme'],
			['tienda', 'Zeta Corp']
		]);
		expect(projects[0]).toMatchObject({ name: 'app móvil', status: 'active', closedAt: null });
	});

	it('quien no es miembro de nada recibe una lista vacía', async () => {
		expect(await listProjectsForUser(db, asUser(stranger))).toEqual([]);
	});

	it('un admin ve todos los proyectos, terminados incluidos, ordenados por cliente y nombre', async () => {
		const projects = await listProjectsForUser(db, asUser(admin));
		expect(projects.map((p) => `${p.clientName}/${p.name}`)).toEqual([
			'Acme/app móvil',
			'Acme/Web',
			'Zeta Corp/Archivo',
			'Zeta Corp/Tienda'
		]);
	});

	it('el avance coincide con el reporte, respeta aislamiento, nunca lee items_json y trocea >99 proyectos (T039, T130)', async () => {
		const now = new Date('2026-12-19T18:00:00Z');
		const client = await insertClient(d1.db, { slug: 'av-cli', name: 'Avance Cli' });
		const viewerA = await insertUser(d1.db, { email: 'viewera@example.com' });
		const viewerB = await insertUser(d1.db, { email: 'viewerb@example.com' });

		const projA = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'proj-a',
			name: 'Proyecto A'
		});
		const projB = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'proj-b',
			name: 'Proyecto B'
		});
		await addMember(d1.db, projA.id, viewerA.id);
		await addMember(d1.db, projB.id, viewerB.id);

		const cfgA = avancesConfigSchema.parse({
			proyecto: 'proj-a',
			etapas: [
				{
					nombre: 'E1',
					specs: [
						{ id: '001-a', titulo: 'A1' },
						{ id: '002-a', titulo: 'A2' },
						{ id: '003-a', titulo: 'A3' }
					]
				}
			]
		});
		const cfgB = avancesConfigSchema.parse({
			proyecto: 'proj-b',
			etapas: [{ nombre: 'E1', specs: [{ id: '001-b', titulo: 'B1' }] }]
		});
		await db
			.update(projectsTable)
			.set({ configJson: JSON.stringify(cfgA), configReceivedAt: now })
			.where(eq(projectsTable.id, projA.id));
		await db
			.update(projectsTable)
			.set({ configJson: JSON.stringify(cfgB), configReceivedAt: now })
			.where(eq(projectsTable.id, projB.id));

		await db.insert(specStates).values([
			{
				projectId: projA.id,
				specId: '001-a',
				status: 'done',
				tasksTotal: 5,
				tasksDone: 5,
				itemsJson: JSON.stringify([{ text: 'Secreto A', done: true, phase: null }]),
				hasSpec: true,
				hasPlan: true,
				hasTasks: true,
				updatedAt: now
			},
			{
				projectId: projA.id,
				specId: '002-a',
				status: 'in_progress',
				tasksTotal: 10,
				tasksDone: 4,
				itemsJson: JSON.stringify([{ text: 'Secreto A2', done: false, phase: null }]),
				hasSpec: true,
				hasPlan: true,
				hasTasks: true,
				updatedAt: now
			},
			{
				projectId: projB.id,
				specId: '001-b',
				status: 'done',
				tasksTotal: 20,
				tasksDone: 20,
				itemsJson: JSON.stringify([{ text: 'Secreto B', done: true, phase: null }]),
				hasSpec: true,
				hasPlan: true,
				hasTasks: true,
				updatedAt: now
			}
		]);

		// Espía de SQL: nunca selecciona `items_json`
		const queries: string[] = [];
		const originalPrepare = d1.db.prepare.bind(d1.db);
		const prepareSpy = vi.spyOn(d1.db, 'prepare').mockImplementation((query: string) => {
			queries.push(query);
			return originalPrepare(query);
		});

		let listA;
		try {
			listA = await listProjectsForUser(db, asUser(viewerA));
		} finally {
			prepareSpy.mockRestore();
		}
		expect(listA).toHaveLength(1);
		expect(listA[0]?.slug).toBe('proj-a');
		expect(listA[0]?.progress).toEqual({ total: 15, done: 9, percent: 60, pendingSpecs: 1 });

		// Coincidencia exacta con el encabezado del reporte
		const accessA = await findProjectAccess(db, asUser(viewerA), 'proj-a');
		const headerA = await loadReportHeader(db, accessA!, asUser(viewerA));
		expect(headerA.kind).toBe('ready');
		if (headerA.kind === 'ready') {
			expect(listA[0]?.progress).toEqual(headerA.progress);
		}

		// Privacidad: nunca seleccionó `items_json`
		for (const q of queries) {
			expect(q.toLowerCase()).not.toContain('items_json');
		}

		// Troceo por T130 (> 99 proyectos configurados): no falla por límite de parámetros de D1
		const bulkClient = await insertClient(d1.db, { slug: 'bulk-c', name: 'Bulk' });
		const bulkCfg = JSON.stringify(
			avancesConfigSchema.parse({
				proyecto: 'bulk',
				etapas: [{ nombre: 'E', specs: [{ id: '001-x', titulo: 'X' }] }]
			})
		);
		const bulkUser = await insertUser(d1.db, { email: 'bulk@example.com' });
		const nowMs = now.getTime();
		const bulkStmts = [];
		for (let i = 0; i < 105; i += 1) {
			const pid = `bulk-proj-${i}`;
			bulkStmts.push(
				d1.db
					.prepare(
						"INSERT INTO projects (id, client_id, slug, name, status, config_json, config_received_at, created_at) VALUES (?, ?, ?, ?, 'active', ?, ?, ?)"
					)
					.bind(pid, bulkClient.id, `bulk-${i}`, `Bulk ${i}`, bulkCfg, nowMs, nowMs),
				d1.db
					.prepare('INSERT INTO project_members (project_id, user_id, created_at) VALUES (?, ?, ?)')
					.bind(pid, bulkUser.id, nowMs)
			);
		}
		await d1.db.batch(bulkStmts);
		const bulkList = await listProjectsForUser(db, asUser(bulkUser));
		expect(bulkList).toHaveLength(105);
		expect(bulkList[0]?.progress).toEqual({ total: 0, done: 0, percent: null, pendingSpecs: 1 });
	});
});
