// Aceptación de US1 (T024): sincronizar → conectar → el proyecto muestra los specs con su porcentaje,
// y un viewer miembro los ve en `/p/[slug]`. Todo por las actions y el `load` reales, con el falso de
// GitHub en lugar de `fetch`.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminActionSuccess } from '#lib/server/admin/page.js';
import {
	adminPageEvent,
	adminUser,
	resetAdminTables,
	viewerUser
} from '#lib/server/admin/test-fixtures.js';
import { getDb } from '#lib/server/db/index.js';
import { requireProjectMember } from '#lib/server/auth/guards.js';
import { loadStages } from '#lib/server/report.js';
import {
	addMember,
	fillTestEnv,
	insertClient,
	insertProject
} from '#lib/server/testing/access-fixtures.js';
import { env } from '#lib/server/testing/cloudflare-workers.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import { actions } from '../../../routes/admin/proyectos/[slug]/repositorio/+page.server.js';
import { load as projectPageLoad } from '../../../routes/p/[slug]/+page.server.js';
import type { FakeGithub, FakeRepo } from './fake-github.js';
import { avancesYml, fakeWithRepo, resetGithubTables, WEBHOOK_SECRET } from './test-fixtures.js';

let d1: TestD1;
const mailbox = createMailbox();
let gh: FakeGithub;
let repo: FakeRepo;

beforeAll(async () => {
	d1 = await createTestD1();
}, 30_000);
afterAll(() => d1.dispose());
beforeEach(async () => {
	await resetGithubTables(d1.db);
	await resetAdminTables(d1.db);
	fillTestEnv({ db: d1.db, mailbox });
	({ gh, repo } = fakeWithRepo());
	Object.assign(env, {
		GITHUB_APP_CLIENT_ID: gh.clientId,
		GITHUB_APP_SLUG: 'avances-prueba',
		GITHUB_APP_PRIVATE_KEY: gh.privateKeyPem,
		GITHUB_WEBHOOK_SECRET: WEBHOOK_SECRET
	});
	vi.stubGlobal('fetch', gh.fetch);
});
afterEach(() => {
	vi.unstubAllGlobals();
	expect(gh.violations).toEqual([]);
});

describe('conectar un repo y ver su avance (US1)', () => {
	it('sincronizar → conectar → loadStages y /p/[slug] muestran los specs', async () => {
		const admin = await adminUser(d1.db);
		const viewer = await viewerUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'ejemplo', name: 'Ejemplo' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'demo',
			name: 'Demo'
		});
		await addMember(d1.db, project.id, viewer.id);
		repo.commit({
			'.avances.yml': avancesYml('demo', [{ id: '001-a' }, { id: '002-b' }]),
			'specs/001-a/spec.md': '# A',
			'specs/001-a/plan.md': '# A',
			'specs/001-a/tasks.md':
				'- [x] T001 Uno\n- [x] T002 Dos\n- [ ] T003 Tres\n- [ ] T004 Cuatro\n',
			'specs/002-b/spec.md': '# B'
		});

		const pageEvent = (action: string, fields?: Record<string, string>) =>
			adminPageEvent({
				user: admin,
				path: '/admin/proyectos/demo',
				params: { slug: 'demo' },
				action,
				...(fields ? { fields } : {})
			});

		const refreshed = (await actions.actualizarRepos(
			pageEvent('actualizarRepos') as Parameters<typeof actions.actualizarRepos>[0]
		)) as AdminActionSuccess;
		expect(refreshed.ok).toBe(true);

		const connected = (await actions.conectarRepo(
			pageEvent('conectarRepo', { repoId: '77' }) as Parameters<typeof actions.conectarRepo>[0]
		)) as AdminActionSuccess;
		expect(connected.message).toBe(
			'Conectado a acme/tienda. Lectura correcta: 2 specs actualizados.'
		);

		// Lo que arma la página del cliente para el viewer miembro.
		const access = await requireProjectMember(
			adminPageEvent({ user: viewer, path: '/p/demo' }),
			'demo'
		);
		const view = await loadStages(getDb(d1.db), access, viewer, new Date());
		expect(view.kind).toBe('ready');
		if (view.kind !== 'ready') return;
		expect(view.header.progress).toMatchObject({ total: 4, done: 2, percent: 50 });
		expect(view.stages[0].parts.map((s) => [s.title, s.status])).toEqual([
			['Spec 001-a', 'in_progress'],
			['Spec 002-b', 'defining']
		]);

		// Y el `load` real de /p/[slug].
		const page = (await projectPageLoad({
			...adminPageEvent({ user: viewer, path: '/p/demo', params: { slug: 'demo' } }),
			setHeaders: () => {}
		} as unknown as Parameters<typeof projectPageLoad>[0])) as unknown as {
			summary: { kind: string; header?: { progress?: { percent: number } } };
		};
		expect(page.summary.kind).toBe('ready');
		expect(page.summary.header?.progress?.percent).toBe(50);
	});
});
