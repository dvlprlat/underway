// Servicios de conexión (T019) contra la D1 del arnés.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '#lib/server/db/index.js';
import { githubInstallations, githubRepositories } from '#lib/server/db/schema.js';
import { AdminError } from '#lib/server/admin/errors.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import {
	resetIngestTables,
	seedIngestFixtures,
	type IngestFixtures
} from '#lib/server/ingest/test-fixtures.js';
import { connectRepo, disconnectRepo, getConnection, listAvailableRepos } from './connections.js';
import { resetGithubTables, testClock } from './test-fixtures.js';

let d1: TestD1;
let fx: IngestFixtures;
const clock = testClock();
const adminId = 'admin-de-prueba';

beforeAll(async () => {
	d1 = await createTestD1();
	fx = await seedIngestFixtures(d1.db);
	await d1.db
		.prepare("INSERT INTO user (id, name, email) VALUES (?, 'Admin', 'admin-gh@example.com')")
		.bind(adminId)
		.run();
}, 30_000);
afterAll(() => d1.dispose());
beforeEach(async () => {
	await resetIngestTables(d1.db);
	await resetGithubTables(d1.db);
	const db = getDb(d1.db);
	const at = new Date(clock.now());
	await db.insert(githubInstallations).values([
		{
			id: 10,
			accountLogin: 'acme',
			accountId: 500,
			accountType: 'Organization',
			status: 'active',
			createdAt: at,
			updatedAt: at
		},
		{
			id: 11,
			accountLogin: 'ana',
			accountId: 600,
			accountType: 'User',
			status: 'active',
			createdAt: at,
			updatedAt: at
		},
		{
			id: 12,
			accountLogin: 'pausada',
			accountId: 700,
			accountType: 'User',
			status: 'suspended',
			createdAt: at,
			updatedAt: at
		}
	]);
	await db.insert(githubRepositories).values([
		{ id: 77, installationId: 10, fullName: 'acme/tienda', available: true, updatedAt: at },
		{ id: 78, installationId: 10, fullName: 'acme/blog', available: true, updatedAt: at },
		{ id: 79, installationId: 10, fullName: 'acme/quitado', available: false, updatedAt: at },
		{ id: 88, installationId: 11, fullName: 'ana/notas', available: true, updatedAt: at },
		{ id: 99, installationId: 12, fullName: 'pausada/x', available: true, updatedAt: at }
	]);
});

const deps = () => ({ db: getDb(d1.db), now: clock.now });

async function codeOf(promise: Promise<unknown>) {
	const error: unknown = await promise.then(
		() => null,
		(e: unknown) => e
	);
	return error instanceof AdminError ? error.code : error;
}

describe('listAvailableRepos', () => {
	it('solo disponibles, de instalaciones activas y sin conexión; con cuenta y tipo', async () => {
		expect(await listAvailableRepos(deps())).toEqual([
			{ id: 78, fullName: 'acme/blog', account: 'acme', accountType: 'Organization' },
			{ id: 77, fullName: 'acme/tienda', account: 'acme', accountType: 'Organization' },
			{ id: 88, fullName: 'ana/notas', account: 'ana', accountType: 'User' }
		]);
		await connectRepo(deps(), 'demo', 77, adminId);
		expect((await listAvailableRepos(deps())).map((r) => r.id)).toEqual([78, 88]);
	});
});

describe('connectRepo', () => {
	it('conecta y guarda la cuenta dueña al conectar (T123)', async () => {
		const tempAdmin = 'admin-temporal';
		await d1.db
			.prepare("INSERT INTO user (id, name, email) VALUES (?, 'Temporal', 'temporal@example.com')")
			.bind(tempAdmin)
			.run();
		const connection = await connectRepo(deps(), 'demo', 77, tempAdmin);
		expect(connection).toMatchObject({
			projectId: fx.demo.projectId,
			repoId: 77,
			ownerId: 500,
			installationId: 10,
			repoFullName: 'acme/tienda',
			status: 'active',
			needsFullRead: false,
			connectedBy: tempAdmin,
			connectedAt: new Date(clock.now())
		});
		expect(await getConnection(deps(), fx.demo.projectId)).toEqual(connection);
		await d1.db.prepare('DELETE FROM user WHERE id = ?').bind(tempAdmin).run();
		// connected_by queda en NULL si se borra el admin.
		expect((await getConnection(deps(), fx.demo.projectId))?.connectedBy).toBeNull();
	});

	it('errores: repo no disponible, ya conectado, proyecto con repo y proyecto inexistente', async () => {
		expect(await codeOf(connectRepo(deps(), 'demo', 79, adminId))).toBe('repo_not_available');
		expect(await codeOf(connectRepo(deps(), 'demo', 99, adminId))).toBe('repo_not_available');
		expect(await codeOf(connectRepo(deps(), 'demo', 12345, adminId))).toBe('repo_not_available');
		await connectRepo(deps(), 'demo', 77, adminId);
		expect(await codeOf(connectRepo(deps(), 'otro', 77, adminId))).toBe('repo_already_connected');
		expect(await codeOf(connectRepo(deps(), 'demo', 78, adminId))).toBe(
			'project_already_connected'
		);
		expect(await codeOf(connectRepo(deps(), 'no-existe', 78, adminId))).toBe('project_not_found');
	});
});

describe('disconnectRepo', () => {
	it('borra solo la conexión y conserva el avance (T103)', async () => {
		await connectRepo(deps(), 'demo', 77, adminId);
		await d1.db
			.prepare(
				"INSERT INTO spec_states (project_id, spec_id, status, updated_at) VALUES (?, '001-a', 'in_progress', 0)"
			)
			.bind(fx.demo.projectId)
			.run();
		expect(await disconnectRepo(deps(), 'demo')).toBe(true);
		expect(await getConnection(deps(), fx.demo.projectId)).toBeNull();
		expect(
			await d1.db
				.prepare('SELECT spec_id FROM spec_states WHERE project_id = ?')
				.bind(fx.demo.projectId)
				.all()
		).toMatchObject({ results: [{ spec_id: '001-a' }] });
		expect(await disconnectRepo(deps(), 'demo')).toBe(false);
		// El repo vuelve a la lista.
		expect((await listAvailableRepos(deps())).map((r) => r.id)).toContain(77);
	});
});
