// Inicio de administración: `/admin` (spec 012, T031; contracts/rutas.md, contracts/avisos.md).
import { redirect } from '@sveltejs/kit';
import { count, eq } from 'drizzle-orm';
import { groupProjects } from '#lib/server/admin/attention.js';
import { loadProjectFacts } from '#lib/server/admin/facts.js';
import { adminDeps } from '#lib/server/admin/page.js';
import { requireAdmin } from '#lib/server/auth/guards.js';
import { isValidProjectSlug } from '#lib/server/auth/normalize.js';
import { projects } from '#lib/server/db/schema.js';
import { findProjectAccess } from '#lib/server/projects.js';
import type { PageServerLoad } from './$types.js';

export const csr = false;

export const load: PageServerLoad = async (event) => {
	// Primera línea obligatoria: los `load` de layout y página corren en paralelo (R2).
	const admin = requireAdmin(event);
	const deps = adminDeps();

	// Regreso desde la instalación de la App de GitHub (research R8): solo redirige a un proyecto
	// existente; `installation_id` se ignora.
	const state = event.url.searchParams.get('state');
	if (state && isValidProjectSlug(state)) {
		const target = await findProjectAccess(deps.db, admin, state);
		if (target) {
			redirect(303, `/admin/nuevo/${target.slug}?paso=repo`);
		}
	}

	const now = deps.now();
	const showFinished = event.url.searchParams.get('terminados') === '1';

	const active = await loadProjectFacts(deps.db, now, { status: 'active' });
	if (showFinished) {
		const finishedFacts = await loadProjectFacts(deps.db, now, { status: 'finished' });
		const groups = groupProjects([...active, ...finishedFacts], now);
		return {
			attention: groups.attention,
			upToDate: groups.upToDate,
			finished: groups.finished,
			finishedCount: groups.finished.length,
			showFinished: true,
			now
		};
	}

	const [finishedRow] = await deps.db
		.select({ total: count() })
		.from(projects)
		.where(eq(projects.status, 'finished'));
	const groups = groupProjects(active, now);

	return {
		attention: groups.attention,
		upToDate: groups.upToDate,
		finished: [],
		finishedCount: Number(finishedRow?.total ?? 0),
		showFinished: false,
		now
	};
};
