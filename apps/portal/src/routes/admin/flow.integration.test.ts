// Prueba de flujo completo desde las form actions de `/admin` hasta la vista del invitado (SC-002, T029).
import { isRedirect } from '@sveltejs/kit';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminActionSuccess } from '#lib/server/admin/page.js';
import { adminPageEvent, adminUser, resetAdminTables } from '#lib/server/admin/test-fixtures.js';
import { requireProjectMember } from '#lib/server/auth/guards.js';
import { requestCode, verifyCode } from '#lib/server/auth/login.js';
import { getDb } from '#lib/server/db/index.js';
import {
	avancesYml,
	fakeWithRepo,
	resetGithubTables,
	WEBHOOK_SECRET
} from '#lib/server/github/test-fixtures.js';
import { handleIngest } from '#lib/server/ingest/service.js';
import { loadSummary } from '#lib/server/report.js';
import { fillTestEnv } from '#lib/server/testing/access-fixtures.js';
import { env, flushWaitUntil } from '#lib/server/testing/cloudflare-workers.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import {
	cookieHeaderFrom,
	createLoginHarness,
	formHeaders,
	nextIp
} from '#lib/server/testing/login-helpers.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import { actions as newActions } from './nuevo/+page.server.js';
import type { PageData as StepPageData } from './nuevo/[slug]/$types.js';
import { actions as stepActions, load as stepLoad } from './nuevo/[slug]/+page.server.js';
import { actions as projectActions } from './proyectos/[slug]/+page.server.js';
import { actions as repoActions } from './proyectos/[slug]/repositorio/+page.server.js';

describe('flujo completo desde /admin hasta el invitado (SC-002)', () => {
	let d1: TestD1;
	const mailbox = createMailbox();

	beforeAll(async () => {
		d1 = await createTestD1();
	}, 30_000);

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await flushWaitUntil();
		await resetGithubTables(d1.db);
		await resetAdminTables(d1.db);
		fillTestEnv({ db: d1.db, mailbox });
		mailbox.clear();
		Object.assign(env, {
			GITHUB_APP_CLIENT_ID: '',
			GITHUB_APP_SLUG: '',
			GITHUB_APP_PRIVATE_KEY: '',
			GITHUB_WEBHOOK_SECRET: ''
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('crear cliente y proyecto, invitar, generar token, enviar avance y entrar como invitado', async () => {
		const admin = await adminUser(d1.db);

		// 1. Crear cliente y proyecto desde `/admin/nuevo`
		let createdRedirect: unknown;
		try {
			await newActions.crear(
				adminPageEvent({
					user: admin,
					path: '/admin/nuevo',
					action: 'crear',
					fields: {
						clientMode: 'new',
						clientName: 'Ejemplo S.A.',
						name: 'Tienda en línea',
						slug: 'tienda'
					}
				}) as Parameters<typeof newActions.crear>[0]
			);
		} catch (err) {
			createdRedirect = err;
		}
		expect(isRedirect(createdRedirect) && createdRedirect.status).toBe(303);

		// 2. Invitar a cliente@example.com y generar token desde `/admin/proyectos/tienda`
		const invRes = (await projectActions.invitar(
			adminPageEvent({
				user: admin,
				path: '/admin/proyectos/tienda',
				params: { slug: 'tienda' },
				action: 'invitar',
				fields: { email: 'cliente@example.com' }
			}) as Parameters<typeof projectActions.invitar>[0]
		)) as AdminActionSuccess;
		expect(invRes.ok).toBe(true);
		expect(mailbox.messagesTo('cliente@example.com')).toHaveLength(1);

		const tokRes = (await repoActions.generarToken(
			adminPageEvent({
				user: admin,
				path: '/admin/proyectos/tienda/repositorio',
				params: { slug: 'tienda' },
				action: 'generarToken'
			}) as Parameters<typeof repoActions.generarToken>[0]
		)) as AdminActionSuccess;
		const token = tokRes.reveal?.token ?? '';
		expect(token).toMatch(/^avn_/);

		// 3. Enviar payload válido a `handleIngest` usando el token recién generado
		const ingestPayload = {
			schemaVersion: 1,
			project: 'tienda',
			branch: 'main',
			commit: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
			baseCommit: null,
			sentAt: '2026-12-10T18:00:00Z',
			full: true,
			config: {
				proyecto: 'tienda',
				etapas: [
					{
						nombre: 'Lanzamiento',
						fecha_estimada: '2026-12-20',
						specs: [{ id: '001-catalogo', titulo: 'Catálogo de productos' }]
					}
				],
				pendientes_cliente: []
			},
			specs: [
				{
					id: '001-catalogo',
					files: { spec: true, plan: true, tasks: true },
					tasks: { total: 4, done: 2 },
					items: [
						{ done: true, text: 'Listado', phase: null },
						{ done: true, text: 'Filtros', phase: null },
						{ done: false, text: 'Detalle', phase: null },
						{ done: false, text: 'Búsqueda', phase: null }
					]
				}
			]
		};

		const ingestRes = await handleIngest({
			db: getDb(d1.db),
			rateLimiter: { limit: () => Promise.resolve({ success: true }) },
			request: new Request('https://avances.astel.mx/api/ingest', {
				method: 'POST',
				headers: {
					authorization: `Bearer ${token}`,
					'content-type': 'application/json'
				},
				body: JSON.stringify(ingestPayload)
			}),
			now: Date.parse('2026-12-10T18:00:00Z')
		});
		expect(ingestRes.status).toBe(200);

		// 4. Entrar como el invitado con `createLoginHarness`
		const harness = createLoginHarness(d1.db, mailbox);
		const ip = nextIp();
		const reqResult = await requestCode({
			...harness,
			email: 'cliente@example.com',
			ip,
			headers: formHeaders(ip)
		});
		expect(reqResult.status).toBe('ok');
		await flushWaitUntil();

		const code = mailbox.lastCodeFor('cliente@example.com');
		expect(code).toMatch(/^\d{6}$/);

		const verResult = await verifyCode({
			...harness,
			email: 'cliente@example.com',
			code: code ?? '',
			ip,
			headers: formHeaders(ip)
		});
		expect(verResult.status).toBe('ok');
		if (verResult.status !== 'ok') return;

		const session = await harness.auth.api.getSession({
			headers: new Headers({ cookie: cookieHeaderFrom(verResult.headers) })
		});
		expect(session?.user.email).toBe('cliente@example.com');
		if (!session) return;

		// 5. Comprobar que `requireProjectMember` y `loadProjectView` muestran el avance
		const guestUser = {
			id: session.user.id,
			email: session.user.email,
			isAdmin: Boolean(session.user.isAdmin)
		};
		const access = await requireProjectMember(
			adminPageEvent({ user: guestUser, path: '/p/tienda' }),
			'tienda'
		);
		expect(access.name).toBe('Tienda en línea');

		const view = await loadSummary(
			getDb(d1.db),
			access,
			guestUser,
			new Date('2026-12-10T19:00:00Z')
		);
		expect(view.kind).toBe('ready');
		if (view.kind === 'ready') {
			expect(view.header.progress).toMatchObject({ total: 4, done: 2, percent: 50 });
		}
	});

	it('alta guiada completa con GitHub de prueba (lectura correcta hasta vista del invitado)', async () => {
		const admin = await adminUser(d1.db);
		const { gh, repo } = fakeWithRepo();
		repo.commit(
			{
				'.avances.yml': avancesYml('tienda-en-linea', [{ id: '001-base' }]),
				'specs/001-base/tasks.md': '- [x] Hecha\n- [ ] Pendiente\n'
			},
			{ branch: 'main' }
		);
		Object.assign(env, {
			GITHUB_APP_CLIENT_ID: gh.clientId,
			GITHUB_APP_SLUG: 'avances-prueba',
			GITHUB_APP_PRIVATE_KEY: gh.privateKeyPem,
			GITHUB_WEBHOOK_SECRET: WEBHOOK_SECRET
		});
		vi.stubGlobal('fetch', gh.fetch);

		// Paso 1: crear cliente y proyecto juntos -> 303 a paso 2
		let createdRedirect: unknown;
		try {
			await newActions.crear(
				adminPageEvent({
					user: admin,
					path: '/admin/nuevo',
					action: 'crear',
					fields: {
						clientMode: 'new',
						clientName: 'Café Tres Ríos',
						name: 'Tienda en línea',
						slug: ''
					}
				}) as Parameters<typeof newActions.crear>[0]
			);
		} catch (err) {
			createdRedirect = err;
		}
		expect(isRedirect(createdRedirect) && createdRedirect.status).toBe(303);
		if (!isRedirect(createdRedirect)) return;
		expect(createdRedirect.location).toBe('/admin/nuevo/tienda-en-linea');

		// Paso 2: actualizar lista y conectar -> 303 a paso 3
		await stepActions.actualizarRepos(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/tienda-en-linea',
				params: { slug: 'tienda-en-linea' },
				action: 'actualizarRepos',
				fields: {}
			}) as Parameters<typeof stepActions.actualizarRepos>[0]
		);

		let connectedRedirect: unknown;
		try {
			await stepActions.conectarRepo(
				adminPageEvent({
					user: admin,
					path: '/admin/nuevo/tienda-en-linea',
					params: { slug: 'tienda-en-linea' },
					action: 'conectarRepo',
					fields: { repoId: String(repo.id) }
				}) as Parameters<typeof stepActions.conectarRepo>[0]
			);
		} catch (err) {
			connectedRedirect = err;
		}
		expect(isRedirect(connectedRedirect) && connectedRedirect.status).toBe(303);
		if (!isRedirect(connectedRedirect)) return;
		expect(connectedRedirect.location).toBe('/admin/nuevo/tienda-en-linea?paso=cliente');

		// Paso 3: invitar y entrar como cliente
		const invited = (await stepActions.invitar(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/tienda-en-linea?paso=cliente',
				params: { slug: 'tienda-en-linea' },
				action: 'invitar',
				fields: { email: 'compras@example.com' }
			}) as Parameters<typeof stepActions.invitar>[0]
		)) as AdminActionSuccess;
		expect(invited.ok).toBe(true);

		const harness = createLoginHarness(d1.db, mailbox);
		const ip = nextIp();
		await requestCode({ ...harness, email: 'compras@example.com', ip, headers: formHeaders(ip) });
		await flushWaitUntil();
		const code = mailbox.lastCodeFor('compras@example.com') ?? '';
		const ver = await verifyCode({
			...harness,
			email: 'compras@example.com',
			code,
			ip,
			headers: formHeaders(ip)
		});
		expect(ver.status).toBe('ok');
		if (ver.status !== 'ok') return;
		const session = await harness.auth.api.getSession({
			headers: new Headers({ cookie: cookieHeaderFrom(ver.headers) })
		});
		if (!session) return;
		const guest = {
			id: session.user.id,
			email: session.user.email,
			isAdmin: Boolean(session.user.isAdmin)
		};
		const access = await requireProjectMember(
			adminPageEvent({ user: guest, path: '/p/tienda-en-linea' }),
			'tienda-en-linea'
		);
		const summary = await loadSummary(getDb(d1.db), access, guest, new Date());
		expect(summary.kind).toBe('ready');
		if (summary.kind === 'ready') {
			expect(summary.header.progress).toMatchObject({ total: 2, done: 1, percent: 50 });
		}
	});

	it('alta guiada con archivo faltante en GitHub: queda en paso 2, se corrige, relee y termina', async () => {
		const admin = await adminUser(d1.db);
		const { gh, repo } = fakeWithRepo();
		repo.commit({}, { branch: 'main' }); // Falta .avances.yml
		Object.assign(env, {
			GITHUB_APP_CLIENT_ID: gh.clientId,
			GITHUB_APP_SLUG: 'avances-prueba',
			GITHUB_APP_PRIVATE_KEY: gh.privateKeyPem,
			GITHUB_WEBHOOK_SECRET: WEBHOOK_SECRET
		});
		vi.stubGlobal('fetch', gh.fetch);

		try {
			await newActions.crear(
				adminPageEvent({
					user: admin,
					path: '/admin/nuevo',
					action: 'crear',
					fields: {
						clientMode: 'new',
						clientName: 'Clínica Norte',
						name: 'Portal de citas',
						slug: ''
					}
				}) as Parameters<typeof newActions.crear>[0]
			);
		} catch (err) {
			expect(isRedirect(err)).toBe(true);
		}

		await stepActions.actualizarRepos(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/portal-de-citas',
				params: { slug: 'portal-de-citas' },
				action: 'actualizarRepos',
				fields: {}
			}) as Parameters<typeof stepActions.actualizarRepos>[0]
		);

		// Conectar falla al leer por falta de .avances.yml: no redirige y queda en paso 2
		const connected = (await stepActions.conectarRepo(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/portal-de-citas',
				params: { slug: 'portal-de-citas' },
				action: 'conectarRepo',
				fields: { repoId: String(repo.id) }
			}) as Parameters<typeof stepActions.conectarRepo>[0]
		)) as AdminActionSuccess;
		expect(connected.ok).toBe(true);
		expect(connected.alert).toBe(true);

		const mid = (await stepLoad(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/portal-de-citas',
				params: { slug: 'portal-de-citas' }
			}) as Parameters<typeof stepLoad>[0]
		)) as Omit<StepPageData, 'brand' | 'adminEmail'>;
		expect(mid.step).toBe('repo');
		expect(mid.done.repo).toBe(false);

		// Subir .avances.yml y releer -> avanza a paso 3
		repo.commit(
			{
				'.avances.yml': avancesYml('portal-de-citas', [{ id: '001-citas' }]),
				'specs/001-citas/tasks.md': '- [x] Agendar\n- [x] Cancelar\n'
			},
			{ branch: 'main' }
		);
		const reread = (await stepActions.releerRepo(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/portal-de-citas',
				params: { slug: 'portal-de-citas' },
				action: 'releerRepo',
				fields: {}
			}) as Parameters<typeof stepActions.releerRepo>[0]
		)) as AdminActionSuccess;
		expect(reread.ok).toBe(true);

		const afterReread = (await stepLoad(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/portal-de-citas',
				params: { slug: 'portal-de-citas' }
			}) as Parameters<typeof stepLoad>[0]
		)) as Omit<StepPageData, 'brand' | 'adminEmail'>;
		expect(afterReread.step).toBe('client');
		expect(afterReread.done.repo).toBe(true);
		expect(afterReread.partsCount).toBe(1);
	});
});
