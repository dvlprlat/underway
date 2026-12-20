// Conexiones repo → proyecto (spec 009, FR-004, T101, T103, T123, T124). Solo el admin conecta, desde
// `/admin/proyectos/[slug]`; la página no llama a GitHub para listar (lee D1, R7).
//
// Un repo por proyecto y un proyecto por repo (unicidad de `github_connections.project_id` y
// `repo_id`). Desconectar borra solo la fila de la conexión: el avance guardado se conserva (T103).
import { newId } from '@avances/core';
import { and, asc, eq, isNull } from 'drizzle-orm';
import {
	githubConnections,
	githubInstallations,
	githubRepositories,
	projects
} from '#lib/server/db/schema.js';
import { AdminError } from '#lib/server/admin/errors.js';
import { isUniqueViolation } from '#lib/server/db/unique.js';
import type { GithubDeps } from './deps.js';

type Deps = Pick<GithubDeps, 'db' | 'now'>;
export type Connection = typeof githubConnections.$inferSelect;

export interface AvailableRepo {
	id: number;
	fullName: string;
	/** Cuenta dueña (usuario u organización), destacada en la lista (T124). */
	account: string;
	accountType: 'User' | 'Organization';
}

/** Repos que la App puede leer y que no están conectados a ningún proyecto. */
export async function listAvailableRepos(deps: Deps): Promise<AvailableRepo[]> {
	const rows = await deps.db
		.select({
			id: githubRepositories.id,
			fullName: githubRepositories.fullName,
			account: githubInstallations.accountLogin,
			accountType: githubInstallations.accountType
		})
		.from(githubRepositories)
		.innerJoin(githubInstallations, eq(githubInstallations.id, githubRepositories.installationId))
		.leftJoin(githubConnections, eq(githubConnections.repoId, githubRepositories.id))
		.where(
			and(
				eq(githubRepositories.available, true),
				eq(githubInstallations.status, 'active'),
				isNull(githubConnections.id)
			)
		)
		.orderBy(asc(githubInstallations.accountLogin), asc(githubRepositories.fullName));
	return rows;
}

export async function getConnection(deps: Deps, projectId: string): Promise<Connection | null> {
	const rows = await deps.db
		.select()
		.from(githubConnections)
		.where(eq(githubConnections.projectId, projectId))
		.limit(1);
	return rows[0] ?? null;
}

async function projectBySlug(deps: Deps, slug: string) {
	const rows = await deps.db
		.select({ id: projects.id })
		.from(projects)
		.where(eq(projects.slug, slug))
		.limit(1);
	const project = rows[0];
	if (!project) throw new AdminError('project_not_found');
	return project;
}

/**
 * Conecta un repo disponible al proyecto. Guarda la cuenta dueña al conectar (`owner_id`, T123). La
 * lectura completa la hace quien llama (la action, R3).
 */
export async function connectRepo(
	deps: Deps,
	projectSlug: string,
	repoId: number,
	userId: string
): Promise<Connection> {
	const project = await projectBySlug(deps, projectSlug);
	if (await getConnection(deps, project.id)) throw new AdminError('project_already_connected');

	const repos = await deps.db
		.select({
			id: githubRepositories.id,
			fullName: githubRepositories.fullName,
			available: githubRepositories.available,
			installationId: githubInstallations.id,
			installationStatus: githubInstallations.status,
			ownerId: githubInstallations.accountId
		})
		.from(githubRepositories)
		.innerJoin(githubInstallations, eq(githubInstallations.id, githubRepositories.installationId))
		.where(eq(githubRepositories.id, repoId))
		.limit(1);
	const repo = repos[0];
	if (!repo || !repo.available || repo.installationStatus !== 'active') {
		throw new AdminError('repo_not_available');
	}
	const taken = await deps.db
		.select({ id: githubConnections.id })
		.from(githubConnections)
		.where(eq(githubConnections.repoId, repoId))
		.limit(1);
	if (taken.length > 0) throw new AdminError('repo_already_connected');

	const connection: typeof githubConnections.$inferInsert = {
		id: newId(),
		projectId: project.id,
		repoId: repo.id,
		ownerId: repo.ownerId,
		installationId: repo.installationId,
		repoFullName: repo.fullName,
		status: 'active',
		connectedBy: userId,
		connectedAt: new Date(deps.now())
	};
	try {
		await deps.db.insert(githubConnections).values(connection);
	} catch (error) {
		// Dos admins a la vez: la unicidad de D1 decide.
		if (isUniqueViolation(error)) {
			throw new AdminError(
				(await getConnection(deps, project.id))
					? 'project_already_connected'
					: 'repo_already_connected'
			);
		}
		throw error;
	}
	const saved = await getConnection(deps, project.id);
	if (!saved) throw new Error('conexión no guardada');
	return saved;
}

/** Borra la conexión del proyecto. `false` si no había. El avance guardado no se toca (T103). */
export async function disconnectRepo(deps: Deps, projectSlug: string): Promise<boolean> {
	const project = await projectBySlug(deps, projectSlug);
	const deleted = await deps.db
		.delete(githubConnections)
		.where(eq(githubConnections.projectId, project.id))
		.returning({ id: githubConnections.id });
	return deleted.length > 0;
}
