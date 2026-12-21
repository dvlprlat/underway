// Pestaña Ajustes de `/admin/proyectos/[slug]/ajustes` (spec 012, FR-014, FR-024, contracts/rutas.md).
import { error } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import {
	cambiarDireccion,
	cambiarEstado,
	correosApagar,
	correosEncender,
	reiniciarSpec,
	renombrarProyecto
} from '#lib/server/admin/actions/settings.js';
import { UNTOUCHED } from '#lib/server/admin/onboarding.js';
import { adminDeps } from '#lib/server/admin/page.js';
import { listSpecStates } from '#lib/server/admin/specs.js';
import { requireAdmin } from '#lib/server/auth/guards.js';
import { isValidProjectSlug } from '#lib/server/auth/normalize.js';
import { projects } from '#lib/server/db/schema.js';
import { parseStoredConfig } from '#lib/server/ingest/plan.js';
import { loadNotificationSettings } from '#lib/server/notifications/settings.js';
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

	const [specs, untouchedRows, configRows, notificationSettings] = await Promise.all([
		listSpecStates(deps, slug),
		deps.db
			.select({ id: projects.id })
			.from(projects)
			.where(and(eq(projects.id, project.id), UNTOUCHED))
			.limit(1),
		deps.db
			.select({ configJson: projects.configJson })
			.from(projects)
			.where(eq(projects.id, project.id))
			.limit(1),
		loadNotificationSettings(deps.db, project.id)
	]);

	const titleById = new Map<string, string>();
	const config = parseStoredConfig(configRows[0]?.configJson ?? null);
	if (config) {
		for (const stage of config.etapas) {
			for (const spec of stage.specs) titleById.set(spec.id, spec.titulo);
		}
	}

	return {
		project,
		specs: specs.map((spec) => ({
			...spec,
			title: titleById.get(spec.specId) ?? spec.specId
		})),
		isUntouched: untouchedRows.length > 0,
		notificationsEnabled: notificationSettings.enabled,
		originHost: new URL(deps.origin).host,
		now: deps.now()
	};
};

export const actions: Actions = {
	renombrarProyecto,
	cambiarDireccion,
	cambiarEstado,
	reiniciarSpec,
	'correos-encender': correosEncender,
	'correos-apagar': correosApagar
};
