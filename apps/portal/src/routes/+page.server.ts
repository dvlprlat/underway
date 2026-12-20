// `/` (FR-018, FR-024, decisión T32): sin sesión lleva a /login; con un solo proyecto, directo a él;
// con varios, la lista con avance; sin ninguno, un mensaje. Un administrador ve todos los proyectos.
import { redirect } from '@sveltejs/kit';
import { requireUser } from '#lib/server/auth/guards.js';
import { getPlatformDb } from '#lib/server/platform.js';
import { listProjectsForUser } from '#lib/server/projects.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const user = requireUser(event);
	const projects = await listProjectsForUser(getPlatformDb(), user);
	const [only] = projects;
	if (projects.length === 1 && only) redirect(303, `/p/${only.slug}`);
	const base = {
		projects: projects.map(({ slug, name, clientName, progress }) => ({
			slug,
			name,
			clientName,
			progress
		}))
	};
	// El campo solo existe para administradores; un viewer no recibe pista de `/admin` (FR-005, T84).
	return user.isAdmin ? { ...base, isAdmin: true as const } : base;
};
