// Lo que la administración sabe de cada proyecto (spec 012, data-model.md `ProjectFacts`). El inicio y
// la página del proyecto leen con la misma función, así los dos dicen lo mismo.
//
// Una sola tanda (`db.batch`) con `JOIN` y `GROUP BY`, sin listas de ids (T171), sin `items_json` y sin
// `snapshots`. El porcentaje y la fecha salen de lo mismo que el reporte del cliente.
import {
	projectProgress,
	type GroupProgress,
	type ProjectStatusValue,
	type SpecStateLike
} from '@avances/core';
import { and, asc, count, eq, isNull, sql, type SQL } from 'drizzle-orm';
import type { Db } from '#lib/server/db/index.js';
import {
	clients,
	githubConnections,
	ingestTokens,
	projectMembers,
	projects,
	specStates,
	user
} from '#lib/server/db/schema.js';
import { currentReadError, type GithubSectionError } from '#lib/server/github/section.js';
import { parseStoredConfig } from '#lib/server/ingest/plan.js';
import { latestDate } from '#lib/server/report.js';

export interface ProjectPeople {
	/** Con acceso, administradores incluidos. */
	total: number;
	/** Con acceso y sin permiso de administrador. */
	clients: number;
	/** De los clientes, cuántos han entrado alguna vez. */
	entered: number;
	/** La primera invitación a un cliente. */
	firstInvitedAt: Date | null;
}

export interface ProjectConnection {
	repoFullName: string;
	status: 'active' | 'no_access';
	/** El error vigente, con una lectura cortada incluida. */
	error: GithubSectionError | null;
	lastErrorAt: Date | null;
	connectedAt: Date;
	lastReadAt: Date | null;
}

export interface ProjectFacts {
	id: string;
	slug: string;
	name: string;
	clientName: string;
	status: ProjectStatusValue;
	closedAt: Date | null;
	createdAt: Date;
	/** `null` mientras no haya llegado una configuración legible. */
	progress: GroupProgress | null;
	lastUpdatedAt: Date | null;
	people: ProjectPeople;
	activeKeys: { count: number; firstCreatedAt: Date | null };
	connection: ProjectConnection | null;
}

/** Todos los proyectos de un estado, o uno solo. */
export type FactsFilter = { status: ProjectStatusValue } | { projectId: string };

const NO_PEOPLE: ProjectPeople = { total: 0, clients: 0, entered: 0, firstInvitedAt: null };

const toDate = (ms: number | null): Date | null => (ms === null ? null : new Date(ms));

export async function loadProjectFacts(
	db: Db,
	now: Date,
	filter: FactsFilter
): Promise<ProjectFacts[]> {
	const where: SQL =
		'status' in filter ? eq(projects.status, filter.status) : eq(projects.id, filter.projectId);
	const isClient = sql`coalesce(${user.isAdmin}, 0) = 0`;

	const [projectRows, stateRows, peopleRows, keyRows, connectionRows] = await db.batch([
		db
			.select({
				id: projects.id,
				slug: projects.slug,
				name: projects.name,
				// Con alias: en un `batch`, D1 devuelve objetos y dos columnas `name` se pisarían.
				clientName: sql<string>`${clients.name}`.as('client_name'),
				status: projects.status,
				closedAt: projects.closedAt,
				createdAt: projects.createdAt,
				configJson: projects.configJson,
				configReceivedAt: projects.configReceivedAt
			})
			.from(projects)
			.innerJoin(clients, eq(clients.id, projects.clientId))
			.where(where)
			.orderBy(asc(sql`${projects.name} collate nocase`), asc(projects.slug)),
		db
			.select({
				projectId: specStates.projectId,
				specId: specStates.specId,
				status: specStates.status,
				total: specStates.tasksTotal,
				done: specStates.tasksDone,
				updatedAt: specStates.updatedAt
			})
			.from(specStates)
			.innerJoin(projects, eq(projects.id, specStates.projectId))
			.where(where),
		db
			.select({
				projectId: projectMembers.projectId,
				total: count(),
				clients: sql<number>`sum(CASE WHEN ${isClient} THEN 1 ELSE 0 END)`,
				entered: sql<number>`sum(CASE WHEN ${isClient} AND ${user.emailVerified} = 1 THEN 1 ELSE 0 END)`,
				firstInvitedAt: sql<
					number | null
				>`min(CASE WHEN ${isClient} THEN ${projectMembers.createdAt} END)`
			})
			.from(projectMembers)
			.innerJoin(user, eq(user.id, projectMembers.userId))
			.innerJoin(projects, eq(projects.id, projectMembers.projectId))
			.where(where)
			.groupBy(projectMembers.projectId),
		db
			.select({
				projectId: ingestTokens.projectId,
				count: count(),
				firstCreatedAt: sql<number>`min(${ingestTokens.createdAt})`
			})
			.from(ingestTokens)
			.innerJoin(projects, eq(projects.id, ingestTokens.projectId))
			.where(and(where, isNull(ingestTokens.revokedAt)))
			.groupBy(ingestTokens.projectId),
		db
			.select({
				projectId: githubConnections.projectId,
				repoFullName: githubConnections.repoFullName,
				status: githubConnections.status,
				connectedAt: githubConnections.connectedAt,
				lastReadAt: githubConnections.lastReadAt,
				readStartedAt: githubConnections.readStartedAt,
				lastErrorCode: githubConnections.lastErrorCode,
				lastErrorDetail: githubConnections.lastErrorDetail,
				lastErrorAt: githubConnections.lastErrorAt
			})
			.from(githubConnections)
			.innerJoin(projects, eq(projects.id, githubConnections.projectId))
			.where(where)
	]);

	const states = new Map<string, { byId: Map<string, SpecStateLike>; dates: Date[] }>();
	for (const row of stateRows) {
		let entry = states.get(row.projectId);
		if (!entry) states.set(row.projectId, (entry = { byId: new Map(), dates: [] }));
		entry.byId.set(row.specId, { status: row.status, total: row.total, done: row.done });
		entry.dates.push(row.updatedAt);
	}
	const people = new Map(peopleRows.map((row) => [row.projectId, row]));
	const keys = new Map(keyRows.map((row) => [row.projectId, row]));
	const connections = new Map(connectionRows.map((row) => [row.projectId, row]));

	return projectRows.map(({ configJson, configReceivedAt, ...project }) => {
		const config = parseStoredConfig(configJson);
		const state = states.get(project.id);
		const members = people.get(project.id);
		const key = keys.get(project.id);
		const connection = connections.get(project.id);
		return {
			...project,
			progress: config ? projectProgress(config, state?.byId ?? new Map()) : null,
			lastUpdatedAt: config ? latestDate([configReceivedAt, ...(state?.dates ?? [])]) : null,
			people: members
				? {
						total: members.total,
						clients: members.clients,
						entered: members.entered,
						firstInvitedAt: toDate(members.firstInvitedAt)
					}
				: NO_PEOPLE,
			activeKeys: {
				count: key?.count ?? 0,
				firstCreatedAt: toDate(key?.firstCreatedAt ?? null)
			},
			connection: connection
				? {
						repoFullName: connection.repoFullName,
						status: connection.status,
						error: currentReadError(connection, now.getTime()),
						lastErrorAt: connection.lastErrorAt,
						connectedAt: connection.connectedAt,
						lastReadAt: connection.lastReadAt
					}
				: null
		};
	});
}
