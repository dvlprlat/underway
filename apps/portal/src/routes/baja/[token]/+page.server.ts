// Página de baja sin sesión: `GET /baja/[token]` y acciones `?/proyecto` y `?/todos`
// (spec 013, contracts/rutas.md, FR-014, FR-016). No lee ni usa sesión.
import { error } from '@sveltejs/kit';
import {
	optOutAll,
	optOutProject,
	resolveUnsubscribeTarget
} from '#lib/server/notifications/optout.js';
import { getPlatformDb, getUnsubscribeSecret } from '#lib/server/platform.js';
import type { Actions, PageServerLoad } from './$types';

export const csr = false;

const NOT_FOUND = 'Not found';

export const load: PageServerLoad = async ({ params, setHeaders }) => {
	setHeaders({ 'Cache-Control': 'private, no-store' });

	const target = await resolveUnsubscribeTarget(
		getPlatformDb(),
		getUnsubscribeSecret(),
		params.token
	);
	if (!target) {
		error(404, NOT_FOUND);
	}

	return {
		projectName: target.projectName
	};
};

export const actions: Actions = {
	proyecto: async ({ params, setHeaders }) => {
		const db = getPlatformDb();
		const target = await resolveUnsubscribeTarget(db, getUnsubscribeSecret(), params.token);
		if (!target) {
			setHeaders({ 'Cache-Control': 'private, no-store' });
			error(404, NOT_FOUND);
		}

		await optOutProject(db, {
			userId: target.userId,
			projectId: target.projectId,
			source: 'link'
		});

		return {
			done: 'project' as const,
			projectName: target.projectName
		};
	},

	todos: async ({ params, setHeaders }) => {
		const db = getPlatformDb();
		const target = await resolveUnsubscribeTarget(db, getUnsubscribeSecret(), params.token);
		if (!target) {
			setHeaders({ 'Cache-Control': 'private, no-store' });
			error(404, NOT_FOUND);
		}

		await optOutAll(db, {
			userId: target.userId,
			source: 'link'
		});

		return {
			done: 'all' as const,
			projectName: target.projectName
		};
	}
};
