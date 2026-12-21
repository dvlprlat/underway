// Hook de sesión (research R5 y R6, decisión T34, acuerdo A4 con 003).
//
// Lee la sesión con `auth.api.getSession` en cada petición, copia las cookies de la renovación y
// llena `locals`. Nunca lanza: si leer la sesión falla, deja `authUnavailable = true` y sigue, y los
// guards responden 503 desde la ruta, así la página de error pasa por `handleSecurityHeaders` y lleva
// las cabeceras de §11 (nota del handoff de 001). No monta el handler HTTP de Better Auth:
// `/api/auth/*` no existe en el portal (T34).
import type { Handle } from '@sveltejs/kit/hooks';
import { getAuthDeps } from '../platform.js';
import { applySetCookies } from './cookies.js';
import { createAuth, describeError, type Auth } from './index.js';

/**
 * Rutas que se autentican por token (003 y 005), por firma (el webhook de GitHub, spec 009) o por
 * clave interna de tarea (`/_tareas/correos`, spec 013): aquí no se crea la instancia ni se lee
 * sesión. El webhook y la tarea son rutas exactas, no prefijos (T127).
 */
export function isTokenRoute(pathname: string): boolean {
	return (
		/^\/api\/(ingest|admin)(\/|$)/.test(pathname) ||
		pathname === '/api/github/webhook' ||
		pathname === '/_tareas/correos'
	);
}

/**
 * Rutas públicas de marca (spec 011, contracts/marca.md): se guardan en caché pública y nunca deben
 * leer sesión ni emitir `Set-Cookie`.
 */
export function isPublicBrandRoute(pathname: string): boolean {
	return pathname.startsWith('/marca/');
}

/**
 * Rutas de baja sin sesión (spec 013, contracts/rutas.md): `/baja/*` nunca exige ni usa la sesión.
 */
export function isUnsubscribeRoute(pathname: string): boolean {
	return pathname.startsWith('/baja/');
}

/** Cookie de sesión de Better Auth (con o sin el prefijo `__Secure-` de https). */
const SESSION_COOKIE = /(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=/;

/** `true` si la petición trae la cookie de sesión de Better Auth. */
export function hasSessionCookie(headers: Headers): boolean {
	return SESSION_COOKIE.test(headers.get('cookie') ?? '');
}

export function createHandleAuth({
	getAuth = () => createAuth(getAuthDeps())
}: { getAuth?: () => Auth } = {}): Handle {
	return async ({ event, resolve }) => {
		const { locals } = event;
		locals.user = null;
		locals.session = null;
		locals.authUnavailable = false;

		if (
			isTokenRoute(event.url.pathname) ||
			isPublicBrandRoute(event.url.pathname) ||
			isUnsubscribeRoute(event.url.pathname)
		) {
			return resolve(event);
		}
		// Sin cookie de sesión no hay nada que leer: no se crea la instancia ni se consulta D1.
		if (!hasSessionCookie(event.request.headers)) return resolve(event);

		try {
			const auth = getAuth();
			const { headers, response } = await auth.api.getSession({
				headers: event.request.headers,
				returnHeaders: true
			});
			applySetCookies(headers, event.cookies);
			if (response) {
				locals.user = {
					id: response.user.id,
					email: response.user.email,
					isAdmin: response.user.isAdmin === true
				};
				locals.session = { id: response.session.id, expiresAt: response.session.expiresAt };
			}
		} catch (error) {
			console.error('auth: no se pudo leer la sesión', describeError(error));
			locals.user = null;
			locals.session = null;
			locals.authUnavailable = true;
		}
		return resolve(event);
	};
}

export const handleAuth: Handle = createHandleAuth();
