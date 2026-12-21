// Pestaña Personas de `/admin/proyectos/[slug]/personas` (spec 012, FR-022, contracts/rutas.md).
import { error } from '@sveltejs/kit';
import { invitar, quitarMiembro, reenviarInvitacion } from '#lib/server/admin/actions/people.js';
import { listMembers } from '#lib/server/admin/members.js';
import { adminDeps } from '#lib/server/admin/page.js';
import { requireAdmin } from '#lib/server/auth/guards.js';
import { isValidProjectSlug } from '#lib/server/auth/normalize.js';
import { loadProjectEmailStatus } from '#lib/server/notifications/status.js';
import { findProjectAccess } from '#lib/server/projects.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	// Primera línea obligatoria: los `load` de layout y página corren en paralelo (R2).
	const admin = requireAdmin(event);
	const { slug } = event.params;
	if (!isValidProjectSlug(slug)) {
		error(404, 'Not found');
	}

	const deps = adminDeps();
	const project = await findProjectAccess(deps.db, admin, slug);
	if (!project) {
		error(404, 'Not found');
	}

	const now = deps.now();
	const [members, emailStatus] = await Promise.all([
		listMembers(deps, slug),
		loadProjectEmailStatus(deps.db, project.id, now)
	]);
	return {
		project,
		members,
		emailStatus,
		now
	};
};

export const actions: Actions = {
	invitar,
	reenviarInvitacion,
	quitarMiembro
};
