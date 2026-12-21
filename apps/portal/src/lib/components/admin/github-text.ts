// Textos de errores de lectura de GitHub, ejemplo de `.avances.yml` y orden de la lista de repos
// (spec 009 R11; spec 012 contracts/textos.md y contracts/rutas.md). No importa nada de `lib/server`.
import { slugFromName } from '@avances/core';
import { m } from '#lib/paraglide/messages.js';

/** Forma mínima de un repo disponible, sin importar el módulo de servidor. */
export interface RepoOption {
	id: number;
	fullName: string;
	account: string;
	accountType: 'User' | 'Organization';
}

/** Cuántos repos se muestran arriba antes de plegar el resto en "Ver otros N repos". */
export const VISIBLE_REPOS_LIMIT = 8;

const ERROR_TEXT: Record<string, () => string> = {
	config_missing: () => m.admin_github_error_config_missing(),
	config_invalid: () => m.admin_github_error_config_invalid(),
	coverage_missing: () => m.admin_github_error_coverage_missing(),
	project_mismatch: () => m.admin_github_error_project_mismatch(),
	unknown_spec: () => m.admin_github_error_unknown_spec(),
	limits_exceeded: () => m.admin_github_error_limits_exceeded(),
	tree_truncated: () => m.admin_github_error_tree_truncated(),
	file_too_large: () => m.admin_github_error_file_too_large(),
	unsupported_entry: () => m.admin_github_error_unsupported_entry(),
	no_access: () => m.admin_github_error_no_access(),
	owner_changed: () => m.admin_github_error_owner_changed(),
	github_unavailable: () => m.admin_github_error_github_unavailable(),
	github_rate_limited: () => m.admin_github_error_github_rate_limited(),
	app_misconfigured: () => m.admin_github_error_app_misconfigured(),
	timeout: () => m.admin_github_error_timeout(),
	internal_error: () => m.admin_github_error_internal_error()
};

/** `true` si `detail` es el tope de lecturas en segundo plano (T125). */
export function isBackgroundLimit(detail: unknown): boolean {
	return typeof detail === 'object' && detail !== null && 'background' in detail;
}

/** Texto de un código de error de lectura; uno desconocido se trata como error interno. */
export function githubErrorText(code: string, _slug: string, detail: unknown = null): string {
	if (code === 'limits_exceeded' && isBackgroundLimit(detail)) {
		return m.admin_github_error_limits_background();
	}
	return (ERROR_TEXT[code] ?? ERROR_TEXT.internal_error)();
}

/**
 * Lista que acompaña al texto (specs sin entrada, líneas de YAML, rutas): solo textos que guardó el
 * portal en `last_error_detail`, nunca contenido de archivos.
 */
export function githubErrorList(detail: unknown): string[] {
	if (typeof detail !== 'object' || detail === null) return [];
	const record = detail as Record<string, unknown>;
	for (const key of ['specs', 'errors', 'entries', 'files']) {
		const value = record[key];
		if (Array.isArray(value))
			return value.filter((item): item is string => typeof item === 'string');
	}
	return [];
}

/**
 * Ejemplo mínimo y válido de `.avances.yml` para un proyecto (contracts/textos.md). Las claves de YAML
 * (`proyecto`, `etapas`, `nombre`, `specs`, `id`, `titulo`) son del formato y no cambian con el idioma;
 * los valores de muestra salen del catálogo (spec 014, FR-011).
 */
export function exampleAvancesYaml(slug: string): string {
	return [
		`proyecto: ${slug}`,
		'etapas:',
		`  - nombre: ${m.admin_github_example_stage_name()}`,
		'    specs:',
		`      - id: ${m.admin_github_example_spec_id()}`,
		`        titulo: ${m.admin_github_example_spec_title()}`
	].join('\n');
}

/** Parte después de `/` en `cuenta/repo`. */
export function repoShortName(fullName: string): string {
	const slash = fullName.indexOf('/');
	return slash === -1 ? fullName : fullName.slice(slash + 1);
}

function wordsOf(text: string): string[] {
	const slug = slugFromName(text);
	if (!slug) return [];
	return slug.split('-').filter((word) => word.length >= 3);
}

/**
 * Ordena los repos disponibles según contracts/rutas.md: primero los que comparten alguna palabra de
 * 3 letras o más (usando `slugFromName`) con el nombre del proyecto o del cliente; luego por cuenta
 * y nombre. Los primeros 8 quedan a la vista y el resto en `overflow`.
 */
export function orderAvailableRepos<T extends RepoOption>(
	repos: readonly T[],
	projectName: string,
	clientName: string
): { visible: T[]; overflow: T[] } {
	const keywords = new Set([...wordsOf(projectName), ...wordsOf(clientName)]);
	const matches = (repo: RepoOption) => {
		if (keywords.size === 0) return false;
		const tokens = [...wordsOf(repo.account), ...wordsOf(repoShortName(repo.fullName))];
		return tokens.some((word) => keywords.has(word));
	};

	const byAccountAndName = (a: RepoOption, b: RepoOption) =>
		a.account.localeCompare(b.account, 'es', { sensitivity: 'base' }) ||
		repoShortName(a.fullName).localeCompare(repoShortName(b.fullName), 'es', {
			sensitivity: 'base'
		}) ||
		a.id - b.id;

	const ranked = [...repos].sort((a, b) => {
		const ma = matches(a) ? 0 : 1;
		const mb = matches(b) ? 0 : 1;
		return ma - mb || byAccountAndName(a, b);
	});

	return {
		visible: ranked.slice(0, VISIBLE_REPOS_LIMIT),
		overflow: ranked.slice(VISIBLE_REPOS_LIMIT)
	};
}
