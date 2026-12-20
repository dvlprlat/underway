// Pestaña Resumen de `/admin/proyectos/[slug]` (spec 012, FR-021, contracts/rutas.md).
import { error } from '@sveltejs/kit';
import { invitar, reenviarInvitacion } from '#lib/server/admin/actions/people.js';
import { projectNotices } from '#lib/server/admin/attention.js';
import { loadProjectFacts } from '#lib/server/admin/facts.js';
import { listMembers } from '#lib/server/admin/members.js';
import { loadProjectOverview } from '#lib/server/admin/overview.js';
import { adminDeps } from '#lib/server/admin/page.js';
import { requireAdmin } from '#lib/server/auth/guards.js';
import { isValidProjectSlug } from '#lib/server/auth/normalize.js';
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
	const [[facts], overview, members] = await Promise.all([
		loadProjectFacts(deps.db, now, { projectId: project.id }),
		loadProjectOverview(deps.db, project, admin),
		listMembers(deps, slug)
	]);

	return {
		project,
		facts: facts ?? null,
		notices: facts ? projectNotices(facts, now) : [],
		overview,
		members,
		now
	};
};

export const actions: Actions = {
	invitar,
	reenviarInvitacion
};
