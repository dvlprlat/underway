// Cerrar sesión (FR-014, decisión T38). Solo POST: SvelteKit responde 405 a cualquier otro método, así
// que un GET (imagen, enlace precargado, otro sitio) no cierra nada. El formulario pasa por la revisión
// de origen de SvelteKit como cualquier POST de formulario.
import { redirect } from '@sveltejs/kit';
import { applySetCookies } from '#lib/server/auth/cookies.js';
import { createAuth } from '#lib/server/auth/index.js';
import { signOut } from '#lib/server/auth/login.js';
import { getAuthDeps } from '#lib/server/platform.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies }) => {
	const auth = createAuth(getAuthDeps());
	applySetCookies(await signOut({ auth, headers: request.headers }), cookies);
	redirect(303, '/login');
};
