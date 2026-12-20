// Pruebas de `/admin/proyectos/[slug]/repositorio` (spec 012, T018, FR-023; inventario filas 13 a 23).
import { isActionFailure, isHttpError } from '@sveltejs/kit';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import { m } from '#lib/paraglide/messages.js';
import type {
	AdminActionConfirm,
	AdminActionFailure,
	AdminActionSuccess
} from '#lib/server/admin/page.js';
import { adminPageEvent, adminUser, resetAdminTables } from '#lib/server/admin/test-fixtures.js';
import { createToken } from '#lib/server/admin/tokens.js';
import { getDb } from '#lib/server/db/index.js';
import type { FakeGithub, FakeRepo } from '#lib/server/github/fake-github.js';
import {
	avancesYml,
	fakeWithRepo,
	resetGithubTables,
	seedConnection,
	WEBHOOK_SECRET
} from '#lib/server/github/test-fixtures.js';
import { authenticate } from '#lib/server/ingest/auth.js';
import { handleIngest } from '#lib/server/ingest/service.js';
import { fillTestEnv, insertClient, insertProject } from '#lib/server/testing/access-fixtures.js';
import { env } from '#lib/server/testing/cloudflare-workers.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import type { PageData } from './$types.js';
import { actions, load } from './+page.server.js';
import Page from './+page.svelte';

const brand = { name: 'Underway', hasLogo: false };
type Loaded = Omit<PageData, 'brand' | 'adminEmail'>;

describe('/admin/proyectos/[slug]/repositorio', () => {
	let d1: TestD1;
	const mailbox = createMailbox();
	let gh: FakeGithub;
	let repo: FakeRepo;

	beforeAll(async () => {
		d1 = await createTestD1();
	});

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
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café Tres Ríos' });
		await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda en línea'
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		expect(gh.violations).toEqual([]);
	});

	const loadPage = async (admin: Awaited<ReturnType<typeof adminUser>>, slug = 'tienda') =>
		(await load(
			adminPageEvent({
				user: admin,
				path: `/admin/proyectos/${slug}/repositorio`,
				params: { slug }
			}) as Parameters<typeof load>[0]
		)) as Loaded;

	const runAction = <K extends keyof typeof actions>(
		admin: Awaited<ReturnType<typeof adminUser>>,
		name: K,
		fields?: Record<string, string>
	) =>
		actions[name](
			adminPageEvent({
				user: admin,
				path: '/admin/proyectos/tienda/repositorio',
				params: { slug: 'tienda' },
				action: name,
				...(fields ? { fields } : {})
			}) as Parameters<(typeof actions)[K]>[0]
		);

	it('load con proyecto inexistente responde 404', async () => {
		const admin = await adminUser(d1.db);
		await expect(loadPage(admin, 'no-existe')).rejects.toSatisfy(
			(err: unknown) => isHttpError(err) && err.status === 404
		);
	});

	it('con App y sin llaves vigentes: la sección de llaves queda plegada (FR-023)', async () => {
		const admin = await adminUser(d1.db);
		await runAction(admin, 'actualizarRepos');
		const data = await loadPage(admin);
		const { html, text } = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email },
			form: null
		});
		expect(text).toContain(m.admin_repo_connect_heading());
		expect(text).toContain('tienda acme');
		expect(html).toContain(
			`<details class="disclosure"><summary>${m.admin_keys_disclosure_summary()}</summary>`
		);
		expect(html).not.toContain('style=');
	});

	it('con llaves vigentes o recién generada: la sección de llaves abre sola y muestra la llave una sola vez', async () => {
		const admin = await adminUser(d1.db);
		const generated = (await runAction(admin, 'generarToken')) as AdminActionSuccess;
		expect(generated.ok).toBe(true);
		const secret = generated.reveal?.token ?? '';
		expect(secret).toMatch(/^avn_/);

		const data = await loadPage(admin);
		// Con la respuesta de generarToken: abierta y con la llave.
		const afterGen = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email },
			form: generated
		});
		expect(afterGen.html).toMatch(/<details class="disclosure" open[^>]*>/);
		expect(afterGen.text).toContain(secret);
		expect(afterGen.html).not.toContain('style=');

		// En una visita posterior (form = null): sigue abierta por haber llave vigente, pero sin la llave.
		const nextVisit = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email },
			form: null
		});
		expect(nextVisit.html).toMatch(/<details class="disclosure" open[^>]*>/);
		expect(nextVisit.text).not.toContain(secret);
		expect(nextVisit.text).toContain(`${generated.reveal?.prefix}…`);
	});

	it('sin App configurada: muestra Llave de envío abierta directamente con pasos completos (FR-023)', async () => {
		const admin = await adminUser(d1.db);
		for (const key of ['GITHUB_APP_PRIVATE_KEY', 'GITHUB_WEBHOOK_SECRET']) {
			delete (env as unknown as Record<string, unknown>)[key];
		}
		Object.assign(env, { GITHUB_APP_CLIENT_ID: '', GITHUB_APP_SLUG: '' });

		const data = await loadPage(admin);
		expect(data.github).toBeNull();
		const { html, text } = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email },
			form: null
		});
		expect(text).toContain(m.admin_keys_heading());
		expect(text).toContain(m.admin_keys_intro());
		expect(text).toContain(m.admin_keys_failure_note());
		expect(text).toContain(m.admin_keys_steps_summary());
		expect(text).toContain('proyecto: tienda');
		expect(text).not.toContain(m.admin_keys_disclosure_summary());
		expect(html).not.toContain('style=');
	});

	it('repo conectado y llave vigente a la vez: muestra el aviso de dos caminos (T103) y confirmaciones', async () => {
		const admin = await adminUser(d1.db);
		repo.commit({
			'.avances.yml': avancesYml('tienda', [{ id: '001-a' }]),
			'specs/001-a/tasks.md': '- [x] T001 Hecha\n'
		});
		await runAction(admin, 'actualizarRepos');
		await runAction(admin, 'conectarRepo', { repoId: '77' });
		const tok = await createToken(
			{ db: getDb(d1.db), now: () => new Date('2026-12-19T12:00:00Z') },
			'tienda'
		);

		const data = await loadPage(admin);
		expect(data.hasProgress).toBe(true);
		const { html, text } = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email },
			form: null
		});
		expect(text).toContain('dos caminos');
		expect(text).toContain('acme/tienda');
		expect(html).toMatch(/<details class="disclosure" open[^>]*>/);

		// Confirmación de desconectar y revocar con Cancelar apuntando a /repositorio.
		const disconnectStep1 = (await runAction(admin, 'desconectarRepo')) as AdminActionConfirm;
		const confirmHtml = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email },
			form: disconnectStep1
		});
		expect(confirmHtml.html).toContain('href="/admin/proyectos/tienda/repositorio"');
		expect(confirmHtml.html).not.toContain(m.admin_project_tabs_label());

		const revokeStep1 = (await runAction(admin, 'revocarToken', {
			tokenId: tok.id
		})) as AdminActionConfirm;
		expect(revokeStep1.confirm.kind).toBe('revokeToken');
		await runAction(admin, 'revocarToken', { tokenId: tok.id, confirmar: 'si' });
		await runAction(admin, 'desconectarRepo', { confirmar: 'si' });

		const after = await loadPage(admin);
		expect(after.github?.connection).toBeNull();
		expect(after.tokens[0]?.revokedAt).not.toBeNull();
	});

	it('generarToken funciona con authenticate y revocarToken hace que handleIngest responda 401', async () => {
		const admin = await adminUser(d1.db);
		const gen = (await runAction(admin, 'generarToken')) as AdminActionSuccess;
		const secret = gen.reveal?.token ?? '';
		const auth = await authenticate(
			getDb(d1.db),
			new Request('https://avances.astel.mx/api/ingest', {
				headers: { authorization: `Bearer ${secret}` }
			})
		);
		expect(auth?.projectSlug).toBe('tienda');

		const tokens = (await loadPage(admin)).tokens;
		await runAction(admin, 'revocarToken', { tokenId: tokens[0].id, confirmar: 'si' });
		const ingestRes = await handleIngest({
			db: getDb(d1.db),
			rateLimiter: { limit: () => Promise.resolve({ success: true }) },
			request: new Request('https://avances.astel.mx/api/ingest', {
				method: 'POST',
				headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
				body: '{}'
			}),
			now: Date.now()
		});
		expect(ingestRes.status).toBe(401);
	});

	it('releerRepo con error responde 422, actualizarRepos con GitHub caído 502, y timeout tras 45 s', async () => {
		const admin = await adminUser(d1.db);
		repo.commit({ 'README.md': 'x' });
		await runAction(admin, 'actualizarRepos');
		await runAction(admin, 'conectarRepo', { repoId: '77' });

		const broken: unknown = await runAction(admin, 'releerRepo');
		expect(isActionFailure(broken)).toBe(true);
		if (isActionFailure(broken)) {
			expect(broken.status).toBe(422);
			expect((broken.data as unknown as AdminActionFailure).message).toBe(
				m.admin_github_error_config_missing()
			);
		}

		gh.fail({ path: /^\/app\/installations$/ }, { status: 503 });
		const down: unknown = await runAction(admin, 'actualizarRepos');
		expect(isActionFailure(down) && down.status).toBe(502);

		// Lectura cortada de más de 45 s se muestra como timeout sin escribir en D1 (T120).
		const projectRow = await d1.db
			.prepare("SELECT id FROM projects WHERE slug = 'tienda'")
			.first<{ id: string }>();
		await d1.db.prepare('DELETE FROM github_connections').run();
		const started = new Date(Date.now() - 60_000);
		await seedConnection(d1.db, projectRow!.id, { readStartedAt: started });
		const loaded = await loadPage(admin);
		expect(loaded.github?.connection?.lastError).toEqual({
			code: 'timeout',
			detail: null,
			at: started
		});
	});

	it('conectarRepo sin elegir repo responde 400 pidiendo elegir uno (m2)', async () => {
		const admin = await adminUser(d1.db);
		const empty: unknown = await runAction(admin, 'conectarRepo', {});
		expect(isActionFailure(empty) && empty.status).toBe(400);
		if (isActionFailure(empty)) {
			const failure = empty.data as unknown as AdminActionFailure;
			expect(failure.errors?.repoId).toBe('Elige un repo.');
			expect(failure.errors?.repoId).not.toBe(m.admin_error_repo_not_available());
		}
	});
});
