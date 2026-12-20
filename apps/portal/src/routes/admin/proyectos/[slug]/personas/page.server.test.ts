// Pruebas de `/admin/proyectos/[slug]/personas` (spec 012, T016; inventario filas 10 a 12).
import { isActionFailure, isHttpError } from '@sveltejs/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import { m } from '#lib/paraglide/messages.js';
import type {
	AdminActionConfirm,
	AdminActionFailure,
	AdminActionSuccess
} from '#lib/server/admin/page.js';
import {
	adminPageEvent,
	adminUser,
	countAllRows,
	resetAdminTables
} from '#lib/server/admin/test-fixtures.js';
import {
	addMember,
	fillTestEnv,
	insertClient,
	insertProject,
	insertUser
} from '#lib/server/testing/access-fixtures.js';
import { inviteAdminRateKey, INVITE_ADMIN } from '#lib/server/auth/rate-limit.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import type { PageData } from './$types.js';
import { actions, load } from './+page.server.js';
import Page from './+page.svelte';

const brand = { name: 'Underway', hasLogo: false };
type Loaded = Omit<PageData, 'brand' | 'adminEmail'>;

describe('/admin/proyectos/[slug]/personas', () => {
	let d1: TestD1;
	const mailbox = createMailbox();

	beforeAll(async () => {
		d1 = await createTestD1();
	});

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await resetAdminTables(d1.db);
		await d1.db.exec('DELETE FROM rate_limit');
		fillTestEnv({ db: d1.db, mailbox });
		mailbox.clear();
	});

	it('load devuelve proyecto y lista de personas (si entraron, desde cuándo y si son admin)', async () => {
		const admin = await adminUser(d1.db, 'admin@example.com');
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café Tres Ríos' });
		const proj = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda en línea'
		});
		const pending = await insertUser(d1.db, { email: 'compras@example.com' });
		const entered = await insertUser(d1.db, { email: 'direccion@example.com' });
		await d1.db.prepare('UPDATE user SET email_verified = 1 WHERE id = ?').bind(entered.id).run();
		await addMember(d1.db, proj.id, pending.id);
		await addMember(d1.db, proj.id, entered.id);
		await addMember(d1.db, proj.id, admin.id);

		const data = (await load(
			adminPageEvent({
				user: admin,
				path: '/admin/proyectos/tienda/personas',
				params: { slug: 'tienda' }
			}) as Parameters<typeof load>[0]
		)) as Loaded;

		expect(data.project.name).toBe('Tienda en línea');
		expect(data.members.map((member) => member.email)).toEqual([
			'admin@example.com',
			'compras@example.com',
			'direccion@example.com'
		]);

		const { html, text } = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email },
			form: null
		});
		expect(text).toContain('Tienen acceso');
		expect(text).toContain('compras@example.com');
		expect(text).toContain('Aún no entra.');
		expect(text).toContain('direccion@example.com');
		expect(text).toContain('Ya entró.');
		expect(text).toContain('admin@example.com');
		expect(text).toContain(m.admin_people_badge_admin());
		expect(html).toContain('aria-current="page"');
		expect(html).not.toContain('style=');
	});

	it('load con proyecto inexistente o slug inválido responde 404', async () => {
		const admin = await adminUser(d1.db);
		for (const slug of ['no-existe', 'MALO!!']) {
			await expect(
				load(
					adminPageEvent({
						user: admin,
						path: `/admin/proyectos/${slug}/personas`,
						params: { slug }
					}) as Parameters<typeof load>[0]
				)
			).rejects.toSatisfy((err: unknown) => isHttpError(err) && err.status === 404);
		}
	});

	it('invitar envía correo, conserva lo escrito ante error y pinta el error en el campo', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		await insertProject(d1.db, { clientId: client.id, slug: 'tienda', name: 'Tienda' });

		const ok = (await actions.invitar(
			adminPageEvent({
				user: admin,
				path: '/admin/proyectos/tienda/personas',
				params: { slug: 'tienda' },
				action: 'invitar',
				fields: { email: 'cliente@example.com' }
			}) as Parameters<typeof actions.invitar>[0]
		)) as AdminActionSuccess;
		expect(ok.ok).toBe(true);
		expect(mailbox.messagesTo('cliente@example.com')).toHaveLength(1);

		const bad: unknown = await actions.invitar(
			adminPageEvent({
				user: admin,
				path: '/admin/proyectos/tienda/personas',
				params: { slug: 'tienda' },
				action: 'invitar',
				fields: { email: 'mal-correo' }
			}) as Parameters<typeof actions.invitar>[0]
		);
		expect(isActionFailure(bad)).toBe(true);
		if (isActionFailure(bad)) {
			const failure = bad.data as unknown as AdminActionFailure;
			expect(bad.status).toBe(400);
			const data = (await load(
				adminPageEvent({
					user: admin,
					path: '/admin/proyectos/tienda/personas',
					params: { slug: 'tienda' }
				}) as Parameters<typeof load>[0]
			)) as Loaded;
			const { html, text } = renderHtml(Page, {
				data: { ...data, brand, adminEmail: admin.email },
				form: failure
			});
			expect(html).toContain('value="mal-correo"');
			expect(html).toContain('aria-invalid="true"');
			expect(text).toContain(m.admin_error_invalid_email());
		}
	});

	it('quitarMiembro pide confirmación (sin cambios) y con confirmar=si quita a la persona', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		const proj = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda en línea'
		});
		const person = await insertUser(d1.db, { email: 'compras@example.com' });
		await addMember(d1.db, proj.id, person.id);

		const before = await countAllRows(d1.db);
		const step1 = (await actions.quitarMiembro(
			adminPageEvent({
				user: admin,
				path: '/admin/proyectos/tienda/personas',
				params: { slug: 'tienda' },
				action: 'quitarMiembro',
				fields: { email: 'compras@example.com' }
			}) as Parameters<typeof actions.quitarMiembro>[0]
		)) as AdminActionConfirm;
		expect(step1.confirm.title).toBe('Quitar a compras@example.com');
		expect(step1.confirm.consequence).toContain('Tienda en línea');
		expect(await countAllRows(d1.db)).toEqual(before);

		const data = (await load(
			adminPageEvent({
				user: admin,
				path: '/admin/proyectos/tienda/personas',
				params: { slug: 'tienda' }
			}) as Parameters<typeof load>[0]
		)) as Loaded;
		const confirmView = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email },
			form: step1
		});
		expect(confirmView.text).toContain('Quitar a compras@example.com');
		expect(confirmView.html).toContain('href="/admin/proyectos/tienda/personas"');
		expect(confirmView.html).not.toContain(m.admin_project_tabs_label());

		const step2 = (await actions.quitarMiembro(
			adminPageEvent({
				user: admin,
				path: '/admin/proyectos/tienda/personas',
				params: { slug: 'tienda' },
				action: 'quitarMiembro',
				fields: { email: 'compras@example.com', confirmar: 'si' }
			}) as Parameters<typeof actions.quitarMiembro>[0]
		)) as AdminActionSuccess;
		expect(step2.ok).toBe(true);
		const after = (await load(
			adminPageEvent({
				user: admin,
				path: '/admin/proyectos/tienda/personas',
				params: { slug: 'tienda' }
			}) as Parameters<typeof load>[0]
		)) as Loaded;
		expect(after.members).toEqual([]);
	});

	it('reenviarInvitacion: reenvía una vez, limita a 1/h por persona, rechaza a quien ya entró y libera si falla el correo', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		const proj = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});
		const pending = await insertUser(d1.db, { email: 'compras@example.com' });
		const entered = await insertUser(d1.db, { email: 'ya-entro@example.com' });
		await d1.db.prepare('UPDATE user SET email_verified = 1 WHERE id = ?').bind(entered.id).run();
		await addMember(d1.db, proj.id, pending.id);
		await addMember(d1.db, proj.id, entered.id);

		const loaded = (await load(
			adminPageEvent({
				user: admin,
				path: '/admin/proyectos/tienda/personas',
				params: { slug: 'tienda' }
			}) as Parameters<typeof load>[0]
		)) as Loaded;
		const view = renderHtml(Page, {
			data: { ...loaded, brand, adminEmail: admin.email },
			form: null
		});
		// Solo la persona sin entrar tiene botón «Volver a invitar».
		expect(view.html.match(/action="\?\/reenviarInvitacion"/g)).toHaveLength(1);

		const resend = (email: string) =>
			actions.reenviarInvitacion(
				adminPageEvent({
					user: admin,
					path: '/admin/proyectos/tienda/personas',
					params: { slug: 'tienda' },
					action: 'reenviarInvitacion',
					fields: { email }
				}) as Parameters<typeof actions.reenviarInvitacion>[0]
			);

		// Correo que falla: 502 y libera el límite para poder reintentar de inmediato.
		const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		mailbox.failing = true;
		const failed: unknown = await resend('compras@example.com');
		mailbox.failing = false;
		errSpy.mockRestore();
		expect(isActionFailure(failed) && failed.status).toBe(502);
		if (isActionFailure(failed)) {
			expect((failed.data as unknown as AdminActionFailure).message).toBe(
				m.admin_invite_resend_failed()
			);
		}

		// Reintento inmediato: sale bien y envía el correo.
		const ok = (await resend('compras@example.com')) as AdminActionSuccess;
		expect(ok).toEqual({
			action: 'reenviarInvitacion',
			ok: true,
			message: m.admin_invite_resent({ email: 'compras@example.com' })
		});
		expect(mailbox.messagesTo('compras@example.com')).toHaveLength(1);

		// Segundo intento dentro de la misma hora: 429 con hora.
		const limited: unknown = await resend('compras@example.com');
		expect(isActionFailure(limited) && limited.status).toBe(429);
		if (isActionFailure(limited)) {
			expect((limited.data as unknown as AdminActionFailure).message).toMatch(
				/^Ya le enviamos otra invitación hace poco\. Podrás repetirla a las \d{2}:\d{2}\.$/
			);
		}
		expect(mailbox.messagesTo('compras@example.com')).toHaveLength(1);

		// Quien ya entró: 409 member_already_entered.
		const already: unknown = await resend('ya-entro@example.com');
		expect(isActionFailure(already) && already.status).toBe(409);
		if (isActionFailure(already)) {
			expect((already.data as unknown as AdminActionFailure).message).toBe(
				m.admin_error_member_already_entered({ email: 'ya-entro@example.com' })
			);
		}

		// Límite por administrador (30/h): 429 con mensaje de espera al intentar con otra persona.
		const other = await insertUser(d1.db, { email: 'otra@example.com' });
		await addMember(d1.db, proj.id, other.id);
		await d1.db
			.prepare(
				'INSERT INTO rate_limit (id, key, count, last_request) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET count = excluded.count, last_request = excluded.last_request'
			)
			.bind('rl-admin-full', inviteAdminRateKey(admin.id), INVITE_ADMIN.max, Date.now())
			.run();
		const adminLimited: unknown = await resend('otra@example.com');
		expect(isActionFailure(adminLimited) && adminLimited.status).toBe(429);
		if (isActionFailure(adminLimited)) {
			expect((adminLimited.data as unknown as AdminActionFailure).message).toMatch(
				/^Llegaste a 30 invitaciones en una hora\. Podrás enviar más a las \d{2}:\d{2}\.$/
			);
		}
		expect(mailbox.messagesTo('otra@example.com')).toHaveLength(0);
	});
});
