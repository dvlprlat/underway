// Pruebas de `overview.ts`: 0, 12, 13 y 33 partes y proyecto sin avance (spec 012, T015).
import type { AvancesConfigInput, SpecStatus } from '@avances/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb, type Db } from '#lib/server/db/index.js';
import { setProjectConfig, setSpecState } from '#lib/server/project-view-fixtures.js';
import { findProjectAccess } from '#lib/server/projects.js';
import { insertClient, insertProject } from '#lib/server/testing/access-fixtures.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { buildProjectOverview, loadProjectOverview, MAX_PARTS_LISTED } from './overview.js';
import { adminUser, resetAdminTables } from './test-fixtures.js';

function configWithParts(slug: string, count: number): AvancesConfigInput {
	return {
		proyecto: slug,
		etapas: [
			{
				nombre: 'Etapa 1',
				specs: Array.from({ length: count }, (_, i) => ({
					id: `${String(i + 1).padStart(3, '0')}-parte`,
					titulo: `Parte ${i + 1}`
				}))
			}
		]
	};
}

describe('overview (avance por parte)', () => {
	let d1: TestD1;
	let db: Db;
	let clientId: string;
	const queries: string[] = [];

	beforeAll(async () => {
		d1 = await createTestD1();
		db = getDb(
			new Proxy(d1.db, {
				get(target, prop) {
					const value = Reflect.get(target, prop) as unknown;
					if (typeof value !== 'function') return value;
					return (...args: unknown[]) => {
						if (prop === 'prepare') queries.push(String(args[0]));
						return (value as (...a: unknown[]) => unknown).apply(target, args);
					};
				}
			})
		);
	});

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await resetAdminTables(d1.db);
		clientId = (await insertClient(d1.db, { slug: 'cafe', name: 'Café' })).id;
		queries.length = 0;
	});

	async function seedProject(slug: string) {
		const admin = await adminUser(d1.db);
		const proj = await insertProject(d1.db, { clientId, slug, name: 'Tienda' });
		const access = await findProjectAccess(db, admin, slug);
		return { admin, proj, access: access! };
	}

	it('proyecto sin avance (sin config guardada) devuelve kind: empty', async () => {
		const { admin, access } = await seedProject('sin-avance');
		queries.length = 0;
		const overview = await loadProjectOverview(db, access, admin);
		expect(overview).toEqual({ kind: 'empty' });
		expect(queries.join('\n').toLowerCase()).not.toContain('items_json');
	});

	it('0 partes en buildProjectOverview: no condensa y todos los conteos en 0', () => {
		const overview = buildProjectOverview({ etapas: [] }, new Map(), {
			total: 0,
			done: 0,
			percent: null,
			pendingSpecs: 0
		});
		expect(overview).toEqual({
			kind: 'ready',
			progress: { total: 0, done: 0, percent: null, pendingSpecs: 0 },
			parts: [],
			condensed: false,
			totalParts: 0,
			counts: { done: 0, inProgress: 0, pending: 0 }
		});
	});

	it('12 partes (límite exacto): lista las 12 completas sin condensar', async () => {
		expect(MAX_PARTS_LISTED).toBe(12);
		const { admin, proj, access } = await seedProject('doce');
		const now = new Date('2026-12-19T18:00:00Z');
		await setProjectConfig(d1.db, proj.id, configWithParts('doce', 12), now);
		await setSpecState(d1.db, proj.id, {
			specId: '001-parte',
			status: 'done',
			total: 5,
			done: 5,
			updatedAt: now
		});
		await setSpecState(d1.db, proj.id, {
			specId: '002-parte',
			status: 'in_progress',
			total: 10,
			done: 3,
			updatedAt: now
		});
		await setSpecState(d1.db, proj.id, {
			specId: '003-parte',
			status: 'planned',
			total: 0,
			done: 0,
			updatedAt: now
		});

		queries.length = 0;
		const overview = await loadProjectOverview(db, access, admin);
		expect(overview.kind).toBe('ready');
		if (overview.kind !== 'ready') return;
		expect(overview.condensed).toBe(false);
		expect(overview.totalParts).toBe(12);
		expect(overview.parts).toHaveLength(12);
		expect(overview.counts).toEqual({ done: 1, inProgress: 1, pending: 10 });
		expect(overview.progress).toEqual({ total: 15, done: 8, percent: 53, pendingSpecs: 10 });
		expect(overview.parts[0]).toEqual({
			id: '001-parte',
			title: 'Parte 1',
			status: 'done',
			total: 5,
			done: 5,
			percent: 100
		});
		expect(overview.parts[1]).toEqual({
			id: '002-parte',
			title: 'Parte 2',
			status: 'in_progress',
			total: 10,
			done: 3,
			percent: 30
		});
		expect(overview.parts[2]).toEqual({
			id: '003-parte',
			title: 'Parte 3',
			status: 'planned',
			total: 0,
			done: 0,
			percent: null
		});
		expect(overview.parts[11]?.status).toBe('not_started');
		expect(queries.join('\n').toLowerCase()).not.toContain('items_json');
	});

	it('13 partes: condensa y lista solo las que están en desarrollo, contando las demás', async () => {
		const { admin, proj, access } = await seedProject('trece');
		const now = new Date('2026-12-19T18:00:00Z');
		await setProjectConfig(d1.db, proj.id, configWithParts('trece', 13), now);
		const statuses: [number, SpecStatus, number, number][] = [
			[1, 'done', 4, 4],
			[2, 'done', 6, 6],
			[3, 'in_progress', 10, 4],
			[4, 'in_progress', 8, 2],
			[5, 'defining', 0, 0]
		];
		for (const [n, status, total, done] of statuses) {
			await setSpecState(d1.db, proj.id, {
				specId: `${String(n).padStart(3, '0')}-parte`,
				status,
				total,
				done,
				updatedAt: now
			});
		}

		const overview = await loadProjectOverview(db, access, admin);
		expect(overview.kind).toBe('ready');
		if (overview.kind !== 'ready') return;
		expect(overview.condensed).toBe(true);
		expect(overview.totalParts).toBe(13);
		expect(overview.parts.map((p) => p.id)).toEqual(['003-parte', '004-parte']);
		expect(overview.counts).toEqual({ done: 2, inProgress: 2, pending: 9 });
		expect(overview.progress).toEqual({ total: 28, done: 16, percent: 57, pendingSpecs: 9 });
	});

	it('33 partes: condensa a las en desarrollo y mantiene conteos exactos', async () => {
		const { admin, proj, access } = await seedProject('largo');
		const now = new Date('2026-12-19T18:00:00Z');
		await setProjectConfig(d1.db, proj.id, configWithParts('largo', 33), now);
		for (let i = 1; i <= 15; i += 1) {
			await setSpecState(d1.db, proj.id, {
				specId: `${String(i).padStart(3, '0')}-parte`,
				status: 'done',
				total: 10,
				done: 10,
				updatedAt: now
			});
		}
		for (let i = 16; i <= 18; i += 1) {
			await setSpecState(d1.db, proj.id, {
				specId: `${String(i).padStart(3, '0')}-parte`,
				status: 'in_progress',
				total: 10,
				done: 5,
				updatedAt: now
			});
		}

		const overview = await loadProjectOverview(db, access, admin);
		expect(overview.kind).toBe('ready');
		if (overview.kind !== 'ready') return;
		expect(overview.condensed).toBe(true);
		expect(overview.totalParts).toBe(33);
		expect(overview.parts).toHaveLength(3);
		expect(overview.parts.map((p) => p.id)).toEqual(['016-parte', '017-parte', '018-parte']);
		expect(overview.counts).toEqual({ done: 15, inProgress: 3, pending: 15 });
		expect(overview.progress).toEqual({ total: 180, done: 165, percent: 91, pendingSpecs: 15 });
	});
});
