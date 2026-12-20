// Pestaña Historial del reporte del cliente (`/p/[slug]/historial`, contracts/paginas.md).
import { requireProjectMember } from '#lib/server/auth/guards.js';
import { getPlatformDb } from '#lib/server/platform.js';
import { loadHistory } from '#lib/server/report.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	// Primera línea obligatoria: nada del proyecto se lee antes de comprobar el acceso (T158).
	const project = await requireProjectMember(event, event.params.slug);
	const user = event.locals.user!;
	const now = new Date();
	const all = event.url.searchParams.get('todo') === '1';
	const history = await loadHistory(getPlatformDb(), project, user, now, { all });
	event.setHeaders({ 'cache-control': 'private, no-store' });
	return user.isAdmin ? { history, now, isAdmin: true as const } : { history, now };
};
