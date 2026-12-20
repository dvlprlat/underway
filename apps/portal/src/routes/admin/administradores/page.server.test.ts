// Pruebas de `/admin/administradores` (spec 012, T025; inventario filas 26 y 27, T82).
import { isHttpError } from '@sveltejs/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import { m } from '#lib/paraglide/messages.js';
import { adminPageEvent, adminUser, resetAdminTables } from '#lib/server/admin/test-fixtures.js';
import { fillTestEnv, insertUser } from '#lib/server/testing/access-fixtures.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import type { PageData } from './$types.js';
import * as pageServer from './+page.server.js';
import Page from './+page.svelte';

const brand = { name: 'Underway', hasLogo: false };
type Loaded = Omit<PageData, 'brand' | 'adminEmail'>;

/** El comando tal como se copia: sin etiquetas, con un espacio entre palabras. */
const commandText = (html: string): string =>
	[...html.matchAll(/<code[^>]*>([\s\S]*?)<\/code>/g)]
		.map((match) =>
			match[1]
				.replaceAll(/<[^>]+>/g, '')
				.replaceAll(/\s+/g, ' ')
				.trim()
		)
		.find((text) => text.includes('avances.mjs')) ?? '';

describe('/admin/administradores', () => {
	let d1: TestD1;
	const mailbox = createMailbox();

	beforeAll(async () => {
		d1 = await createTestD1();
	});

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await resetAdminTables(d1.db);
		fillTestEnv({ db: d1.db, mailbox });
	});

	it('lista administradores, marca Tu cuenta en el actual y muestra el comando en plegable', async () => {
		const me = await adminUser(d1.db, 'equipo@example.com');
		await d1.db.prepare('UPDATE user SET email_verified = 1 WHERE id = ?').bind(me.id).run();
		const other = await insertUser(d1.db, { email: 'socia@example.com', isAdmin: true });
		await insertUser(d1.db, { email: 'cliente@example.com', isAdmin: false });

		const data = (await pageServer.load(
			adminPageEvent({ user: me, path: '/admin/administradores' }) as Parameters<
				typeof pageServer.load
			>[0]
		)) as Loaded;

		expect(data.currentEmail).toBe('equipo@example.com');
		expect(data.admins).toEqual([
			{ email: 'equipo@example.com', verified: true },
			{ email: other.email, verified: false }
		]);

		const { html, text } = renderHtml(Page, {
			data: { ...data, brand, adminEmail: me.email }
		});
		expect(text).toContain('equipo@example.com');
		expect(text).toContain('socia@example.com');
		expect(text).not.toContain('cliente@example.com');
		expect(text.match(/Tu cuenta/g)).toHaveLength(1);
		expect(text).toContain(m.admin_admins_entered());
		expect(text).toContain(m.admin_admins_pending());
		// Como en la maqueta: el comando sin «[--quitar]», la nota aparte y sin partir a media palabra
		expect(commandText(html)).toBe(
			'AVANCES_URL=https://avances.astel.mx node templates/avances.mjs admin usuario admin --email &lt;correo>'
		);
		expect(text).not.toContain('[--quitar]');
		expect(text).toContain('Agrega --quitar para quitar el permiso.');
		expect(html).toMatch(/<code[^>]*whitespace-nowrap[^>]*>--quitar<\/code>/);
		expect(html).toContain('<span class="whitespace-nowrap">--email</span>');
		expect(html).toMatch(/<code[^>]*>AVANCES_ADMIN_TOKEN<\/code>/);
		// Solo lectura: sin formularios de modificación (el único POST es Cerrar sesión en TopBar)
		expect(html).not.toContain('action="?/');
		expect('actions' in pageServer).toBe(false);
	});

	it('el comando lleva el origen de la página, no una dirección fija', async () => {
		const me = await adminUser(d1.db, 'equipo@example.com');
		const event = adminPageEvent({ user: me, path: '/admin/administradores' });
		const url = new URL('/admin/administradores', 'http://localhost:5173');
		const data = (await pageServer.load({ ...event, url } as Parameters<
			typeof pageServer.load
		>[0])) as Loaded;

		const { html } = renderHtml(Page, { data: { ...data, brand, adminEmail: me.email } });
		expect(commandText(html)).toContain('AVANCES_URL=http://localhost:5173 node ');
		expect(html).not.toContain('avances.astel.mx');
	});

	it('no-admin recibe 404 sin consultar D1', async () => {
		const viewer = await insertUser(d1.db, { email: 'cliente@example.com' });
		const calls: string[] = [];
		const spyDb = new Proxy(d1.db, {
			get(target, prop, receiver) {
				calls.push(String(prop));
				return Reflect.get(target, prop, receiver) as unknown;
			}
		});
		fillTestEnv({ db: spyDb, mailbox });

		let thrown: unknown;
		try {
			await pageServer.load(
				adminPageEvent({ user: viewer, path: '/admin/administradores' }) as Parameters<
					typeof pageServer.load
				>[0]
			);
		} catch (err) {
			thrown = err;
		}
		expect(isHttpError(thrown) && thrown.status).toBe(404);
		expect(calls).toEqual([]);
	});
});
