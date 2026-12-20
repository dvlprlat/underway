// Datos de GitHub en la D1 local para la prueba de navegador y Lighthouse (spec 009, T046): una
// instalación, repos disponibles y, si se pide, una conexión con error en un proyecto. Sin red: la App
// de prueba de `.dev.vars.e2e` nunca llama a GitHub en estas pruebas.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PORTAL_DIR = fileURLToPath(new URL('..', import.meta.url));

export const E2E_INSTALLATION = { id: 990_001, login: 'acme-e2e', type: 'Organization' } as const;
export const E2E_AVAILABLE = [
	{ id: 990_101, fullName: 'acme-e2e/tienda' },
	{ id: 990_102, fullName: 'acme-e2e/blog' }
] as const;

const q = (value: string) => `'${value.replaceAll("'", "''")}'`;

function executeLocal(sql: string): void {
	execFileSync('pnpm', ['exec', 'wrangler', 'd1', 'execute', 'DB', '--local', '--command', sql], {
		cwd: PORTAL_DIR,
		stdio: ['ignore', 'pipe', 'pipe']
	});
}

/** Instalación y repos disponibles (repetible). */
export function seedGithubInstallation(): void {
	const now = Date.now();
	executeLocal(
		[
			`INSERT OR REPLACE INTO github_installations (id, account_login, account_id, account_type, status, created_at, updated_at) VALUES (${E2E_INSTALLATION.id}, ${q(E2E_INSTALLATION.login)}, 990000, ${q(E2E_INSTALLATION.type)}, 'active', ${now}, ${now});`,
			...E2E_AVAILABLE.map(
				(repo) =>
					`INSERT OR REPLACE INTO github_repositories (id, installation_id, full_name, available, updated_at) VALUES (${repo.id}, ${E2E_INSTALLATION.id}, ${q(repo.fullName)}, 1, ${now});`
			)
		].join(' ')
	);
}

/**
 * Conexión del proyecto `projectSlug` a un repo propio de esta corrida, con un error de cobertura.
 * Devuelve el nombre del repo conectado.
 */
export function seedGithubConnectionWithError(projectSlug: string, runId: number): string {
	seedGithubInstallation();
	const now = Date.now();
	const repoId = 991_000_000 + (runId % 1_000_000);
	const fullName = `acme-e2e/repo-${repoId}`;
	executeLocal(
		[
			`INSERT OR REPLACE INTO github_repositories (id, installation_id, full_name, available, updated_at) VALUES (${repoId}, ${E2E_INSTALLATION.id}, ${q(fullName)}, 1, ${now});`,
			`INSERT INTO github_connections (id, project_id, repo_id, owner_id, installation_id, repo_full_name, default_branch, status, needs_full_read, connected_at, last_attempt_at, last_error_code, last_error_detail, last_error_at) SELECT ${q(`e2e-conn-${repoId}`)}, id, ${repoId}, 990000, ${E2E_INSTALLATION.id}, ${q(fullName)}, 'main', 'active', 1, ${now}, ${now}, 'coverage_missing', ${q('{"specs":["003-falta"]}')}, ${now} FROM projects WHERE slug = ${q(projectSlug)};`
		].join(' ')
	);
	return fullName;
}
