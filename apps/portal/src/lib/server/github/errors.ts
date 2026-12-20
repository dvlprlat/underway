// Códigos de una lectura fallida (spec 009, R11). Se guardan en `github_connections.last_error_code`
// y la página los traduce con Paraglide (`admin_github_error_<código>`).
export const READ_ERROR_CODES = [
	'config_missing',
	'config_invalid',
	'coverage_missing',
	'project_mismatch',
	'unknown_spec',
	'limits_exceeded',
	'tree_truncated',
	'file_too_large',
	'unsupported_entry',
	'no_access',
	'owner_changed',
	'github_unavailable',
	'github_rate_limited',
	'app_misconfigured',
	'timeout',
	'internal_error'
] as const;
export type ReadErrorCode = (typeof READ_ERROR_CODES)[number];

/**
 * Lectura que no se puede completar. `detail` va a `last_error_detail` (≤ 2 KB): rutas, ids de spec o
 * líneas de error de YAML, nunca contenido de archivos, tokens ni llaves.
 */
export class ReadFailure extends Error {
	readonly code: ReadErrorCode;
	readonly detail: unknown;
	constructor(code: ReadErrorCode, detail?: unknown) {
		super(`Lectura de GitHub: ${code}`);
		this.name = 'ReadFailure';
		this.code = code;
		this.detail = detail;
	}
}
