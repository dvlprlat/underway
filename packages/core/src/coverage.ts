// Cobertura de `.avances.yml` contra `specs/` (§2, principio II, data-model.md §1).
import type { AvancesConfig, SpecEntry } from './config.ts';

export interface Coverage {
	/** Directorios de `specs/` sin entrada en la config: error. Ordenados. */
	missing: string[];
	/** Entradas de la config sin directorio en la rama actual: aviso. En el orden de la config. */
	notInBranch: string[];
}

export type SpecEntryWithStage = SpecEntry & { etapa: string };

/** Entradas de spec por id, con el nombre de su etapa, en el orden de la config. */
export function specEntries(config: AvancesConfig): Map<string, SpecEntryWithStage> {
	const map = new Map<string, SpecEntryWithStage>();
	for (const etapa of config.etapas) {
		for (const spec of etapa.specs) map.set(spec.id, { ...spec, etapa: etapa.nombre });
	}
	return map;
}

/**
 * `specDirs`: nombres de los directorios directos de `specs/`. Los que empiezan con `.` no cuentan
 * (el CLI ya los filtra; aquí se vuelve a filtrar por si acaso).
 */
export function checkCoverage(config: AvancesConfig, specDirs: readonly string[]): Coverage {
	const entries = specEntries(config);
	const dirs = new Set(specDirs.filter((d) => !d.startsWith('.')));
	const missing = [...dirs].filter((d) => !entries.has(d)).sort();
	const notInBranch = [...entries.keys()].filter((id) => !dirs.has(id));
	return { missing, notInBranch };
}
