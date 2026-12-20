// `underway validar` (FR-008): `.avances.yml` contra los directorios de `specs/`. `push` usa la misma
// validación antes de enviar (FR-009).
import { checkCoverage, type AvancesConfig } from '@avances/core';
import { CONFIG_FILE, listSpecDirs, readConfig } from './repo.ts';
import { lines, type RunResult } from './result.ts';

export type Validation =
	| { ok: true; config: AvancesConfig; specDirs: string[]; warnings: string[] }
	| { ok: false; errors: string[]; warnings: string[] };

export function validateRepo(cwd: string): Validation {
	const specDirs = listSpecDirs(cwd);
	const result = readConfig(cwd);
	if (!result.ok) {
		const errors = [...result.errors];
		// Si el archivo se pudo leer en parte, también se listan los specs sin entrada.
		if (result.declaredIds.length > 0) {
			const declared = new Set(result.declaredIds);
			const missing = specDirs.filter((d) => !declared.has(d));
			if (missing.length > 0) errors.push(missingLine(missing));
		}
		return { ok: false, errors, warnings: [] };
	}
	const { missing, notInBranch } = checkCoverage(result.config, specDirs);
	const warnings = notInBranch.map(
		(id) => `Aviso: ${id} está en ${CONFIG_FILE} pero no existe specs/${id} en esta rama.`
	);
	if (missing.length > 0) return { ok: false, errors: [missingLine(missing)], warnings };
	return { ok: true, config: result.config, specDirs, warnings };
}

const missingLine = (missing: readonly string[]) =>
	`Faltan en ${CONFIG_FILE}: ${missing.join(', ')}`;

/** Mensajes de error de una validación fallida, listos para stderr. */
export function validationErrorOutput(validation: Extract<Validation, { ok: false }>): string {
	return lines([`${CONFIG_FILE} tiene errores:`, ...validation.errors.map((e) => `  ${e}`)]);
}

export function runValidar(cwd: string): RunResult {
	const validation = validateRepo(cwd);
	if (!validation.ok) {
		return {
			code: 1,
			stdout: '',
			stderr: validationErrorOutput(validation) + lines(validation.warnings)
		};
	}
	const { config } = validation;
	const specs = config.etapas.reduce((n, e) => n + e.specs.length, 0);
	const etapas = config.etapas.length;
	return {
		code: 0,
		stdout: `Configuración válida: ${specs} ${specs === 1 ? 'spec' : 'specs'} en ${etapas} ${etapas === 1 ? 'etapa' : 'etapas'}.\n`,
		stderr: lines(validation.warnings)
	};
}
