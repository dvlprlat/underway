// Estado de un spec (§3.3). `not_started` significa "está en la config pero nunca se recibió": no
// lo deriva el CLI ni la ingesta, es la ausencia de fila en `spec_states`.

/** Mismo arreglo que `SPEC_STATUSES` de `apps/portal/src/lib/server/db/schema.ts` (una prueba lo ata). */
export const SPEC_STATUSES = ['not_started', 'defining', 'planned', 'in_progress', 'done'] as const;
export type SpecStatus = (typeof SPEC_STATUSES)[number];
export type DerivedSpecStatus = Exclude<SpecStatus, 'not_started'>;

export interface SpecFiles {
	spec: boolean;
	plan: boolean;
	tasks: boolean;
}

/** §3.3: gana la primera fila que se cumple; decide el número de tareas, no qué archivos existen. */
export function deriveSpecStatus(files: SpecFiles, total: number, done: number): DerivedSpecStatus {
	if (total > 0 && done < total) return 'in_progress';
	if (total > 0) return 'done';
	if (files.plan || files.tasks) return 'planned';
	return 'defining';
}
