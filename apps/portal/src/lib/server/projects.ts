// Proyectos visibles para una persona (FR-016, FR-018). Las consultas filtran por membresía en SQL:
// quitar a alguien de un proyecto surte efecto en la siguiente petición (FR-019).
import { projectProgress, type GroupProgress, type SpecStateLike } from '@avances/core';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from './db/index.js';
import { clients, projectMembers, projects, specStates } from './db/schema.js';
import { parseStoredConfig } from './ingest/plan.js';
import type { AuthUser } from './auth/types.js';

export interface ProjectAccess {
	id: string;
	slug: string;
	name: string;
	status: 'active' | 'finished';
	closedAt: Date | null;
	clientName: string;
}

export interface ProjectListItem extends ProjectAccess {
	/** Avance actual del proyecto (mismo cálculo que el reporte); `null` si aún no hay plan. */
	progress: GroupProgress | null;
}

/** Tope de parámetros por consulta `IN (...)` en D1 (decisión T130). */
const D1_IN_CHUNK_SIZE = 99;

const accessColumns = {
	id: projects.id,
	slug: projects.slug,
	name: projects.name,
	status: projects.status,
	closedAt: projects.closedAt,
	clientName: clients.name
};

/**
 * El proyecto `slug` si la persona es miembro o administradora; si no existe o no es miembro,
 * `null` (las rutas responden el mismo 404 en los dos casos). Una sola consulta.
 */
export async function findProjectAccess(
	db: Db,
	user: AuthUser,
	slug: string
): Promise<ProjectAccess | null> {
	const [row] = await db
		.select({ ...accessColumns, memberId: projectMembers.userId })
		.from(projects)
		.innerJoin(clients, eq(clients.id, projects.clientId))
		.leftJoin(
			projectMembers,
			and(eq(projectMembers.projectId, projects.id), eq(projectMembers.userId, user.id))
		)
		.where(eq(projects.slug, slug))
		.limit(1);
	if (!row || (!user.isAdmin && row.memberId === null)) return null;
	return {
		id: row.id,
		slug: row.slug,
		name: row.name,
		status: row.status,
		closedAt: row.closedAt,
		clientName: row.clientName
	};
}

const byName = (column: typeof projects.name | typeof clients.name) =>
	asc(sql`${column} collate nocase`);

/**
 * Proyectos de la persona con su avance actual (sin `items_json`, en trozos de 99 ids por T130).
 * Para un administrador, todos los del portal ordenados por cliente y nombre (decisión T32).
 */
export async function listProjectsForUser(db: Db, user: AuthUser): Promise<ProjectListItem[]> {
	const listColumns = { ...accessColumns, configJson: projects.configJson };
	const rows = user.isAdmin
		? await db
				.select(listColumns)
				.from(projects)
				.innerJoin(clients, eq(clients.id, projects.clientId))
				.orderBy(byName(clients.name), byName(projects.name))
		: await db
				.select(listColumns)
				.from(projects)
				.innerJoin(clients, eq(clients.id, projects.clientId))
				.innerJoin(
					projectMembers,
					and(eq(projectMembers.projectId, projects.id), eq(projectMembers.userId, user.id))
				)
				.orderBy(byName(projects.name));

	if (rows.length === 0) return [];

	const configsByProject = new Map<string, ReturnType<typeof parseStoredConfig>>();
	const configuredIds: string[] = [];
	for (const row of rows) {
		const parsed = parseStoredConfig(row.configJson);
		configsByProject.set(row.id, parsed);
		if (parsed) configuredIds.push(row.id);
	}

	const statesByProject = new Map<string, Map<string, SpecStateLike>>();
	for (let offset = 0; offset < configuredIds.length; offset += D1_IN_CHUNK_SIZE) {
		const chunk = configuredIds.slice(offset, offset + D1_IN_CHUNK_SIZE);
		// Sin `items_json`: la portada nunca lee texto de tareas (contracts/paginas.md).
		const stateRows = await db
			.select({
				projectId: specStates.projectId,
				specId: specStates.specId,
				status: specStates.status,
				total: specStates.tasksTotal,
				done: specStates.tasksDone
			})
			.from(specStates)
			.where(inArray(specStates.projectId, chunk));

		for (const s of stateRows) {
			let map = statesByProject.get(s.projectId);
			if (!map) {
				map = new Map<string, SpecStateLike>();
				statesByProject.set(s.projectId, map);
			}
			map.set(s.specId, { status: s.status, total: s.total, done: s.done });
		}
	}

	return rows.map(({ configJson: _unused, ...access }) => {
		void _unused;
		const config = configsByProject.get(access.id);
		const progress = config
			? projectProgress(config, statesByProject.get(access.id) ?? new Map())
			: null;
		return { ...access, progress };
	});
}
