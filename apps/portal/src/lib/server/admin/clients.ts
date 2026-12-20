// Servicios de clientes: crear, renombrar y listar (US2, US8; data-model.md, contracts/services.md).
import {
	clientSlugSchema,
	createClientBodySchema,
	displayNameSchema,
	newId,
	type CreateClientBody,
	type ProjectStatusValue
} from '@avances/core';
import { asc, count, eq, sql } from 'drizzle-orm';
import { clients, projectMembers, projects } from '#lib/server/db/schema.js';
import type { AdminDeps } from './deps.js';
import { AdminError } from './errors.js';

export interface ProjectSummaryRecord {
	slug: string;
	name: string;
	status: ProjectStatusValue;
	closedAt: Date | null;
	memberCount: number;
	createdAt: Date;
}

export interface ClientWithProjectsRecord extends ClientRecord {
	projects: ProjectSummaryRecord[];
}

export interface ClientRecord {
	slug: string;
	name: string;
	createdAt: Date;
}

export interface RenameClientResult {
	client: ClientRecord;
	previousName: string;
	changed: boolean;
}

export async function listClients({
	db
}: Pick<AdminDeps, 'db'>): Promise<ClientWithProjectsRecord[]> {
	const [clientRows, projectRows] = await db.batch([
		db
			.select({
				id: clients.id,
				slug: clients.slug,
				name: clients.name,
				createdAt: clients.createdAt
			})
			.from(clients)
			.orderBy(asc(sql`${clients.name} collate nocase`), asc(clients.slug)),
		db
			.select({
				clientId: projects.clientId,
				slug: projects.slug,
				name: projects.name,
				status: projects.status,
				closedAt: projects.closedAt,
				createdAt: projects.createdAt,
				memberCount: count(projectMembers.userId)
			})
			.from(projects)
			.leftJoin(projectMembers, eq(projectMembers.projectId, projects.id))
			.groupBy(projects.id)
			.orderBy(asc(sql`${projects.name} collate nocase`), asc(projects.slug))
	]);

	const byClient = new Map<string, ProjectSummaryRecord[]>();
	for (const row of projectRows) {
		const list = byClient.get(row.clientId) ?? [];
		list.push({
			slug: row.slug,
			name: row.name,
			status: row.status,
			closedAt: row.closedAt,
			memberCount: Number(row.memberCount),
			createdAt: row.createdAt
		});
		byClient.set(row.clientId, list);
	}

	return clientRows.map((c) => ({
		slug: c.slug,
		name: c.name,
		createdAt: c.createdAt,
		projects: byClient.get(c.id) ?? []
	}));
}

export async function createClient(
	{ db, now }: Pick<AdminDeps, 'db' | 'now'>,
	input: CreateClientBody
): Promise<ClientRecord> {
	const parsed = createClientBodySchema.safeParse(input);
	if (!parsed.success) throw new AdminError('invalid_body');
	const { slug, name } = parsed.data;

	const [created] = await db
		.insert(clients)
		.values({ id: newId(), slug, name, createdAt: now() })
		.onConflictDoNothing({ target: clients.slug })
		.returning({ slug: clients.slug, name: clients.name, createdAt: clients.createdAt });

	if (!created) throw new AdminError('client_exists');
	return created;
}

export async function renameClient(
	{ db }: Pick<AdminDeps, 'db'>,
	slug: string,
	rawName: string
): Promise<RenameClientResult> {
	if (!clientSlugSchema.safeParse(slug).success) {
		throw new AdminError('client_not_found');
	}
	const parsedName = displayNameSchema.safeParse(rawName);
	if (!parsedName.success) throw new AdminError('invalid_body');
	const name = parsedName.data;

	const [existing] = await db
		.select({
			id: clients.id,
			slug: clients.slug,
			name: clients.name,
			createdAt: clients.createdAt
		})
		.from(clients)
		.where(eq(clients.slug, slug))
		.limit(1);

	if (!existing) throw new AdminError('client_not_found');

	if (existing.name === name) {
		return {
			client: { slug: existing.slug, name: existing.name, createdAt: existing.createdAt },
			previousName: existing.name,
			changed: false
		};
	}

	await db.update(clients).set({ name }).where(eq(clients.id, existing.id));
	return {
		client: { slug: existing.slug, name, createdAt: existing.createdAt },
		previousName: existing.name,
		changed: true
	};
}
