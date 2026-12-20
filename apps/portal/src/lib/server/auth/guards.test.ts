// requireUser (T025). requireProjectMember y requireAdmin tienen su prueba de integración (T042).
import { isHttpError, isRedirect, type RequestEvent } from '@sveltejs/kit';
import { describe, expect, it } from 'vitest';
import { requireUser } from './guards.js';
import type { AuthUser } from './types.js';

function event(path: string, locals: Partial<App.Locals> = {}): RequestEvent {
	return {
		url: new URL(`https://avances.astel.mx${path}`),
		locals: { user: null, session: null, authUnavailable: false, ...locals }
	} as unknown as RequestEvent;
}

function thrown(fn: () => unknown): unknown {
	try {
		fn();
	} catch (error) {
		return error;
	}
	throw new Error('no lanzó');
}

const ana: AuthUser = { id: 'u1', email: 'ana@example.com', isAdmin: false };

describe('requireUser', () => {
	it('sin sesión redirige con 303 a /login recordando ruta y query', () => {
		const error = thrown(() => requireUser(event('/p/demo?x=1&y=á')));
		expect(isRedirect(error)).toBe(true);
		if (!isRedirect(error)) return;
		expect(error.status).toBe(303);
		const location = new URL(error.location, 'https://avances.astel.mx');
		expect(location.pathname).toBe('/login');
		expect(location.searchParams.get('redirectTo')).toBe('/p/demo?x=1&y=%C3%A1');
	});

	it('sin sesión en / redirige a /login sin redirectTo', () => {
		const error = thrown(() => requireUser(event('/')));
		expect(isRedirect(error) && error.location).toBe('/login');
	});

	it('si la sesión no se pudo leer responde 503', () => {
		const error = thrown(() => requireUser(event('/p/demo', { authUnavailable: true })));
		expect(isHttpError(error) && error.status).toBe(503);
	});

	it('con sesión devuelve la persona', () => {
		expect(requireUser(event('/p/demo', { user: ana }))).toEqual(ana);
	});
});
