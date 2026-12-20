// Pestaña Resumen del reporte del cliente (`/p/[slug]`, contracts/paginas.md).
import { requireProjectMember } from '#lib/server/auth/guards.js';
import { getPlatformDb } from '#lib/server/platform.js';
import { loadSummary } from '#lib/server/report.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	// Primera línea obligatoria: nada del proyecto se lee antes de comprobar el acceso (T158).
	const project = await requireProjectMember(event, event.params.slug);
	const user = event.locals.user!;
	const now = new Date();
	const summary = await loadSummary(getPlatformDb(), project, user, now);
	event.setHeaders({ 'cache-control': 'private, no-store' });
	return user.isAdmin ? { summary, now, isAdmin: true as const } : { summary, now };
};
