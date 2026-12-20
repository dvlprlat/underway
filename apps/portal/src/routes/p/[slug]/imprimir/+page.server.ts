// Vista imprimible del reporte completo (`/p/[slug]/imprimir`, contracts/paginas.md).
// Incluye Resumen sin topes, Etapas abiertas sin tareas (`includeTasks: false`) e Historial completo.
import { requireProjectMember } from '#lib/server/auth/guards.js';
import { getPlatformDb } from '#lib/server/platform.js';
import { loadHistory, loadStages, loadSummary } from '#lib/server/report.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	// Primera línea obligatoria: nada del proyecto se lee antes de comprobar el acceso (T158).
	const project = await requireProjectMember(event, event.params.slug);
	const user = event.locals.user!;
	const now = new Date();
	const db = getPlatformDb();

	// `loadSummary` asegura primero el historial si faltaba, luego se cargan etapas (sin tareas) e historial completo.
	const summary = await loadSummary(db, project, user, now);
	const [stages, history] =
		summary.kind === 'ready'
			? await Promise.all([
					loadStages(db, project, user, now, { includeTasks: false }),
					loadHistory(db, project, user, now, { all: true })
				])
			: [null, null];

	event.setHeaders({ 'cache-control': 'private, no-store' });
	return user.isAdmin
		? { summary, stages, history, now, isAdmin: true as const }
		: { summary, stages, history, now };
};
