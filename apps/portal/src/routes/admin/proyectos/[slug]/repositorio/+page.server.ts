// Pestaña Repositorio de `/admin/proyectos/[slug]/repositorio` (spec 012, FR-023, contracts/rutas.md).
import { error } from '@sveltejs/kit';
import { generarToken, revocarToken } from '#lib/server/admin/actions/keys.js';
import {
	actualizarRepos,
	conectarRepo,
	desconectarRepo,
	releerRepo
} from '#lib/server/admin/actions/repo.js';
import { loadProjectFacts } from '#lib/server/admin/facts.js';
import { adminDeps } from '#lib/server/admin/page.js';
import { listTokens } from '#lib/server/admin/tokens.js';
import { requireAdmin } from '#lib/server/auth/guards.js';
import { isValidProjectSlug } from '#lib/server/auth/normalize.js';
import { loadGithubSection } from '#lib/server/github/section.js';
import { getGithubDeps } from '#lib/server/platform.js';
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
	const [tokens, github, [facts]] = await Promise.all([
		listTokens(deps, slug),
		// Solo D1: la sección no llama a GitHub al cargar (R7). `null` sin App configurada.
		loadGithubSection(getGithubDeps(), project.id),
		loadProjectFacts(deps.db, now, { projectId: project.id })
	]);

	return {
		project,
		tokens,
		github,
		hasProgress: facts?.progress !== null && facts?.progress !== undefined,
		now
	};
};

export const actions: Actions = {
	conectarRepo,
	actualizarRepos,
	releerRepo,
	desconectarRepo,
	generarToken,
	revocarToken
};
