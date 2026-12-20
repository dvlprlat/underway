// `syncInstallations` (T018) contra la D1 del arnés y el falso de GitHub.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import {
	resetIngestTables,
	seedIngestFixtures,
	type IngestFixtures
} from '#lib/server/ingest/test-fixtures.js';
import type { FakeGithub, FakeRepo } from './fake-github.js';
import { applyInstallationEvent, syncInstallations, type InstallationNotice } from './sync.js';
import {
	fakeWithRepo,
	githubDeps,
	resetGithubTables,
	seedConnection,
	testClock
} from './test-fixtures.js';

let d1: TestD1;
let fx: IngestFixtures;
let gh: FakeGithub;
let repo: FakeRepo;
let clock: ReturnType<typeof testClock>;

beforeAll(async () => {
	d1 = await createTestD1();
	fx = await seedIngestFixtures(d1.db);
}, 30_000);
afterAll(() => d1.dispose());
beforeEach(async () => {
	await resetIngestTables(d1.db);
	await resetGithubTables(d1.db);
	({ gh, repo } = fakeWithRepo());
	clock = testClock();
});
afterEach(() => {
	expect(gh.violations).toEqual([]);
});

const all = async <T>(sql: string, ...params: unknown[]) =>
	(
		await d1.db
			.prepare(sql)
			.bind(...params)
			.all<T>()
	).results;

const sync = () => syncInstallations(githubDeps(d1.db, gh, clock));

const repos = () =>
	all<{ id: number; installation_id: number; full_name: string; available: number }>(
		'SELECT id, installation_id, full_name, available FROM github_repositories ORDER BY id'
	);
const connection = async (id: string) =>
	(
		await all<{
			status: string;
			needs_full_read: number;
			installation_id: number;
			last_error_code: string | null;
		}>(
			'SELECT status, needs_full_read, installation_id, last_error_code FROM github_connections WHERE id = ?',
			id
		)
	)[0];

describe('syncInstallations', () => {
	it('guarda instalaciones y repos, con token de solo metadata', async () => {
		gh.addInstallation({ id: 11, account: { id: 600, login: 'ana', type: 'User' } });
		gh.addRepo({ id: 88, fullName: 'ana/blog', installationId: 11 });
		gh.addInstallation({
			id: 12,
			account: { id: 700, login: 'pausada', type: 'Organization' },
			suspended: true
		});
		gh.addRepo({ id: 99, fullName: 'pausada/x', installationId: 12 });

		expect(await sync()).toEqual({ installations: 3, repos: 2 });
		expect(
			await all(
				'SELECT id, account_login, account_id, account_type, status FROM github_installations ORDER BY id'
			)
		).toEqual([
			{
				id: 10,
				account_login: 'acme',
				account_id: 500,
				account_type: 'Organization',
				status: 'active'
			},
			{ id: 11, account_login: 'ana', account_id: 600, account_type: 'User', status: 'active' },
			{
				id: 12,
				account_login: 'pausada',
				account_id: 700,
				account_type: 'Organization',
				status: 'suspended'
			}
		]);
		expect(await repos()).toEqual([
			{ id: 77, installation_id: 10, full_name: 'acme/tienda', available: 1 },
			{ id: 88, installation_id: 11, full_name: 'ana/blog', available: 1 }
		]);
		expect(gh.issuedTokens.map((t) => [t.installationId, t.repositoryIds, t.permissions])).toEqual([
			[10, null, { metadata: 'read' }],
			[11, null, { metadata: 'read' }]
		]);
	});

	it('repo quitado de la instalación: no disponible y su conexión a no_access', async () => {
		const id = await seedConnection(d1.db, fx.demo.projectId);
		gh.installations.get(10)!.repoIds.delete(77);
		await sync();
		expect(await repos()).toMatchObject([{ id: 77, available: 0 }]);
		expect(await connection(id)).toMatchObject({ status: 'no_access' });
		// El avance no se toca.
		expect(await all('SELECT id FROM github_connections')).toHaveLength(1);
	});

	it('instalación borrada: status deleted y sus repos no disponibles', async () => {
		await sync();
		gh.installations.get(10)!.exists = false;
		await sync();
		expect(await all('SELECT status FROM github_installations')).toEqual([{ status: 'deleted' }]);
		expect(await repos()).toMatchObject([{ id: 77, available: 0 }]);
	});

	it('el repo vuelve bajo la misma cuenta: active con lectura completa pendiente', async () => {
		const id = await seedConnection(d1.db, fx.demo.projectId, { status: 'no_access' });
		await sync();
		expect(await connection(id)).toEqual({
			status: 'active',
			needs_full_read: 1,
			installation_id: 10,
			last_error_code: null
		});
	});

	it('el repo aparece bajo otra cuenta: no_access con owner_changed (T123)', async () => {
		const id = await seedConnection(d1.db, fx.demo.projectId);
		repo.owner = { id: 900, login: 'otra', type: 'User' };
		await sync();
		expect(await connection(id)).toMatchObject({
			status: 'no_access',
			last_error_code: 'owner_changed'
		});
		// Aunque estuviera en no_access, no se reactiva con otro dueño.
		await sync();
		expect(await connection(id)).toMatchObject({ status: 'no_access' });
	});

	it('muchos repos e instalaciones caben en los límites de D1', async () => {
		for (let i = 0; i < 120; i++)
			gh.addRepo({ id: 1000 + i, fullName: `acme/r${i}`, installationId: 10 });
		for (let i = 0; i < 30; i++) {
			gh.addInstallation({ id: 2000 + i, account: { id: 3000 + i, login: `u${i}`, type: 'User' } });
		}
		expect(await sync()).toEqual({ installations: 31, repos: 121 });
		gh.installations.get(10)!.repoIds.clear();
		await sync();
		expect((await repos()).filter((r) => r.available === 1)).toHaveLength(0);
	});
});

describe('applyInstallationEvent (R10, T114)', () => {
	const ACME = { id: 500, login: 'acme', type: 'Organization' };
	const apply = (
		notice: Omit<InstallationNotice, 'installation'> & {
			installationId?: number;
			account?: typeof ACME;
		}
	) =>
		applyInstallationEvent(
			{ db: githubDeps(d1.db, gh, clock).db, now: clock.now },
			{
				...notice,
				installation: { id: notice.installationId ?? 10, account: notice.account ?? ACME }
			}
		);
	const installations = () =>
		all<{ id: number; status: string; account_login: string }>(
			'SELECT id, status, account_login FROM github_installations ORDER BY id'
		);

	it('created guarda la instalación y sus repos disponibles', async () => {
		await apply({
			event: 'installation',
			action: 'created',
			repositories: [
				{ id: 77, full_name: 'acme/tienda' },
				{ id: 78, full_name: 'acme/blog' }
			]
		});
		expect(await installations()).toEqual([{ id: 10, status: 'active', account_login: 'acme' }]);
		expect(await repos()).toEqual([
			{ id: 77, installation_id: 10, full_name: 'acme/tienda', available: 1 },
			{ id: 78, installation_id: 10, full_name: 'acme/blog', available: 1 }
		]);
		expect(gh.requests).toEqual([]);
	});

	it('deleted: instalación borrada, repos no disponibles y conexión no_access', async () => {
		const id = await seedConnection(d1.db, fx.demo.projectId);
		await apply({ event: 'installation', action: 'deleted' });
		expect(await installations()).toMatchObject([{ status: 'deleted' }]);
		expect(await repos()).toMatchObject([{ id: 77, available: 0 }]);
		expect(await connection(id)).toMatchObject({ status: 'no_access' });
	});

	it('suspend y unsuspend: no_access y de vuelta active con lectura completa pendiente', async () => {
		const id = await seedConnection(d1.db, fx.demo.projectId);
		await apply({ event: 'installation', action: 'suspend' });
		expect(await installations()).toMatchObject([{ status: 'suspended' }]);
		expect(await connection(id)).toMatchObject({ status: 'no_access' });
		await apply({ event: 'installation', action: 'unsuspend' });
		expect(await installations()).toMatchObject([{ status: 'active' }]);
		expect(await repos()).toMatchObject([{ id: 77, available: 1 }]);
		expect(await connection(id)).toEqual({
			status: 'active',
			needs_full_read: 1,
			installation_id: 10,
			last_error_code: null
		});
	});

	it('new_permissions_accepted solo actualiza la fecha (no reactiva una suspendida)', async () => {
		await seedConnection(d1.db, fx.demo.projectId);
		await apply({ event: 'installation', action: 'suspend' });
		clock.advance(1000);
		await apply({ event: 'installation', action: 'new_permissions_accepted' });
		const row = await all<{ status: string; updated_at: number }>(
			'SELECT status, updated_at FROM github_installations'
		);
		expect(row).toEqual([{ status: 'suspended', updated_at: clock.now() }]);
	});

	it('removed y added: no_access y de vuelta active con needs_full_read', async () => {
		const id = await seedConnection(d1.db, fx.demo.projectId);
		await apply({
			event: 'installation_repositories',
			action: 'removed',
			repositoriesRemoved: [{ id: 77, full_name: 'acme/tienda' }]
		});
		expect(await connection(id)).toMatchObject({ status: 'no_access' });
		expect(await repos()).toMatchObject([{ id: 77, available: 0 }]);
		await apply({
			event: 'installation_repositories',
			action: 'added',
			repositoriesAdded: [{ id: 77, full_name: 'acme/tienda' }]
		});
		expect(await connection(id)).toMatchObject({ status: 'active', needs_full_read: 1 });
	});

	it('el repo vuelve por otra instalación de la misma cuenta: se reactiva con su installation_id', async () => {
		const id = await seedConnection(d1.db, fx.demo.projectId, { status: 'no_access' });
		await apply({
			event: 'installation_repositories',
			action: 'added',
			installationId: 11,
			repositoriesAdded: [{ id: 77, full_name: 'acme/tienda' }]
		});
		expect(await connection(id)).toEqual({
			status: 'active',
			needs_full_read: 1,
			installation_id: 11,
			last_error_code: null
		});
	});

	it('el repo vuelve bajo otra cuenta: no_access con owner_changed (T123)', async () => {
		const id = await seedConnection(d1.db, fx.demo.projectId, { status: 'no_access' });
		await apply({
			event: 'installation',
			action: 'created',
			installationId: 12,
			account: { id: 900, login: 'otra', type: 'User' },
			repositories: [{ id: 77, full_name: 'otra/tienda' }]
		});
		expect(await connection(id)).toMatchObject({
			status: 'no_access',
			last_error_code: 'owner_changed',
			installation_id: 10
		});
	});
});
