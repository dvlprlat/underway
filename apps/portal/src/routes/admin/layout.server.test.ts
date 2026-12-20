// Pruebas del guardia del layout de `/admin` (T007).
import { isHttpError, isRedirect } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';
import { adminPageEvent } from '#lib/server/admin/test-fixtures.js';
import { csr, load } from './+layout.server.js';

describe('/admin/+layout.server.ts', () => {
	it('desactiva la hidratación en toda la sección', () => {
		expect(csr).toBe(false);
	});

	it('admin: devuelve adminEmail y fija cache-control private, no-store', async () => {
		const setHeaders = vi.fn();
		const event = adminPageEvent({
			user: { id: 'u1', email: 'admin@example.com', isAdmin: true },
			path: '/admin',
			setHeaders
		});

		const result = await load(event as Parameters<typeof load>[0]);
		expect(result).toEqual({ adminEmail: 'admin@example.com' });
		expect(setHeaders).toHaveBeenCalledWith({ 'cache-control': 'private, no-store' });
	});

	it('viewer: lanza error(404, "Not found") sin fijar cabeceras de éxito', async () => {
		const setHeaders = vi.fn();
		const event = adminPageEvent({
			user: { id: 'u2', email: 'cliente@example.com', isAdmin: false },
			path: '/admin',
			setHeaders
		});

		let caught: unknown;
		try {
			await load(event as Parameters<typeof load>[0]);
		} catch (err) {
			caught = err;
		}

		expect(isHttpError(caught)).toBe(true);
		if (isHttpError(caught)) {
			expect(caught.status).toBe(404);
			expect(caught.body.message).toBe('Not found');
		}
		expect(setHeaders).not.toHaveBeenCalled();
	});

	it('sin sesión: redirige 303 a /login recordando la ruta pedida', async () => {
		const event = adminPageEvent({
			user: null,
			path: '/admin/proyectos/demo'
		});

		let caught: unknown;
		try {
			await load(event as Parameters<typeof load>[0]);
		} catch (err) {
			caught = err;
		}

		expect(isRedirect(caught)).toBe(true);
		if (isRedirect(caught)) {
			expect(caught.status).toBe(303);
			expect(caught.location).toBe('/login?redirectTo=%2Fadmin%2Fproyectos%2Fdemo');
		}
	});
});
