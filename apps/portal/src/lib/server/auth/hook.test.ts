import type { Cookies, RequestEvent } from '@sveltejs/kit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SECURITY_HEADERS, handleSecurityHeaders } from '../security-headers.js';
import {
	createHandleAuth,
	hasSessionCookie,
	isPublicBrandRoute,
	isTokenRoute,
	isUnsubscribeRoute
} from './hook.js';
import type { Auth } from './index.js';

type GetSession = Auth['api']['getSession'];

function fakeEvent(path: string, cookie?: string) {
	const url = new URL(`https://avances.astel.mx${path}`);
	const set = vi.fn();
	return {
		url,
		request: new Request(url, { headers: cookie ? { cookie } : {} }),
		cookies: { set } as unknown as Cookies,
		locals: {} as App.Locals,
		set
	};
}

function fakeAuth(getSession: (...args: unknown[]) => unknown) {
	const spy = vi.fn(getSession);
	const getAuth = vi.fn(() => ({ api: { getSession: spy as unknown as GetSession } }) as Auth);
	return { getAuth, getSession: spy };
}

const resolveOk = vi.fn(() => Promise.resolve(new Response('ok')));

afterEach(() => {
	vi.restoreAllMocks();
	resolveOk.mockClear();
});

describe('handleAuth', () => {
	it('sin cookie de sesión no crea la instancia ni llama a getSession', async () => {
		const { getAuth, getSession } = fakeAuth(() => Promise.reject(new Error('no debía llamarse')));
		for (const cookie of [
			undefined,
			'otra=1; better-auth.session_data=x',
			'xbetter-auth.session_token=1'
		]) {
			const event = fakeEvent('/p/demo', cookie);
			await createHandleAuth({ getAuth })({
				event: event as unknown as RequestEvent,
				resolve: resolveOk
			});
			expect(event.locals).toEqual({ user: null, session: null, authUnavailable: false });
		}
		expect(getAuth).not.toHaveBeenCalled();
		expect(getSession).not.toHaveBeenCalled();
		expect(resolveOk).toHaveBeenCalledTimes(3);
	});

	it('con una cookie de sesión que ya no vale deja user y session en null', async () => {
		const { getAuth } = fakeAuth(() => Promise.resolve({ headers: new Headers(), response: null }));
		const event = fakeEvent('/', '__Secure-better-auth.session_token=vencida');
		await createHandleAuth({ getAuth })({
			event: event as unknown as RequestEvent,
			resolve: resolveOk
		});
		expect(event.locals).toEqual({ user: null, session: null, authUnavailable: false });
		expect(resolveOk).toHaveBeenCalledOnce();
	});

	it('con sesión llena locals y copia las cookies de la renovación', async () => {
		const expiresAt = new Date('2027-01-07T00:00:00Z');
		const headers = new Headers();
		headers.append(
			'set-cookie',
			'better-auth.session_token=nuevo; Max-Age=2592000; Path=/; HttpOnly'
		);
		const { getAuth, getSession } = fakeAuth(() =>
			Promise.resolve({
				headers,
				response: {
					user: { id: 'u1', email: 'ana@example.com', isAdmin: true, name: '' },
					session: { id: 's1', expiresAt, token: 'secreto' }
				}
			})
		);
		const event = fakeEvent('/p/demo', 'better-auth.session_token=viejo');
		await createHandleAuth({ getAuth })({
			event: event as unknown as RequestEvent,
			resolve: resolveOk
		});
		expect(getSession).toHaveBeenCalledWith({
			headers: event.request.headers,
			returnHeaders: true
		});
		expect(event.locals).toEqual({
			user: { id: 'u1', email: 'ana@example.com', isAdmin: true },
			session: { id: 's1', expiresAt },
			authUnavailable: false
		});
		expect(event.set).toHaveBeenCalledWith(
			'better-auth.session_token',
			'nuevo',
			expect.objectContaining({ maxAge: 2592000, httpOnly: true })
		);
	});

	it('si getSession lanza, marca authUnavailable, sigue con resolve y la respuesta lleva las cabeceras de §11', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { getAuth } = fakeAuth(() => Promise.reject(new Error('D1 no responde')));
		const event = fakeEvent('/p/demo', 'better-auth.session_token=x');
		// Mismo orden que hooks.server.ts: las cabeceras envuelven a handleAuth. (`sequence` necesita el
		// almacén de petición de SvelteKit, que no existe fuera del servidor: se encadena a mano.)
		const handleAuth = createHandleAuth({ getAuth });
		const response = await handleSecurityHeaders({
			event: event as unknown as RequestEvent,
			resolve: async (e) => await handleAuth({ event: e, resolve: resolveOk })
		});
		expect(event.locals).toEqual({ user: null, session: null, authUnavailable: true });
		expect(resolveOk).toHaveBeenCalledOnce();
		for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
			expect(response.headers.get(name)).toBe(value);
		}
	});

	it('si crear la instancia lanza (secreto ausente), también marca authUnavailable', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const getAuth = vi.fn((): Auth => {
			throw new Error('BETTER_AUTH_SECRET ausente');
		});
		const event = fakeEvent('/', 'better-auth.session_token=x');
		await createHandleAuth({ getAuth })({
			event: event as unknown as RequestEvent,
			resolve: resolveOk
		});
		expect(event.locals.authUnavailable).toBe(true);
		expect(resolveOk).toHaveBeenCalledOnce();
	});

	it.each([
		'/api/ingest',
		'/api/ingest/',
		'/api/ingest/algo',
		'/api/admin',
		'/api/admin/projects/demo'
	])('en %s no crea la instancia ni lee sesión (acuerdo A4)', async (path) => {
		const { getAuth, getSession } = fakeAuth(() => Promise.reject(new Error('no debía llamarse')));
		const event = fakeEvent(path, 'better-auth.session_token=x');
		await createHandleAuth({ getAuth })({
			event: event as unknown as RequestEvent,
			resolve: resolveOk
		});
		expect(getAuth).not.toHaveBeenCalled();
		expect(getSession).not.toHaveBeenCalled();
		expect(event.locals).toEqual({ user: null, session: null, authUnavailable: false });
		expect(resolveOk).toHaveBeenCalledOnce();
	});
});

describe('hasSessionCookie', () => {
	it('reconoce la cookie de sesión con y sin prefijo __Secure-', () => {
		const h = (cookie: string) => new Headers({ cookie });
		expect(hasSessionCookie(h('better-auth.session_token=a'))).toBe(true);
		expect(hasSessionCookie(h('x=1; __Secure-better-auth.session_token=a'))).toBe(true);
		expect(hasSessionCookie(h('better-auth.session_data=a'))).toBe(false);
		expect(hasSessionCookie(new Headers())).toBe(false);
	});
});

describe('isTokenRoute', () => {
	it('solo reconoce /api/ingest y /api/admin con sus subrutas', () => {
		expect(isTokenRoute('/api/ingest')).toBe(true);
		expect(isTokenRoute('/api/admin/x')).toBe(true);
		expect(isTokenRoute('/api/ingestion')).toBe(false);
		expect(isTokenRoute('/api/administrador')).toBe(false);
		expect(isTokenRoute('/api/auth/get-session')).toBe(false);
		expect(isTokenRoute('/p/demo')).toBe(false);
	});

	it('reconoce el webhook de GitHub solo como ruta exacta (spec 009)', () => {
		expect(isTokenRoute('/api/github/webhook')).toBe(true);
		expect(isTokenRoute('/api/github/otra')).toBe(false);
		expect(isTokenRoute('/api/github/webhook/x')).toBe(false);
		expect(isTokenRoute('/api/github/webhook/')).toBe(false);
		expect(isTokenRoute('/api/github')).toBe(false);
	});

	it('/api/github/otra y /api/github/webhook/x sí leen la sesión', async () => {
		const { getAuth, getSession } = fakeAuth(() =>
			Promise.resolve({ headers: new Headers(), response: null })
		);
		for (const path of ['/api/github/otra', '/api/github/webhook/x']) {
			const event = fakeEvent(path, 'better-auth.session_token=abc');
			await createHandleAuth({ getAuth })({
				event: event as unknown as RequestEvent,
				resolve: resolveOk
			});
		}
		expect(getSession).toHaveBeenCalledTimes(2);
	});

	it('/api/github/webhook no lee la sesión aunque traiga la cookie', async () => {
		const { getAuth } = fakeAuth(() => Promise.reject(new Error('no debía llamarse')));
		const event = fakeEvent('/api/github/webhook', 'better-auth.session_token=abc');
		await createHandleAuth({ getAuth })({
			event: event as unknown as RequestEvent,
			resolve: resolveOk
		});
		expect(getAuth).not.toHaveBeenCalled();
		expect(resolveOk).toHaveBeenCalledOnce();
	});

	it.each(['/marca/logo.svg', '/marca/icono.svg', '/marca/otro'])(
		'en %s salta la sesión y no emite Set-Cookie aunque llegue una cookie (spec 011)',
		async (path) => {
			const { getAuth, getSession } = fakeAuth(() =>
				Promise.reject(new Error('no debía llamarse'))
			);
			const event = fakeEvent(path, 'better-auth.session_token=x');
			const response = await createHandleAuth({ getAuth })({
				event: event as unknown as RequestEvent,
				resolve: resolveOk
			});
			expect(isPublicBrandRoute(path)).toBe(true);
			expect(getAuth).not.toHaveBeenCalled();
			expect(getSession).not.toHaveBeenCalled();
			expect(event.set).not.toHaveBeenCalled();
			expect(response.headers.get('set-cookie')).toBeNull();
			expect(event.locals).toEqual({ user: null, session: null, authUnavailable: false });
		}
	);

	it('trata /_tareas/correos como ruta exacta de token y /baja/* sin sesión obligatoria (spec 013)', async () => {
		expect(isTokenRoute('/_tareas/correos')).toBe(true);
		expect(isTokenRoute('/_tareas/otra')).toBe(false);
		expect(isTokenRoute('/_tareas/correos/x')).toBe(false);
		expect(isUnsubscribeRoute('/baja/tok')).toBe(true);
		expect(isUnsubscribeRoute('/baja/tok/un-clic')).toBe(true);
		expect(isUnsubscribeRoute('/bajas/tok')).toBe(false);

		const { getAuth, getSession } = fakeAuth(() => Promise.reject(new Error('no debía llamarse')));
		for (const path of ['/_tareas/correos', '/baja/tok', '/baja/tok/un-clic']) {
			const event = fakeEvent(path, 'better-auth.session_token=x');
			await createHandleAuth({ getAuth })({
				event: event as unknown as RequestEvent,
				resolve: resolveOk
			});
			expect(event.locals).toEqual({ user: null, session: null, authUnavailable: false });
		}
		expect(getAuth).not.toHaveBeenCalled();
		expect(getSession).not.toHaveBeenCalled();

		// `/_tareas/otra` sí lee sesión (no es prefijo).
		const otherAuth = fakeAuth(() => Promise.resolve({ headers: new Headers(), response: null }));
		const otherEvent = fakeEvent('/_tareas/otra', 'better-auth.session_token=x');
		await createHandleAuth({ getAuth: otherAuth.getAuth })({
			event: otherEvent as unknown as RequestEvent,
			resolve: resolveOk
		});
		expect(otherAuth.getSession).toHaveBeenCalledOnce();
	});
});
