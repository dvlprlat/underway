// Funciones de autorización para `load` y actions (FR-016, contracts/interfaces.md). Reciben el
// `RequestEvent` y lanzan `redirect` o `error` de SvelteKit; 004 y 005 las reutilizan.
import { error, redirect, type RequestEvent } from '@sveltejs/kit';
import { getPlatformDb } from '../platform.js';
import { findProjectAccess, type ProjectAccess } from '../projects.js';
import { isValidProjectSlug } from './normalize.js';
import type { AuthUser } from './types.js';

export type { AuthUser } from './types.js';
export type { ProjectAccess } from '../projects.js';

/**
 * Mensaje fijo de todo 404 de autorización: nunca lleva el slug ni la ruta pedida, así un proyecto
 * ajeno y uno inexistente dan exactamente la misma respuesta. La página de error tampoco lo muestra.
 */
const NOT_FOUND = 'Not found';

/** Mensaje del 503 cuando no se pudo leer la sesión (research R6). La página no lo muestra. */
const AUTH_UNAVAILABLE = 'auth unavailable';

/** `/login`, recordando la página pedida (FR-015). Para `/` no hace falta recordar nada. */
function loginUrl(url: URL): string {
	const target = `${url.pathname}${url.search}`;
	return target === '/' ? '/login' : `/login?redirectTo=${encodeURIComponent(target)}`;
}

/** Exige sesión: sin ella, 303 a `/login`; si la sesión no se pudo leer, 503. */
export function requireUser(event: Pick<RequestEvent, 'locals' | 'url'>): AuthUser {
	if (event.locals.authUnavailable) error(503, AUTH_UNAVAILABLE);
	const { user } = event.locals;
	if (!user) redirect(303, loginUrl(event.url));
	return user;
}

/** Exige sesión de administrador: sin sesión, 303 a `/login`; con sesión de no admin, 404. */
export function requireAdmin(event: Pick<RequestEvent, 'locals' | 'url'>): AuthUser {
	const user = requireUser(event);
	if (!user.isAdmin) error(404, NOT_FOUND);
	return user;
}

/**
 * Exige sesión y que la persona sea miembro del proyecto o administradora. Proyecto inexistente,
 * ajeno o con slug inválido: el mismo 404 (FR-016). Devuelve el proyecto con el nombre del cliente.
 */
export async function requireProjectMember(
	event: Pick<RequestEvent, 'locals' | 'url'>,
	slug: string
): Promise<ProjectAccess> {
	const user = requireUser(event);
	if (!isValidProjectSlug(slug)) error(404, NOT_FOUND);
	const project = await findProjectAccess(getPlatformDb(), user, slug);
	if (!project) error(404, NOT_FOUND);
	return project;
}
