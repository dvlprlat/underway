// Pruebas de integración de `/admin/proyectos/[slug]` (Resumen, spec 012 T020; inventario filas 7, 11, 16, 24).
import { isActionFailure, isHttpError, isRedirect } from '@sveltejs/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import { m } from '#lib/paraglide/messages.js';
import type { AdminActionFailure, AdminActionSuccess } from '#lib/server/admin/page.js';
import {
	adminPageEvent,
	adminUser,
	countAllRows,
	resetAdminTables,
	viewerUser
} from '#lib/server/admin/test-fixtures.js';
import { resetGithubTables, seedConnection } from '#lib/server/github/test-fixtures.js';
import { sampleConfig, setProjectConfig, setSpecState } from '#lib/server/project-view-fixtures.js';
import {
	addMember,
	fillTestEnv,
	insertClient,
	insertProject,
	insertUser,
	TEST_ORIGIN
} from '#lib/server/testing/access-fixtures.js';
import { env } from '#lib/server/testing/cloudflare-workers.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import type { PageData } from './$types.js';
import { actions, load } from './+page.server.js';
import Page from './+page.svelte';

const brand = { name: 'Underway', hasLogo: false };
type Loaded = Omit<PageData, 'brand' | 'adminEmail'>;

describe('/admin/proyectos/[slug] · Resumen', () => {
	let d1: TestD1;
	const mailbox = createMailbox();

	beforeAll(async () => {
		d1 = await createTestD1();
	});

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await resetGithubTables(d1.db);
		await resetAdminTables(d1.db);
		await d1.db.exec('DELETE FROM rate_limit');
		fillTestEnv({ db: d1.db, mailbox });
		mailbox.clear();
	});

	const loadPage = async (admin: Awaited<ReturnType<typeof adminUser>>, slug: string) =>
		(await load(
			adminPageEvent({
				user: admin,
				path: `/admin/proyectos/${slug}`,
				params: { slug }
			}) as Parameters<typeof load>[0]
		)) as Loaded;

	it('load como viewer responde 404 sin consultar la base de datos', async () => {
		const viewer = await viewerUser(d1.db);
		const admin = await adminUser(d1.db);
		const calls: string[] = [];
		const originalDb = env.DB;
		env.DB = new Proxy(d1.db, {
			get(target, prop) {
				const value = Reflect.get(target, prop) as unknown;
				if (typeof value !== 'function') return value;
				return (...args: unknown[]) => {
					calls.push(String(prop));
					return (value as (...a: unknown[]) => unknown).apply(target, args);
				};
			}
		});
		try {
			await expect(
				load(
					adminPageEvent({
						user: viewer,
						path: '/admin/proyectos/demo',
						params: { slug: 'demo' }
					}) as Parameters<typeof load>[0]
				)
			).rejects.toSatisfy(
				(err: unknown) => isHttpError(err) && err.status === 404 && err.body.message === 'Not found'
			);
			expect(calls).toEqual([]);

			// Comprueba que el proxy sí registra consultas cuando `load` llega a D1.
			await expect(loadPage(admin, 'demo')).rejects.toSatisfy(
				(err: unknown) => isHttpError(err) && err.status === 404
			);
			expect(calls).toContain('prepare');
		} finally {
			env.DB = originalDb;
		}
	});

	it('load sin sesión redirige 303 a /login recordando la ruta', async () => {
		await expect(
			load(
				adminPageEvent({
					user: null,
					path: '/admin/proyectos/demo',
					params: { slug: 'demo' }
				}) as Parameters<typeof load>[0]
			)
		).rejects.toSatisfy(
			(err: unknown) =>
				isRedirect(err) &&
				err.status === 303 &&
				err.location === '/login?redirectTo=%2Fadmin%2Fproyectos%2Fdemo'
		);
	});

	it('load con proyecto inexistente y con slug inválido responde 404', async () => {
		const admin = await adminUser(d1.db);
		for (const slug of ['no-existe', 'SLUG_INVALIDO!!']) {
			await expect(loadPage(admin, slug)).rejects.toSatisfy(
				(err: unknown) => isHttpError(err) && err.status === 404
			);
		}
	});

	it('proyecto vacío muestra los avisos «Falta conectar el repo» y «Falta invitar al cliente»', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café Tres Ríos' });
		await insertProject(d1.db, { clientId: client.id, slug: 'tienda', name: 'Tienda en línea' });

		const data = await loadPage(admin, 'tienda');
		expect(data.notices.map((n) => n.kind)).toEqual(['no_source', 'no_people']);
		expect(data.overview.kind).toBe('empty');

		const { html, text } = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email },
			form: null
		});
		expect(text).toContain(m.admin_notice_no_source_title());
		expect(text).toContain(m.admin_notice_no_people_title());
		expect(text).toContain(m.admin_summary_empty_body());
		expect(html).toContain('href="/admin/proyectos/tienda/repositorio"');
		expect(html).toContain('href="/admin/proyectos/tienda/personas"');
		expect(html).not.toContain('style=');
	});

	it('proyecto con avance, repo con error y cliente sin entrar hace >3 días muestra todos los avisos', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café Tres Ríos' });
		const proj = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda en línea'
		});
		const at = new Date('2026-12-19T18:00:00Z');
		await setProjectConfig(d1.db, proj.id, sampleConfig('tienda'), at);
		await setSpecState(d1.db, proj.id, {
			specId: '001-base',
			status: 'in_progress',
			total: 10,
			done: 5,
			updatedAt: at
		});
		await seedConnection(d1.db, proj.id, {
			lastErrorCode: 'coverage_missing',
			lastErrorAt: at
		});
		const guest = await insertUser(d1.db, { email: 'compras@example.com' });
		await addMember(d1.db, proj.id, guest.id);
		await d1.db
			.prepare('UPDATE project_members SET created_at = ? WHERE user_id = ?')
			.bind(Date.now() - 6 * 86_400_000, guest.id)
			.run();

		const data = await loadPage(admin, 'tienda');
		expect(data.notices.map((n) => n.kind)).toEqual(['read_failed', 'not_entered']);

		const { html, text } = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email },
			form: null
		});
		expect(text).toContain(m.admin_notice_read_failed_title());
		expect(text).toContain(m.admin_notice_not_entered_title());
		// Con una sola persona sin entrar, el aviso ofrece «Volver a invitar» ahí mismo.
		expect(html).toContain('action="?/reenviarInvitacion"');
		expect(text).toContain(m.admin_invite_resend_button());
		expect(text).toContain('Avance: 50%, 5 de 10 tareas');
		expect(text).toContain('acme/tienda');
		expect(text).toContain('compras@example.com');
		expect(html).not.toContain('style=');

		// Con varias personas sin entrar, el aviso enlaza a Personas en lugar de reenviar a una sola.
		const second = await insertUser(d1.db, { email: 'otra@example.com' });
		await addMember(d1.db, proj.id, second.id);
		const multi = await loadPage(admin, 'tienda');
		const multiView = renderHtml(Page, {
			data: { ...multi, brand, adminEmail: admin.email },
			form: null
		});
		expect(multiView.html).not.toContain('action="?/reenviarInvitacion"');
		expect(multiView.text).toContain(m.admin_notice_not_entered_action_many());
	});

	it('proyecto de más de 12 partes condensa la lista y enlaza a /p/[slug]/etapas', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		const proj = await insertProject(d1.db, { clientId: client.id, slug: 'largo', name: 'Largo' });
		const at = new Date('2026-12-19T18:00:00Z');
		await setProjectConfig(
			d1.db,
			proj.id,
			{
				proyecto: 'largo',
				etapas: [
					{
						nombre: 'E1',
						specs: Array.from({ length: 14 }, (_, i) => ({
							id: `${String(i + 1).padStart(3, '0')}-p`,
							titulo: `Parte ${i + 1}`
						}))
					}
				]
			},
			at
		);
		await setSpecState(d1.db, proj.id, {
			specId: '001-p',
			status: 'done',
			total: 4,
			done: 4,
			updatedAt: at
		});
		await setSpecState(d1.db, proj.id, {
			specId: '002-p',
			status: 'in_progress',
			total: 6,
			done: 3,
			updatedAt: at
		});

		const data = await loadPage(admin, 'largo');
		const { html, text } = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email },
			form: null
		});
		expect(text).toContain('Parte 2');
		expect(text).not.toContain('Parte 1 ');
		expect(text).toContain('Ver las 14 partes');
		expect(html).toContain('href="/p/largo/etapas"');
	});

	it('invitar: cuenta nueva, miembro existente, correo inválido y fallo de correo (alert=true)', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
		await insertProject(d1.db, { clientId: client.id, slug: 'tienda', name: 'Tienda' });

		const first = (await actions.invitar(
			adminPageEvent({
				user: admin,
				path: '/admin/proyectos/tienda',
				params: { slug: 'tienda' },
				action: 'invitar',
				fields: { email: '  Ana@Empresa.com ' }
			}) as Parameters<typeof actions.invitar>[0]
		)) as AdminActionSuccess;
		expect(first.ok).toBe(true);
		expect(first.alert).toBe(false);
		expect(mailbox.messagesTo('ana@empresa.com')).toHaveLength(1);

		const second = (await actions.invitar(
			adminPageEvent({
				user: admin,
				path: '/admin/proyectos/tienda',
				params: { slug: 'tienda' },
				action: 'invitar',
				fields: { email: 'ana@empresa.com' }
			}) as Parameters<typeof actions.invitar>[0]
		)) as AdminActionSuccess;
		expect(second).toEqual({
			action: 'invitar',
			ok: true,
			message: m.admin_invite_already_member({ email: 'ana@empresa.com' })
		});
		expect(mailbox.messagesTo('ana@empresa.com')).toHaveLength(1);

		const invalid: unknown = await actions.invitar(
			adminPageEvent({
				user: admin,
				path: '/admin/proyectos/tienda',
				params: { slug: 'tienda' },
				action: 'invitar',
				fields: { email: 'no-es-correo' }
			}) as Parameters<typeof actions.invitar>[0]
		);
		expect(isActionFailure(invalid)).toBe(true);
		if (isActionFailure(invalid)) {
			const data = invalid.data as unknown as AdminActionFailure;
			expect(invalid.status).toBe(400);
			expect(data.errors?.email).toBe(m.admin_error_invalid_email());
			expect(data.values).toEqual({ email: 'no-es-correo' });
		}

		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		mailbox.failing = true;
		try {
			const res = (await actions.invitar(
				adminPageEvent({
					user: admin,
					path: '/admin/proyectos/tienda',
					params: { slug: 'tienda' },
					action: 'invitar',
					fields: { email: 'sin-aviso@empresa.com' }
				}) as Parameters<typeof actions.invitar>[0]
			)) as AdminActionSuccess;
			expect(res.ok).toBe(true);
			expect(res.alert).toBe(true);
			expect(res.message).toContain(TEST_ORIGIN);
		} finally {
			mailbox.failing = false;
			errorSpy.mockRestore();
		}
	});

	it('invitar: 30 correos por hora; al pasarse no agrega ni envía, y un correo fallido no cuenta (FR-031)', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
		await insertProject(d1.db, { clientId: client.id, slug: 'tienda', name: 'Tienda' });
		const invite = (email: string) =>
			actions.invitar(
				adminPageEvent({
					user: admin,
					path: '/admin/proyectos/tienda',
					params: { slug: 'tienda' },
					fields: { email }
				}) as Parameters<typeof actions.invitar>[0]
			);

		const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		mailbox.failing = true;
		await expect(invite('fallido@example.com')).resolves.toMatchObject({ ok: true, alert: true });
		mailbox.failing = false;
		errSpy.mockRestore();

		for (let i = 0; i < 30; i += 1) {
			await expect(invite(`p${i}@example.com`)).resolves.toMatchObject({ ok: true });
			if (i === 0) await expect(invite('p0@example.com')).resolves.toMatchObject({ ok: true });
		}
		expect(mailbox.messages).toHaveLength(30);
		const before = await countAllRows(d1.db);

		const blocked: unknown = await invite('p30@example.com');
		expect(isActionFailure(blocked)).toBe(true);
		if (isActionFailure(blocked)) {
			expect(blocked.status).toBe(429);
			const data = blocked.data as unknown as AdminActionFailure;
			expect(data.message).toMatch(
				/^Llegaste a 30 invitaciones en una hora\. Podrás enviar más a las \d{2}:\d{2}\.$/
			);
			expect(data.values).toEqual({ email: 'p30@example.com' });
		}
		expect(await countAllRows(d1.db)).toEqual(before);
	});
});
