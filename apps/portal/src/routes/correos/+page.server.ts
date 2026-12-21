// Preferencias de correos de avance de la persona en sesión (`/correos`, spec 013, contracts/rutas.md, R9).
import { error } from '@sveltejs/kit';
import { requireUser } from '#lib/server/auth/guards.js';
import {
	findMemberProjectBySlug,
	loadUserEmailPreferences,
	optInAll,
	optInProject,
	optOutProject
} from '#lib/server/notifications/optout.js';
import { getPlatformDb } from '#lib/server/platform.js';
import type { Actions, PageServerLoad } from './$types';

export const csr = false;

const NOT_FOUND = 'Not found';

function readSlug(data: FormData): string {
	const value = data.get('proyecto');
	return typeof value === 'string' ? value.trim() : '';
}

export const load = (async (event) => {
	event.setHeaders({ 'Cache-Control': 'private, no-store' });
	const user = requireUser(event);
	const prefs = await loadUserEmailPreferences(getPlatformDb(), user.id);

	const base = {
		now: new Date(),
		globalOptOutAt: prefs.globalOptOutAt,
		projects: prefs.projects.map(
			({ slug, name, clientName, notificationsEnabled, optedOutAt }) => ({
				slug,
				name,
				clientName,
				notificationsEnabled,
				optedOutAt
			})
		)
	};

	return user.isAdmin ? { ...base, isAdmin: true as const } : base;
}) satisfies PageServerLoad;

export const actions: Actions = {
	dejar: async (event) => {
		const user = requireUser(event);
		const slug = readSlug(await event.request.formData());

		const db = getPlatformDb();
		const project = await findMemberProjectBySlug(db, user.id, slug);
		if (!project || !project.notificationsEnabled) {
			event.setHeaders({ 'Cache-Control': 'private, no-store' });
			error(404, NOT_FOUND);
		}

		await optOutProject(db, {
			userId: user.id,
			projectId: project.id,
			source: 'portal'
		});

		return {
			changed: 'left' as const,
			projectName: project.name
		};
	},

	volver: async (event) => {
		const user = requireUser(event);
		const slug = readSlug(await event.request.formData());

		const db = getPlatformDb();
		const project = await findMemberProjectBySlug(db, user.id, slug);
		if (!project || !project.notificationsEnabled) {
			event.setHeaders({ 'Cache-Control': 'private, no-store' });
			error(404, NOT_FOUND);
		}

		await optInProject(db, {
			userId: user.id,
			projectId: project.id
		});

		return {
			changed: 'resumed' as const,
			projectName: project.name
		};
	},

	'volver-todos': async (event) => {
		const user = requireUser(event);

		await optInAll(getPlatformDb(), user.id);

		return {
			changed: 'resumed-all' as const
		};
	}
};
