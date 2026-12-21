// Pruebas de `/admin/nuevo/[slug]` (spec 012, T027; contracts/rutas.md "Dentro del alta").
import { isActionFailure, isHttpError, isRedirect } from '@sveltejs/kit';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import { m } from '#lib/paraglide/messages.js';
import type { AdminActionFailure, AdminActionSuccess } from '#lib/server/admin/page.js';
import { createProjectWithClient } from '#lib/server/admin/onboarding.js';
import { adminPageEvent, adminUser, resetAdminTables } from '#lib/server/admin/test-fixtures.js';
import { getDb } from '#lib/server/db/index.js';
import { loadNotificationSettings } from '#lib/server/notifications/settings.js';
import type { FakeGithub, FakeRepo } from '#lib/server/github/fake-github.js';
import {
	avancesYml,
	fakeWithRepo,
	resetGithubTables,
	WEBHOOK_SECRET
} from '#lib/server/github/test-fixtures.js';
import {
	addMember,
	fillTestEnv,
	insertClient,
	insertProject,
	insertUser
} from '#lib/server/testing/access-fixtures.js';
import { env } from '#lib/server/testing/cloudflare-workers.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import type { PageData } from './$types.js';
import { actions, load } from './+page.server.js';
import Page from './+page.svelte';

const brand = { name: 'Underway', hasLogo: false };
type Loaded = Omit<PageData, 'brand' | 'adminEmail'>;

const VALID_TASKS = '- [x] Primera tarea\n- [ ] Segunda tarea\n';

describe('/admin/nuevo/[slug]', () => {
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

	async function configureGithub(
		admin: Awaited<ReturnType<typeof adminUser>>,
		slug: string,
		files?: Record<string, string>
	) {
		({ gh, repo } = fakeWithRepo());
		if (files !== undefined) {
			repo.commit(files, { branch: 'main' });
		}
		Object.assign(env, {
			GITHUB_APP_CLIENT_ID: gh.clientId,
			GITHUB_APP_SLUG: 'avances-prueba',
			GITHUB_APP_PRIVATE_KEY: gh.privateKeyPem,
			GITHUB_WEBHOOK_SECRET: WEBHOOK_SECRET
		});
		vi.stubGlobal('fetch', gh.fetch);
		await actions.actualizarRepos(
			adminPageEvent({
				user: admin,
				path: `/admin/nuevo/${slug}`,
				params: { slug },
				action: 'actualizarRepos',
				fields: {}
			}) as Parameters<typeof actions.actualizarRepos>[0]
		);
	}

	it('paso 2 con App de GitHub: muestra repos, aviso de retomado/dirección ignorada y al conectar limpio redirige a paso 3', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café Tres Ríos' });
		await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda-en-linea',
			name: 'Tienda en línea'
		});
		await configureGithub(admin, 'tienda-en-linea', {
			'.avances.yml': avancesYml('tienda-en-linea', [{ id: '001-base' }]),
			'specs/001-base/tasks.md': VALID_TASKS
		});

		const data = (await load(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/tienda-en-linea?retomado=1&direccion=otra-dir',
				params: { slug: 'tienda-en-linea' }
			}) as Parameters<typeof load>[0]
		)) as Loaded;

		expect(data.step).toBe('repo');
		expect(data.slugFromProjectName).toBe(true);
		expect(data.resumed).toBe(true);
		expect(data.ignoredSlug).toBe('otra-dir');
		expect(data.github?.installUrl).toBe(
			'https://github.com/apps/avances-prueba/installations/new?state=tienda-en-linea'
		);

		const { html, text } = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email },
			form: null
		});
		expect(text).toContain(
			m.admin_onboarding_resumed_ignored_slug({ slug: 'tienda-en-linea', ignored: 'otra-dir' })
		);
		expect(html).toContain('href="/admin/nuevo/tienda-en-linea?paso=nombre"');
		expect(text).toContain(m.admin_onboarding_step1_slug_from_name());
		expect(text).toContain(repo.fullName.split('/')[1]);
		expect(html).toContain('href="/admin/nuevo/tienda-en-linea?paso=cliente"');

		// conectarRepo limpio -> 303 a ?paso=cliente
		let thrown: unknown;
		try {
			await actions.conectarRepo(
				adminPageEvent({
					user: admin,
					path: '/admin/nuevo/tienda-en-linea',
					params: { slug: 'tienda-en-linea' },
					action: 'conectarRepo',
					fields: { repoId: String(repo.id) }
				}) as Parameters<typeof actions.conectarRepo>[0]
			);
		} catch (err) {
			thrown = err;
		}
		expect(isRedirect(thrown) && thrown.status).toBe(303);
		if (isRedirect(thrown)) {
			expect(thrown.location).toBe('/admin/nuevo/tienda-en-linea?paso=cliente');
		}
	});

	it('paso 2 con error de lectura: se queda en paso 2 con RepoStatus (Seguir + Volver a leer) y al corregir avanza', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda-en-linea',
			name: 'Tienda en línea'
		});
		await configureGithub(admin, 'tienda-en-linea', {}); // Sin .avances.yml

		const res = (await actions.conectarRepo(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/tienda-en-linea',
				params: { slug: 'tienda-en-linea' },
				action: 'conectarRepo',
				fields: { repoId: String(repo.id) }
			}) as Parameters<typeof actions.conectarRepo>[0]
		)) as AdminActionSuccess;
		expect(res.ok).toBe(true);
		expect(res.alert).toBe(true);

		const data = (await load(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/tienda-en-linea',
				params: { slug: 'tienda-en-linea' }
			}) as Parameters<typeof load>[0]
		)) as Loaded;
		expect(data.step).toBe('repo');
		expect(data.done.repo).toBe(false);

		const { html, text } = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email },
			form: res
		});
		expect(text).toContain(repo.fullName);
		expect(text).toContain('proyecto: tienda-en-linea');
		expect(html).toContain('href="/admin/nuevo/tienda-en-linea?paso=cliente"');
		expect(text).toContain(m.admin_onboarding_next_step());
		expect(html).toContain('action="?/releerRepo"');

		// Corregir el archivo en GitHub y releer -> paso 2 queda hecho y pasa a paso 3
		repo.commit(
			{
				'.avances.yml': avancesYml('tienda-en-linea', [{ id: '001-base' }]),
				'specs/001-base/tasks.md': VALID_TASKS
			},
			{ branch: 'main' }
		);
		const reread = (await actions.releerRepo(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/tienda-en-linea',
				params: { slug: 'tienda-en-linea' },
				action: 'releerRepo',
				fields: {}
			}) as Parameters<typeof actions.releerRepo>[0]
		)) as AdminActionSuccess;
		expect(reread.ok).toBe(true);

		const after = (await load(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/tienda-en-linea',
				params: { slug: 'tienda-en-linea' }
			}) as Parameters<typeof load>[0]
		)) as Loaded;
		expect(after.done.repo).toBe(true);
		expect(after.step).toBe('client');
	});

	it('sin App de GitHub muestra llaves de envío, revela la llave una sola vez en paso 2 y luego avanza a paso 3', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		await insertProject(d1.db, {
			clientId: client.id,
			slug: 'mi-proyecto',
			name: 'Tienda en línea'
		});

		const before = (await load(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/mi-proyecto',
				params: { slug: 'mi-proyecto' }
			}) as Parameters<typeof load>[0]
		)) as Loaded;
		expect(before.github).toBeNull();
		expect(before.step).toBe('repo');
		expect(before.slugFromProjectName).toBe(false);

		const viewBefore = renderHtml(Page, {
			data: { ...before, brand, adminEmail: admin.email },
			form: null
		});
		expect(viewBefore.text).not.toContain(m.admin_onboarding_step1_slug_from_name());
		expect(viewBefore.html).toContain('action="?/generarToken"');
		expect(viewBefore.html).not.toContain('action="?/revocarToken"');

		// Generar llave: la respuesta revela la llave y mantiene el paso 2 para poder copiarla
		const generated = (await actions.generarToken(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/mi-proyecto',
				params: { slug: 'mi-proyecto' },
				action: 'generarToken',
				fields: {}
			}) as Parameters<typeof actions.generarToken>[0]
		)) as AdminActionSuccess;
		expect(generated.ok).toBe(true);
		const rawToken = generated.reveal?.token ?? '';
		expect(rawToken).toMatch(/^avn_/);

		const after = (await load(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/mi-proyecto',
				params: { slug: 'mi-proyecto' }
			}) as Parameters<typeof load>[0]
		)) as Loaded;
		expect(after.done.repo).toBe(true);
		expect(after.step).toBe('client');

		// Con `form = generated` sigue mostrando la llave una vez y el botón «Seguir»
		const withReveal = renderHtml(Page, {
			data: { ...after, brand, adminEmail: admin.email },
			form: generated
		});
		expect(withReveal.html).toContain(rawToken);
		expect(withReveal.html).toContain('href="/admin/nuevo/mi-proyecto?paso=cliente"');

		// En GET limpio (form = null) ya no aparece la llave y cae en paso 3
		const cleanGet = renderHtml(Page, {
			data: { ...after, brand, adminEmail: admin.email },
			form: null
		});
		expect(cleanGet.html).not.toContain(rawToken);
		expect(cleanGet.html).toContain('action="?/invitar"');
	});

	it('paso 3 e invitar: muestra Hacerlo después al proyecto y al invitar muestra el final con pendientes', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});

		// Saltando el paso 2 (?paso=cliente)
		const step3 = (await load(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/tienda?paso=cliente',
				params: { slug: 'tienda' }
			}) as Parameters<typeof load>[0]
		)) as Loaded;
		expect(step3.step).toBe('client');
		const step3View = renderHtml(Page, {
			data: { ...step3, brand, adminEmail: admin.email },
			form: null
		});
		expect(step3View.html).toContain('href="/admin/proyectos/tienda"');
		expect(step3View.text).toContain(m.admin_onboarding_do_later());

		// Invitar al cliente -> muestra pantalla final «Tu proyecto está listo» + pendiente de repo
		const invited = (await actions.invitar(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/tienda?paso=cliente',
				params: { slug: 'tienda' },
				action: 'invitar',
				fields: { email: 'compras@example.com' }
			}) as Parameters<typeof actions.invitar>[0]
		)) as AdminActionSuccess;
		expect(invited.ok).toBe(true);

		const after = (await load(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/tienda?paso=cliente',
				params: { slug: 'tienda' }
			}) as Parameters<typeof load>[0]
		)) as Loaded;
		const doneView = renderHtml(Page, {
			data: { ...after, brand, adminEmail: admin.email },
			form: invited
		});
		expect(doneView.text).toContain(m.admin_onboarding_done_title());
		expect(doneView.text).toContain('compras@example.com');
		expect(doneView.text).toContain(m.admin_onboarding_step2_missing());
		expect(doneView.html).toContain('href="/admin/proyectos/tienda"');
		expect(doneView.html).toContain('href="/p/tienda"');
	});

	it('corregir (?paso=nombre): cambia dirección libre y redirige, rechaza ocupada con sugerencia y rechaza ya fija', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda-en-linea',
			name: 'Tienda en línea'
		});
		await insertProject(d1.db, {
			clientId: client.id,
			slug: 'ocupada',
			name: 'Otro proyecto'
		});

		const editData = (await load(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/tienda-en-linea?paso=nombre',
				params: { slug: 'tienda-en-linea' }
			}) as Parameters<typeof load>[0]
		)) as Loaded;
		expect(editData.step).toBe('name');
		const editView = renderHtml(Page, {
			data: { ...editData, brand, adminEmail: admin.email },
			form: null
		});
		expect(editView.html).toContain('action="?/corregir"');
		expect(editView.html).toContain('value="tienda-en-linea"');
		expect(editView.text).toContain(m.admin_onboarding_step1_save_submit());

		// Dirección ocupada -> 409 en campo slug con sugerencia y conserva nombre escrito
		const taken: unknown = await actions.corregir(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/tienda-en-linea?paso=nombre',
				params: { slug: 'tienda-en-linea' },
				action: 'corregir',
				fields: { name: 'Tienda nueva', slug: 'ocupada' }
			}) as Parameters<typeof actions.corregir>[0]
		);
		expect(isActionFailure(taken) && taken.status).toBe(409);
		if (isActionFailure(taken)) {
			const f = taken.data as unknown as AdminActionFailure;
			expect(f.errors?.slug).toBe(m.admin_error_slug_taken({ suggestion: 'ocupada-2' }));
			expect(f.values).toEqual({ name: 'Tienda nueva', slug: 'ocupada' });
		}

		// Dirección libre -> actualiza nombre y dirección y redirige 303 a la dirección nueva
		const originalRow = await d1.db
			.prepare('SELECT id FROM projects WHERE slug = ?')
			.bind('tienda-en-linea')
			.first<{ id: string }>();
		if (!originalRow) throw new Error('expected tienda-en-linea row');

		let thrown: unknown;
		try {
			await actions.corregir(
				adminPageEvent({
					user: admin,
					path: '/admin/nuevo/tienda-en-linea?paso=nombre',
					params: { slug: 'tienda-en-linea' },
					action: 'corregir',
					fields: { projectId: originalRow.id, name: 'Tienda nueva', slug: 'tienda-nueva' }
				}) as Parameters<typeof actions.corregir>[0]
			);
		} catch (err) {
			thrown = err;
		}
		expect(isRedirect(thrown) && thrown.status).toBe(303);
		if (isRedirect(thrown)) {
			expect(thrown.location).toBe('/admin/nuevo/tienda-nueva');
		}

		// m1: doble clic a la dirección vieja con el mismo projectId -> redirige 303 a la nueva
		let duplicateRedirect: unknown;
		try {
			await actions.corregir(
				adminPageEvent({
					user: admin,
					path: '/admin/nuevo/tienda-en-linea?paso=nombre',
					params: { slug: 'tienda-en-linea' },
					action: 'corregir',
					fields: { projectId: originalRow.id, name: 'Tienda nueva', slug: 'tienda-nueva' }
				}) as Parameters<typeof actions.corregir>[0]
			);
		} catch (err) {
			duplicateRedirect = err;
		}
		expect(isRedirect(duplicateRedirect) && duplicateRedirect.status).toBe(303);
		if (isRedirect(duplicateRedirect)) {
			expect(duplicateRedirect.location).toBe('/admin/nuevo/tienda-nueva');
		}

		// Sin projectId o apuntando a otro proyecto -> sigue respondiendo 404 (no adivina)
		const wrongProject: unknown = await actions.corregir(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/tienda-en-linea?paso=nombre',
				params: { slug: 'tienda-en-linea' },
				action: 'corregir',
				fields: { projectId: originalRow.id, name: 'Otro proyecto', slug: 'ocupada' }
			}) as Parameters<typeof actions.corregir>[0]
		);
		expect(isActionFailure(wrongProject) && wrongProject.status).toBe(404);

		// Ya fija (una persona tiene acceso) -> 409 slug_locked sin cambiar dirección
		const row = await d1.db
			.prepare('SELECT id FROM projects WHERE slug = ?')
			.bind('tienda-nueva')
			.first<{ id: string }>();
		if (!row) throw new Error('expected tienda-nueva row');
		const member = await insertUser(d1.db, { email: 'persona@example.com' });
		await addMember(d1.db, row.id, member.id);

		const locked: unknown = await actions.corregir(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/tienda-nueva?paso=nombre',
				params: { slug: 'tienda-nueva' },
				action: 'corregir',
				fields: { name: 'Tienda nueva', slug: 'otra-libre' }
			}) as Parameters<typeof actions.corregir>[0]
		);
		expect(isActionFailure(locked) && locked.status).toBe(409);
		if (isActionFailure(locked)) {
			const f = locked.data as unknown as AdminActionFailure;
			expect(f.errors?.slug).toBe(m.admin_error_slug_locked());
		}
	});

	it('proyecto inexistente y no-admin responden 404 (no-admin sin consultar D1)', async () => {
		const admin = await adminUser(d1.db);
		let missingErr: unknown;
		try {
			await load(
				adminPageEvent({
					user: admin,
					path: '/admin/nuevo/no-existe',
					params: { slug: 'no-existe' }
				}) as Parameters<typeof load>[0]
			);
		} catch (err) {
			missingErr = err;
		}
		expect(isHttpError(missingErr) && missingErr.status).toBe(404);

		const viewer = await insertUser(d1.db, { email: 'cliente@example.com' });
		const calls: string[] = [];
		const spyDb = new Proxy(d1.db, {
			get(target, prop, receiver) {
				calls.push(String(prop));
				return Reflect.get(target, prop, receiver) as unknown;
			}
		});
		fillTestEnv({ db: spyDb, mailbox });

		let viewerErr: unknown;
		try {
			await load(
				adminPageEvent({
					user: viewer,
					path: '/admin/nuevo/tienda',
					params: { slug: 'tienda' }
				}) as Parameters<typeof load>[0]
			);
		} catch (err) {
			viewerErr = err;
		}
		expect(isHttpError(viewerErr) && viewerErr.status).toBe(404);
		expect(calls).toEqual([]);
	});

	it('muestra errores generales sin campo en los tres pasos y en Invitar a alguien más (I1)', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda-errores',
			name: 'Tienda errores'
		});
		await configureGithub(admin, 'tienda-errores', {});

		const base = (await load(
			adminPageEvent({
				user: admin,
				path: '/admin/nuevo/tienda-errores',
				params: { slug: 'tienda-errores' }
			}) as Parameters<typeof load>[0]
		)) as Loaded;
		const fullData = { ...base, brand, adminEmail: admin.email };

		// Paso 1 (corregir): error 500 sin errors de campo
		const step1Fail: AdminActionFailure = {
			action: 'corregir',
			ok: false,
			message: m.admin_error_internal_error()
		};
		const view1 = renderHtml(Page, { data: { ...fullData, step: 'name' }, form: step1Fail });
		expect(view1.text).toContain(m.admin_error_internal_error());

		// Paso 2 (conectarRepo y releerRepo): error 500 sin errors de campo
		const connectFail: AdminActionFailure = {
			action: 'conectarRepo',
			ok: false,
			message: m.admin_error_internal_error()
		};
		const view2Connect = renderHtml(Page, {
			data: { ...fullData, step: 'repo' },
			form: connectFail
		});
		expect(view2Connect.text).toContain(m.admin_error_internal_error());

		const rereadFail: AdminActionFailure = {
			action: 'releerRepo',
			ok: false,
			message: m.admin_error_internal_error()
		};
		const view2Reread = renderHtml(Page, {
			data: { ...fullData, step: 'repo' },
			form: rereadFail
		});
		expect(view2Reread.text).toContain(m.admin_error_internal_error());

		// Paso 3 (invitar): error 429 sin errors de campo
		const rateLimitMessage = m.admin_error_invite_admin_limit({ time: '15:00' });
		const invite429: AdminActionFailure = {
			action: 'invitar',
			ok: false,
			message: rateLimitMessage
		};
		const view3 = renderHtml(Page, {
			data: { ...fullData, step: 'client' },
			form: invite429
		});
		expect(view3.text).toContain(rateLimitMessage);

		// Paso final ("Invitar a alguien más"): error 429 visible con el desplegable abierto
		const viewDone = renderHtml(Page, {
			data: {
				...fullData,
				step: 'done',
				done: { name: true, repo: true, client: true },
				members: [{ email: 'primero@example.com', verified: false, isAdmin: false }]
			},
			form: invite429
		});
		expect(viewDone.text).toContain(m.admin_onboarding_done_title());
		expect(viewDone.text).toContain(rateLimitMessage);
		expect(viewDone.html).toMatch(/<details class="disclosure" open(?:="")?>/);
	});

	it('paso 3: casilla marcada por defecto, desmarcada apaga, resumen final muestra el estado y Hacerlo después no cambia nada (T022)', async () => {
		const db = getDb(d1.db);
		const admin = await adminUser(d1.db);
		const created = await createProjectWithClient(
			{ db, now: () => new Date('2026-12-19T18:00:00Z') },
			{ client: { newName: 'Café Tres Ríos' }, name: 'Tienda en línea', changedBy: admin.id }
		);

		// Paso 3: la casilla viene marcada por defecto (sin style en línea).
		const step3Data = (await load(
			adminPageEvent({
				user: admin,
				path: `/admin/nuevo/${created.slug}?paso=cliente`,
				params: { slug: created.slug }
			}) as Parameters<typeof load>[0]
		)) as Loaded;
		expect(step3Data.notificationsEnabled).toBe(true);
		const step3View = renderHtml(Page, {
			data: { ...step3Data, brand, adminEmail: admin.email },
			form: null
		});
		expect(step3View.text).toContain(m.admin_onboarding_emails_label());
		expect(step3View.text).toContain(m.admin_onboarding_emails_help());
		expect(step3View.html).toMatch(/name="mandarCorreos"[^>]*checked/);
		expect(step3View.html).not.toContain('style=');

		// «Hacerlo después» es solo un enlace GET al proyecto y deja los correos encendidos.
		expect(step3View.html).toContain(`href="/admin/proyectos/${created.slug}"`);
		expect((await loadNotificationSettings(db, step3Data.project.id)).enabled).toBe(true);

		// Enviar paso 3 con la casilla DESMARCADA apaga los correos y el resumen dice "apagados".
		const invitedOff = (await actions.invitar(
			adminPageEvent({
				user: admin,
				path: `/admin/nuevo/${created.slug}?paso=cliente`,
				params: { slug: created.slug },
				action: 'invitar',
				fields: { email: 'cliente@example.com', correosPresente: '1' }
			}) as Parameters<typeof actions.invitar>[0]
		)) as AdminActionSuccess;
		expect(invitedOff.ok).toBe(true);
		expect((await loadNotificationSettings(db, step3Data.project.id)).enabled).toBe(false);

		const doneOffData = (await load(
			adminPageEvent({
				user: admin,
				path: `/admin/nuevo/${created.slug}`,
				params: { slug: created.slug }
			}) as Parameters<typeof load>[0]
		)) as Loaded;
		const doneOffView = renderHtml(Page, {
			data: { ...doneOffData, brand, adminEmail: admin.email },
			form: invitedOff
		});
		expect(doneOffView.text).toContain(m.admin_onboarding_emails_summary_off());

		// Segundo proyecto: enviar paso 3 con la casilla MARCADA los deja encendidos y dice "encendidos".
		const created2 = await createProjectWithClient(
			{ db, now: () => new Date('2026-12-19T18:00:00Z') },
			{ client: { slug: 'cafe-tres-rios' }, name: 'Portal citas', changedBy: admin.id }
		);
		const invitedOn = (await actions.invitar(
			adminPageEvent({
				user: admin,
				path: `/admin/nuevo/${created2.slug}?paso=cliente`,
				params: { slug: created2.slug },
				action: 'invitar',
				fields: { email: 'cliente2@example.com', correosPresente: '1', mandarCorreos: '1' }
			}) as Parameters<typeof actions.invitar>[0]
		)) as AdminActionSuccess;
		expect(invitedOn.ok).toBe(true);

		const doneOnData = (await load(
			adminPageEvent({
				user: admin,
				path: `/admin/nuevo/${created2.slug}`,
				params: { slug: created2.slug }
			}) as Parameters<typeof load>[0]
		)) as Loaded;
		expect(doneOnData.notificationsEnabled).toBe(true);
		const doneOnView = renderHtml(Page, {
			data: { ...doneOnData, brand, adminEmail: admin.email },
			form: invitedOn
		});
		expect(doneOnView.text).toContain(m.admin_onboarding_emails_summary_on());
	});

	it('T2-3: si la invitación falla en el paso 3 con la casilla desmarcada, la casilla sigue desmarcada sin tocar D1', async () => {
		const db = getDb(d1.db);
		const admin = await adminUser(d1.db);
		const created = await createProjectWithClient(
			{ db, now: () => new Date('2026-12-19T18:00:00Z') },
			{ client: { newName: 'Café Tres Ríos' }, name: 'Tienda fallo', changedBy: admin.id }
		);

		const step3Data = (await load(
			adminPageEvent({
				user: admin,
				path: `/admin/nuevo/${created.slug}?paso=cliente`,
				params: { slug: created.slug }
			}) as Parameters<typeof load>[0]
		)) as Loaded;
		expect(step3Data.notificationsEnabled).toBe(true);

		// Desmarca la casilla (no envía mandarCorreos) y escribe un correo inválido.
		const bad: unknown = await actions.invitar(
			adminPageEvent({
				user: admin,
				path: `/admin/nuevo/${created.slug}?paso=cliente`,
				params: { slug: created.slug },
				action: 'invitar',
				fields: { email: 'no-es-correo', correosPresente: '1' }
			}) as Parameters<typeof actions.invitar>[0]
		);
		expect(isActionFailure(bad) && bad.status).toBe(400);
		if (!isActionFailure(bad)) throw new Error('expected ActionFailure');

		const failure = bad.data as unknown as AdminActionFailure;
		expect(failure.values).toEqual({ email: 'no-es-correo', mandarCorreos: '0' });
		// D1 no se modifica cuando falla la invitación.
		expect((await loadNotificationSettings(db, step3Data.project.id)).enabled).toBe(true);

		// Al volver a pintar el paso 3 con el fallo, la casilla aparece DESMARCADA.
		const rendered = renderHtml(Page, {
			data: { ...step3Data, brand, adminEmail: admin.email },
			form: failure
		});
		expect(rendered.html).toContain('value="no-es-correo"');
		expect(rendered.html).toContain('name="mandarCorreos"');
		expect(rendered.html).not.toMatch(/name="mandarCorreos"[^>]*checked/);
	});
});
