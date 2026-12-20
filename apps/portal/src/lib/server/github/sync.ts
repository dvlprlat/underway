// Instalaciones y repos disponibles (spec 009, R7, R10, T112, T114, T123).
//
// El portal guarda en D1 las instalaciones de la App y sus repos, para que la página del proyecto no
// llame a GitHub al cargar. «Actualizar lista» vuelve a sincronizar todo desde la API
// (`syncInstallations`); los avisos de instalación aplican los mismos cambios uno por uno.
//
// Regla del mismo dueño (T123): una conexión guarda la cuenta dueña al conectar (`owner_id`). Si su repo
// aparece bajo otra cuenta, la conexión pasa a `no_access` con `owner_changed`; si vuelve bajo la misma
// cuenta, se reactiva con `needs_full_read` (la lectura completa llega con el siguiente push o con
// «Volver a leer todo»). Cada fila se escribe con su propia sentencia, así ninguna consulta pasa los
// 100 parámetros de D1 (V12), y todo va en un solo `db.batch()`.
import { eq } from 'drizzle-orm';
import {
	githubConnections,
	githubInstallations,
	githubRepositories
} from '#lib/server/db/schema.js';
import { createGithubClient } from './client.js';
import type { GithubDeps } from './deps.js';

type Db = GithubDeps['db'];
type Statement = Parameters<Db['batch']>[0][number];

export interface SeenInstallation {
	id: number;
	account: { id: number; login: string; type: 'User' | 'Organization' };
	suspended: boolean;
}

export interface SeenRepo {
	id: number;
	fullName: string;
	/** Cuenta dueña del repo (la de la instalación). */
	ownerId: number;
	installationId: number;
}

function installationUpsert(
	db: Db,
	installation: SeenInstallation,
	status: 'active' | 'suspended' | 'deleted',
	now: Date
) {
	return db
		.insert(githubInstallations)
		.values({
			id: installation.id,
			accountLogin: installation.account.login,
			accountId: installation.account.id,
			accountType: installation.account.type,
			status,
			createdAt: now,
			updatedAt: now
		})
		.onConflictDoUpdate({
			target: githubInstallations.id,
			set: {
				accountLogin: installation.account.login,
				accountId: installation.account.id,
				accountType: installation.account.type,
				status,
				updatedAt: now
			}
		});
}

/** Guarda la instalación sin cambiar su `status` si ya existía (activa si es nueva). */
function installationTouch(db: Db, installation: SeenInstallation, now: Date) {
	return db
		.insert(githubInstallations)
		.values({
			id: installation.id,
			accountLogin: installation.account.login,
			accountId: installation.account.id,
			accountType: installation.account.type,
			status: 'active',
			createdAt: now,
			updatedAt: now
		})
		.onConflictDoUpdate({
			target: githubInstallations.id,
			set: {
				accountLogin: installation.account.login,
				accountId: installation.account.id,
				accountType: installation.account.type,
				updatedAt: now
			}
		});
}

function repoUpsert(db: Db, repo: SeenRepo, available: boolean, now: Date) {
	return db
		.insert(githubRepositories)
		.values({
			id: repo.id,
			installationId: repo.installationId,
			fullName: repo.fullName,
			available,
			updatedAt: now
		})
		.onConflictDoUpdate({
			target: githubRepositories.id,
			set: {
				installationId: repo.installationId,
				fullName: repo.fullName,
				available,
				updatedAt: now
			}
		});
}

function markRepoUnavailable(db: Db, repoId: number, now: Date) {
	return db
		.update(githubRepositories)
		.set({ available: false, updatedAt: now })
		.where(eq(githubRepositories.id, repoId));
}

type ConnectionRow = Pick<
	typeof githubConnections.$inferSelect,
	'id' | 'repoId' | 'ownerId' | 'status' | 'installationId' | 'repoFullName'
>;

async function connectionsByRepo(db: Db): Promise<Map<number, ConnectionRow>> {
	const rows = await db
		.select({
			id: githubConnections.id,
			repoId: githubConnections.repoId,
			ownerId: githubConnections.ownerId,
			status: githubConnections.status,
			installationId: githubConnections.installationId,
			repoFullName: githubConnections.repoFullName
		})
		.from(githubConnections);
	return new Map(rows.map((row) => [row.repoId, row]));
}

/**
 * La conexión de un repo que la App puede leer (otra vez): mismo dueño → `active` (con lectura completa
 * pendiente si venía de `no_access`); otro dueño → `no_access` con `owner_changed`.
 */
export function repoAvailableStatements(
	db: Db,
	connection: ConnectionRow,
	repo: SeenRepo,
	now: Date
): Statement[] {
	const where = eq(githubConnections.id, connection.id);
	if (repo.ownerId !== connection.ownerId) {
		return [
			db
				.update(githubConnections)
				.set({
					status: 'no_access',
					lastErrorCode: 'owner_changed',
					lastErrorDetail: null,
					lastErrorAt: now,
					needsFullRead: true
				})
				.where(where)
		];
	}
	const refresh = { installationId: repo.installationId, repoFullName: repo.fullName };
	if (connection.status === 'no_access') {
		return [
			db
				.update(githubConnections)
				.set({ ...refresh, status: 'active', needsFullRead: true })
				.where(where)
		];
	}
	return [db.update(githubConnections).set(refresh).where(where)];
}

/** La conexión de un repo que la App ya no puede leer pasa a `no_access`; el avance no se toca. */
export function repoUnavailableStatements(db: Db, connection: ConnectionRow): Statement[] {
	if (connection.status === 'no_access') return [];
	return [
		db
			.update(githubConnections)
			.set({ status: 'no_access' })
			.where(eq(githubConnections.id, connection.id))
	];
}

/** Lee de GitHub las instalaciones y sus repos y deja D1 igual (R7, botón «Actualizar lista»). */
export async function syncInstallations(
	deps: GithubDeps
): Promise<{ installations: number; repos: number }> {
	if (!deps.config) throw new Error('syncInstallations sin App configurada');
	const client = createGithubClient({ fetch: deps.fetch, config: deps.config, now: deps.now });
	const { db } = deps;

	const installations = await client.listInstallations();
	const seenRepos = new Map<number, SeenRepo>();
	for (const installation of installations) {
		if (installation.suspended) continue;
		// Token sin repos fijos y solo `metadata` (T127): alcanza para listar.
		const token = await client.installationToken(installation.id);
		for (const repo of await client.listInstallationRepos(token)) {
			seenRepos.set(repo.id, {
				id: repo.id,
				fullName: repo.fullName,
				ownerId: repo.owner.id,
				installationId: installation.id
			});
		}
	}

	const now = new Date(deps.now());
	const [storedInstallations, storedRepos, connections] = await Promise.all([
		db.select({ id: githubInstallations.id }).from(githubInstallations),
		db.select({ id: githubRepositories.id }).from(githubRepositories),
		connectionsByRepo(db)
	]);
	const listed = new Set(installations.map((i) => i.id));

	const statements: Statement[] = [];
	for (const installation of installations) {
		statements.push(
			installationUpsert(db, installation, installation.suspended ? 'suspended' : 'active', now)
		);
	}
	for (const { id } of storedInstallations) {
		if (!listed.has(id)) {
			statements.push(
				db
					.update(githubInstallations)
					.set({ status: 'deleted', updatedAt: now })
					.where(eq(githubInstallations.id, id))
			);
		}
	}
	for (const repo of seenRepos.values()) statements.push(repoUpsert(db, repo, true, now));
	for (const { id } of storedRepos) {
		if (!seenRepos.has(id)) statements.push(markRepoUnavailable(db, id, now));
	}
	for (const [repoId, connection] of connections) {
		const repo = seenRepos.get(repoId);
		statements.push(
			...(repo
				? repoAvailableStatements(db, connection, repo, now)
				: repoUnavailableStatements(db, connection))
		);
	}
	if (statements.length > 0) {
		await db.batch(statements as [Statement, ...Statement[]]);
	}
	return { installations: installations.length, repos: seenRepos.size };
}

export { connectionsByRepo, installationUpsert, markRepoUnavailable, repoUpsert };

/** Lo que usa `applyInstallationEvent` de un aviso `installation` o `installation_repositories`. */
export interface InstallationNotice {
	event: 'installation' | 'installation_repositories';
	action: string;
	installation: { id: number; account: { id: number; login: string; type: string } };
	/** `installation.created`: repos elegidos al instalar. */
	repositories?: { id: number; full_name: string }[];
	repositoriesAdded?: { id: number; full_name: string }[];
	repositoriesRemoved?: { id: number; full_name: string }[];
}

/**
 * Aplica un aviso de instalación (R10, T114) antes de responder: escrituras cortas en D1, sin llamar a
 * GitHub. Una reactivación no lee: marca `needs_full_read` (la lectura llega con el siguiente push o
 * «Volver a leer todo»). Un repo que vuelve bajo otra cuenta queda `no_access` con `owner_changed`.
 */
export async function applyInstallationEvent(
	deps: Pick<GithubDeps, 'db' | 'now'>,
	notice: InstallationNotice
): Promise<void> {
	const { db } = deps;
	const now = new Date(deps.now());
	const account = {
		id: notice.installation.account.id,
		login: notice.installation.account.login,
		type:
			notice.installation.account.type === 'Organization'
				? ('Organization' as const)
				: ('User' as const)
	};
	const installation: SeenInstallation = { id: notice.installation.id, account, suspended: false };
	const seen = (repo: { id: number; full_name: string }): SeenRepo => ({
		id: repo.id,
		fullName: repo.full_name,
		ownerId: account.id,
		installationId: installation.id
	});
	const connections = await connectionsByRepo(db);
	const reposOfInstallation = async () =>
		db
			.select({ id: githubRepositories.id, fullName: githubRepositories.fullName })
			.from(githubRepositories)
			.where(eq(githubRepositories.installationId, installation.id));

	const statements: Statement[] = [];
	const available = (repos: SeenRepo[]) => {
		for (const repo of repos) {
			statements.push(repoUpsert(db, repo, true, now));
			const connection = connections.get(repo.id);
			if (connection) statements.push(...repoAvailableStatements(db, connection, repo, now));
		}
	};
	const unavailable = (repoIds: number[]) => {
		for (const id of repoIds) {
			statements.push(markRepoUnavailable(db, id, now));
			const connection = connections.get(id);
			if (connection) statements.push(...repoUnavailableStatements(db, connection));
		}
	};
	/** Repos de la instalación según D1, más los de conexiones que entraron por ella. */
	const installationRepoIds = async () => {
		const ids = new Set((await reposOfInstallation()).map((r) => r.id));
		for (const connection of connections.values()) {
			if (connection.installationId === installation.id) ids.add(connection.repoId);
		}
		return [...ids];
	};

	if (notice.event === 'installation') {
		switch (notice.action) {
			case 'created':
				statements.push(installationUpsert(db, installation, 'active', now));
				available((notice.repositories ?? []).map(seen));
				break;
			case 'deleted':
				statements.push(installationUpsert(db, installation, 'deleted', now));
				unavailable(await installationRepoIds());
				break;
			case 'suspend':
				statements.push(installationUpsert(db, installation, 'suspended', now));
				unavailable(await installationRepoIds());
				break;
			case 'unsuspend':
				statements.push(installationUpsert(db, installation, 'active', now));
				available(
					(await reposOfInstallation()).map((r) => seen({ id: r.id, full_name: r.fullName }))
				);
				break;
			default:
				// `new_permissions_accepted` y otros: solo la fecha (y la cuenta, por si cambió su nombre).
				statements.push(installationTouch(db, installation, now));
				break;
		}
	} else {
		statements.push(installationTouch(db, installation, now));
		if (notice.action === 'added') available((notice.repositoriesAdded ?? []).map(seen));
		if (notice.action === 'removed') {
			unavailable((notice.repositoriesRemoved ?? []).map((r) => r.id));
		}
	}
	if (statements.length > 0) await db.batch(statements as [Statement, ...Statement[]]);
}
