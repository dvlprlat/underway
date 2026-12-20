// Servicios de proyectos: crear, renombrar y cambiar estado (US2, US5; data-model.md, T41, T63).
import {
	createProjectBodySchema,
	projectSlugSchema,
	updateProjectBodySchema,
	type CreateProjectBody,
	type ProjectStatusValue,
	type UpdateProjectBody
} from '@avances/core';
import { newId } from '@avances/core';
import { eq } from 'drizzle-orm';
import { clients, projects } from '#lib/server/db/schema.js';
import type { AdminDeps } from './deps.js';
import { AdminError } from './errors.js';

export interface ProjectRecord {
	slug: string;
	name: string;
	clientSlug: string;
	status: ProjectStatusValue;
	closedAt: Date | null;
	createdAt: Date;
}

export interface UpdateProjectResult {
	project: ProjectRecord;
	previousName: string;
	changed: { status: boolean; name: boolean };
}

export async function createProject(
	{ db, now }: Pick<AdminDeps, 'db' | 'now'>,
	input: CreateProjectBody
): Promise<ProjectRecord> {
	const parsed = createProjectBodySchema.safeParse(input);
	if (!parsed.success) throw new AdminError('invalid_body');
	const { clientSlug, slug, name } = parsed.data;

	const [client] = await db
		.select({ id: clients.id, slug: clients.slug })
		.from(clients)
		.where(eq(clients.slug, clientSlug))
		.limit(1);
	if (!client) throw new AdminError('client_not_found');

	const createdAt = now();
	const [created] = await db
		.insert(projects)
		.values({
			id: newId(),
			clientId: client.id,
			slug,
			name,
			status: 'active',
			closedAt: null,
			configJson: null,
			configReceivedAt: null,
			createdAt
		})
		.onConflictDoNothing({ target: projects.slug })
		.returning({
			slug: projects.slug,
			name: projects.name,
			status: projects.status,
			closedAt: projects.closedAt,
			createdAt: projects.createdAt
		});

	if (!created) throw new AdminError('project_exists');
	return { ...created, clientSlug: client.slug };
}

export async function updateProject(
	{ db, now }: Pick<AdminDeps, 'db' | 'now'>,
	slug: string,
	input: UpdateProjectBody
): Promise<UpdateProjectResult> {
	if (!projectSlugSchema.safeParse(slug).success) {
		throw new AdminError('project_not_found');
	}
	const parsed = updateProjectBodySchema.safeParse(input);
	if (!parsed.success) throw new AdminError('invalid_body');
	const { name, status } = parsed.data;

	const [existing] = await db
		.select({
			id: projects.id,
			slug: projects.slug,
			name: projects.name,
			status: projects.status,
			closedAt: projects.closedAt,
			createdAt: projects.createdAt,
			clientSlug: clients.slug
		})
		.from(projects)
		.innerJoin(clients, eq(clients.id, projects.clientId))
		.where(eq(projects.slug, slug))
		.limit(1);

	if (!existing) throw new AdminError('project_not_found');

	const nameChanged = name !== undefined && name !== existing.name;
	const statusChanged = status !== undefined && status !== existing.status;

	const nextName = nameChanged ? name : existing.name;
	const nextStatus = statusChanged ? status : existing.status;
	const nextClosedAt = statusChanged
		? nextStatus === 'finished'
			? now()
			: null
		: existing.closedAt;

	if (nameChanged || statusChanged) {
		const patch: Partial<typeof projects.$inferInsert> = {};
		if (nameChanged) patch.name = nextName;
		if (statusChanged) {
			patch.status = nextStatus;
			patch.closedAt = nextClosedAt;
		}
		await db.update(projects).set(patch).where(eq(projects.id, existing.id));
	}

	return {
		project: {
			slug: existing.slug,
			name: nextName,
			clientSlug: existing.clientSlug,
			status: nextStatus,
			closedAt: nextClosedAt,
			createdAt: existing.createdAt
		},
		previousName: existing.name,
		changed: { status: statusChanged, name: nameChanged }
	};
}
