// Avance por parte para la pestaña Resumen de `/admin/proyectos/[slug]` (spec 012, FR-021).
// Se apoya en `loadReportBase` para compartir cálculo con el reporte del cliente sin leer `items_json`.
import {
	specProgress,
	type AvancesConfig,
	type GroupProgress,
	type SpecStateLike,
	type SpecStatus
} from '@avances/core';
import type { AuthUser } from '#lib/server/auth/types.js';
import type { Db } from '#lib/server/db/index.js';
import type { ProjectAccess } from '#lib/server/projects.js';
import { loadReportBase } from '#lib/server/report.js';

/** Hasta 12 partes se listan todas; con más, solo las que están en desarrollo (FR-021). */
export const MAX_PARTS_LISTED = 12;

export interface OverviewPart {
	id: string;
	title: string;
	status: SpecStatus;
	total: number;
	done: number;
	/** `null` cuando la parte no tiene tareas (`not_started`, `defining`, `planned`). */
	percent: number | null;
}

export interface OverviewCounts {
	done: number;
	inProgress: number;
	pending: number;
}

export type ProjectOverview =
	| { kind: 'empty' }
	| {
			kind: 'ready';
			progress: GroupProgress;
			/** Todas si hay 12 o menos; con más de 12, solo las `in_progress`. */
			parts: OverviewPart[];
			/** `true` si el proyecto tiene más de 12 partes y la lista está resumida. */
			condensed: boolean;
			totalParts: number;
			counts: OverviewCounts;
	  };

/** Construye la vista de avance por parte a partir de la config y los estados sin leer `items_json`. */
export function buildProjectOverview(
	config: Pick<AvancesConfig, 'etapas'>,
	statesById: ReadonlyMap<string, SpecStateLike>,
	progress: GroupProgress
): Extract<ProjectOverview, { kind: 'ready' }> {
	const all: OverviewPart[] = [];
	let done = 0;
	let inProgress = 0;
	let pending = 0;

	for (const stage of config.etapas) {
		for (const spec of stage.specs) {
			const sp = specProgress(statesById.get(spec.id));
			const counted = sp.status === 'in_progress' || sp.status === 'done';
			all.push({
				id: spec.id,
				title: spec.titulo,
				status: sp.status,
				total: sp.total,
				done: sp.done,
				percent: counted ? sp.percent : null
			});
			if (sp.status === 'done') done += 1;
			else if (sp.status === 'in_progress') inProgress += 1;
			else pending += 1;
		}
	}

	const condensed = all.length > MAX_PARTS_LISTED;
	return {
		kind: 'ready',
		progress,
		parts: condensed ? all.filter((part) => part.status === 'in_progress') : all,
		condensed,
		totalParts: all.length,
		counts: { done, inProgress, pending }
	};
}

/** Carga el avance por parte del proyecto reutilizando `loadReportBase`. */
export async function loadProjectOverview(
	db: Db,
	project: ProjectAccess,
	admin: AuthUser
): Promise<ProjectOverview> {
	const base = await loadReportBase(db, project, admin);
	if (base.kind === 'empty') return { kind: 'empty' };
	return buildProjectOverview(base.config, base.statesById, base.header.progress);
}
