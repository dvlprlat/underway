// Pestaña Etapas del reporte del cliente (`/p/[slug]/etapas`, contracts/paginas.md).
import { requireProjectMember } from '#lib/server/auth/guards.js';
import { getPlatformDb } from '#lib/server/platform.js';
import { loadStages } from '#lib/server/report.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	// Primera línea obligatoria: nada del proyecto se lee antes de comprobar el acceso (T158).
	const project = await requireProjectMember(event, event.params.slug);
	const user = event.locals.user!;
	const now = new Date();
	const stages = await loadStages(getPlatformDb(), project, user, now);
	event.setHeaders({ 'cache-control': 'private, no-store' });
	return user.isAdmin ? { stages, now, isAdmin: true as const } : { stages, now };
};
