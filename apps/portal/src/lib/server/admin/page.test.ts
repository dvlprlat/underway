// Pruebas de integración del adaptador `lib/server/admin/page.ts` (T005).
import { createClientBodySchema } from '@avances/core';
import { error, fail, isActionFailure, isHttpError, isRedirect, redirect } from '@sveltejs/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { m } from '#lib/paraglide/messages.js';
import { fillTestEnv } from '#lib/server/testing/access-fixtures.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import { AdminError } from './errors.js';
import { adminAction, isConfirmed, parseOrFail, readFields } from './page.js';
import { adminPageEvent, adminUser, resetAdminTables, viewerUser } from './test-fixtures.js';

/** Lo que `error()` y `redirect()` lanzan, para devolverlo como una promesa rechazada. */
function httpError(status: 404): Error {
	try {
		error(status, 'Not found');
	} catch (thrown) {
		return thrown as Error;
	}
}

function httpRedirect(status: 303, location: string): Error {
	try {
		redirect(status, location);
	} catch (thrown) {
		return thrown as Error;
	}
}

describe('admin/page.ts · adaptador de form actions', () => {
	let d1: TestD1;
	const mailbox = createMailbox();

	beforeAll(async () => {
		d1 = await createTestD1();
	});

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await resetAdminTables(d1.db);
		fillTestEnv({ db: d1.db, mailbox });
		mailbox.clear();
	});

	it('sin sesión: 303 a /login?redirectTo=%2Fadmin aunque la URL traiga ?/accion, y el handler no corre', async () => {
		const spy = vi.fn(() => Promise.resolve({ ok: true }));
		const action = adminAction('crearCliente', spy);
		const event = adminPageEvent({ user: null, path: '/admin', action: 'crearCliente' });

		let caught: unknown;
		try {
			await action(event);
		} catch (err) {
			caught = err;
		}

		expect(isRedirect(caught)).toBe(true);
		if (isRedirect(caught)) {
			expect(caught.status).toBe(303);
			expect(caught.location).toBe('/login?redirectTo=%2Fadmin');
		}
		expect(spy).not.toHaveBeenCalled();
	});

	it('viewer: error(404, "Not found") y el handler no corre', async () => {
		const viewer = await viewerUser(d1.db);
		const spy = vi.fn(() => Promise.resolve({ ok: true }));
		const action = adminAction('crearCliente', spy);
		const event = adminPageEvent({ user: viewer, path: '/admin', action: 'crearCliente' });

		let caught: unknown;
		try {
			await action(event);
		} catch (err) {
			caught = err;
		}

		expect(isHttpError(caught)).toBe(true);
		if (isHttpError(caught)) {
			expect(caught.status).toBe(404);
			expect(caught.body.message).toBe('Not found');
		}
		expect(spy).not.toHaveBeenCalled();
	});

	it('authUnavailable: 503 y el handler no corre', async () => {
		const spy = vi.fn(() => Promise.resolve({ ok: true }));
		const action = adminAction('crearCliente', spy);
		const event = adminPageEvent({
			user: null,
			authUnavailable: true,
			path: '/admin',
			action: 'crearCliente'
		});

		let caught: unknown;
		try {
			await action(event);
		} catch (err) {
			caught = err;
		}

		expect(isHttpError(caught)).toBe(true);
		if (isHttpError(caught)) {
			expect(caught.status).toBe(503);
		}
		expect(spy).not.toHaveBeenCalled();
	});

	it('AdminError(client_exists): 409 con errors.slug y values conservados', async () => {
		const admin = await adminUser(d1.db);
		const action = adminAction('crearCliente', async (event, { setValues }) => {
			const form = await event.request.formData();
			const fields = readFields(form, ['slug', 'name']);
			setValues(fields);
			throw new AdminError('client_exists');
		});
		const event = adminPageEvent({
			user: admin,
			path: '/admin',
			action: 'crearCliente',
			fields: { slug: 'astel', name: 'Astel' }
		});

		const result: unknown = await action(event);
		expect(isActionFailure(result)).toBe(true);
		if (isActionFailure(result)) {
			expect(result.status).toBe(409);
			expect(result.data).toEqual({
				action: 'crearCliente',
				ok: false,
				message: m.admin_error_client_exists(),
				errors: { slug: m.admin_error_client_exists() },
				values: { slug: 'astel', name: 'Astel' }
			});
		}
	});

	it('Error común: 500 con mensaje genérico y console.error sin correos ni datos del formulario', async () => {
		const admin = await adminUser(d1.db);
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			const action = adminAction('invitar', async (event) => {
				await event.request.formData();
				throw new Error('fallo al contactar secreto@empresa.com con código 123456');
			});
			const event = adminPageEvent({
				user: admin,
				path: '/admin/proyectos/demo',
				action: 'invitar',
				fields: { email: 'secreto@empresa.com', extra: 'valor-privado-xyz' }
			});

			const result: unknown = await action(event);
			expect(isActionFailure(result)).toBe(true);
			if (isActionFailure(result)) {
				expect(result.status).toBe(500);
				expect(result.data).toEqual({
					action: 'invitar',
					ok: false,
					message: m.admin_error_internal_error()
				});
			}

			expect(errorSpy).toHaveBeenCalledTimes(1);
			const logged = errorSpy.mock.calls[0]?.map((a) => String(a)).join(' ') ?? '';
			expect(logged).toContain('admin: falló invitar');
			expect(logged).not.toContain('secreto@empresa.com');
			expect(logged).not.toContain('123456');
			expect(logged).not.toContain('valor-privado-xyz');
		} finally {
			errorSpy.mockRestore();
		}
	});

	it('readFields ignora campos extra y convierte ausentes a cadena vacía', () => {
		const form = new FormData();
		form.set('slug', 'cliente-1');
		form.set('extra', 'no-debe-pasar');
		form.set('isAdmin', 'true');

		const fields = readFields(form, ['slug', 'name'] as const);
		expect(fields).toEqual({ slug: 'cliente-1', name: '' });
		expect('extra' in fields).toBe(false);
		expect('isAdmin' in fields).toBe(false);
	});

	it('parseOrFail con createClientBodySchema da errores por campo y conserva values', () => {
		const res = parseOrFail('crearCliente', createClientBodySchema, {
			slug: 'MAL SLUG',
			name: ''
		});

		expect(res.ok).toBe(false);
		if (!res.ok) {
			expect(res.failure.status).toBe(400);
			expect(res.failure.data).toEqual({
				action: 'crearCliente',
				ok: false,
				message: m.admin_error_invalid_body(),
				errors: {
					slug: m.admin_field_slug(),
					name: m.admin_field_name()
				},
				values: {
					slug: 'MAL SLUG',
					name: ''
				}
			});
		}
	});

	it('isConfirmed solo es true con confirmar=si', () => {
		const yes = new FormData();
		yes.set('confirmar', 'si');
		expect(isConfirmed(yes)).toBe(true);

		const no = new FormData();
		no.set('confirmar', 'no');
		expect(isConfirmed(no)).toBe(false);

		expect(isConfirmed(new FormData())).toBe(false);
	});

	describe('registro de acciones (FR-055, T179)', () => {
		const PRIVATE = {
			email: 'secreto@empresa.com',
			name: 'Nombre privado',
			token: 'avn_llave-secreta-de-prueba',
			tokenId: 'id-de-la-llave'
		};

		async function run(
			handler: Parameters<typeof adminAction>[1],
			options: Partial<Parameters<typeof adminPageEvent>[0]> = {}
		) {
			const log = vi.spyOn(console, 'log').mockImplementation(() => {});
			const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
			try {
				const admin = await adminUser(d1.db);
				const event = adminPageEvent({
					user: admin,
					path: '/admin/proyectos/demo',
					params: { slug: 'demo' },
					action: 'invitar',
					fields: PRIVATE,
					...options
				});
				await adminAction('invitar', handler)(event).catch(() => undefined);
				const lines = log.mock.calls.map((call) => call.map(String).join(' '));
				const all = [...lines, ...errors.mock.calls.map((call) => call.map(String).join(' '))];
				for (const value of [...Object.values(PRIVATE), admin.email]) {
					expect(all.join('\n')).not.toContain(value);
				}
				return { lines, admin };
			} finally {
				log.mockRestore();
				errors.mockRestore();
			}
		}

		it('una línea con la acción, el id del administrador, el proyecto y el resultado', async () => {
			const { lines, admin } = await run(() => Promise.resolve({ ok: true, reveal: PRIVATE }));
			expect(lines).toEqual([`admin: acción=invitar admin=${admin.id} proyecto=demo resultado=ok`]);
		});

		it.each<[string, Parameters<typeof adminAction>[1]]>([
			['un fail()', () => Promise.resolve(fail(422, { message: PRIVATE.email }))],
			['un AdminError', () => Promise.reject(new AdminError('member_not_found'))],
			['un error inesperado', () => Promise.reject(new Error(`falló ${PRIVATE.email}`))],
			['un 404', () => Promise.reject(httpError(404))]
		])('%s queda como error', async (_case, handler) => {
			const { lines } = await run(handler);
			expect(lines).toHaveLength(1);
			expect(lines[0]).toContain('proyecto=demo resultado=error');
		});

		it('terminar redirigiendo es terminar bien', async () => {
			const { lines } = await run(() => Promise.reject(httpRedirect(303, '/admin')));
			expect(lines[0]).toContain('resultado=ok');
		});

		it('el primer paso de una confirmación no escribe línea', async () => {
			const { lines } = await run(() =>
				Promise.resolve({ action: 'quitarMiembro', confirm: { fields: PRIVATE } })
			);
			expect(lines).toEqual([]);
		});

		it('sin proyecto en la URL dice "-", o el que la acción indique', async () => {
			const none = await run(() => Promise.resolve({ ok: true }), { path: '/admin', params: {} });
			expect(none.lines[0]).toContain('proyecto=- resultado=ok');
			await resetAdminTables(d1.db);
			const created = await run(
				(_event, { setProject }) => {
					setProject('recien-creado');
					return Promise.resolve({ ok: true });
				},
				{ path: '/admin', params: {} }
			);
			expect(created.lines[0]).toContain('proyecto=recien-creado resultado=ok');
		});

		it('una dirección con formato raro no llega al registro', async () => {
			const { lines } = await run(() => Promise.resolve({ ok: true }), {
				params: { slug: 'a@b.com' }
			});
			expect(lines[0]).toContain('proyecto=- ');
			expect(lines[0]).not.toContain('@');
		});

		it('quien no es administrador no deja línea de acción', async () => {
			const log = vi.spyOn(console, 'log').mockImplementation(() => {});
			const viewer = await viewerUser(d1.db);
			const action = adminAction('invitar', () => Promise.resolve({ ok: true }));
			await expect(
				action(adminPageEvent({ user: viewer, path: '/admin', action: 'invitar' }))
			).rejects.toBeDefined();
			expect(log).not.toHaveBeenCalled();
			log.mockRestore();
		});
	});
});
