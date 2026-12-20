// Servicios de tokens de ingesta: crear, revocar y listar (US4, US8; T62, §11).
import { createIngestToken, newId, projectSlugSchema } from '@avances/core';
import { and, count, desc, eq, isNull, ne } from 'drizzle-orm';
import { ingestTokens, projects } from '#lib/server/db/schema.js';
import type { AdminDeps } from './deps.js';
import { AdminError } from './errors.js';

export interface TokenRecord {
	id: string;
	prefix: string;
	createdAt: Date;
	lastUsedAt: Date | null;
	revokedAt: Date | null;
}

export interface CreateTokenResult {
	id: string;
	token: string;
	prefix: string;
	createdAt: Date;
	otherActive: number;
}

export interface RevokeTokenResult {
	token: TokenRecord;
	changed: boolean;
}

/** Lista los tokens de un proyecto del más nuevo al más viejo, nunca con el token ni su hash (FR-026). */
export async function listTokens(
	{ db }: Pick<AdminDeps, 'db'>,
	projectSlug: string
): Promise<TokenRecord[]> {
	if (!projectSlugSchema.safeParse(projectSlug).success) {
		throw new AdminError('project_not_found');
	}
	const [project] = await db
		.select({ id: projects.id })
		.from(projects)
		.where(eq(projects.slug, projectSlug))
		.limit(1);
	if (!project) throw new AdminError('project_not_found');

	return db
		.select({
			id: ingestTokens.id,
			prefix: ingestTokens.prefix,
			createdAt: ingestTokens.createdAt,
			lastUsedAt: ingestTokens.lastUsedAt,
			revokedAt: ingestTokens.revokedAt
		})
		.from(ingestTokens)
		.where(eq(ingestTokens.projectId, project.id))
		.orderBy(desc(ingestTokens.createdAt), desc(ingestTokens.id));
}

/**
 * Genera un token nuevo para un proyecto sin revocar los anteriores (T62).
 * El token en claro solo existe en el resultado; en la base se guarda solo su hash SHA-256.
 */
export async function createToken(
	{ db, now }: Pick<AdminDeps, 'db' | 'now'>,
	projectSlug: string
): Promise<CreateTokenResult> {
	if (!projectSlugSchema.safeParse(projectSlug).success) {
		throw new AdminError('project_not_found');
	}
	const [project] = await db
		.select({ id: projects.id })
		.from(projects)
		.where(eq(projects.slug, projectSlug))
		.limit(1);
	if (!project) throw new AdminError('project_not_found');

	const generated = await createIngestToken();
	const id = newId();
	const createdAt = now();

	const [[inserted], [others]] = await db.batch([
		db
			.insert(ingestTokens)
			.values({
				id,
				projectId: project.id,
				tokenHash: generated.hash,
				prefix: generated.prefix,
				createdAt,
				lastUsedAt: null,
				revokedAt: null
			})
			.returning({
				id: ingestTokens.id,
				prefix: ingestTokens.prefix,
				createdAt: ingestTokens.createdAt
			}),
		db
			.select({ total: count() })
			.from(ingestTokens)
			.where(
				and(
					eq(ingestTokens.projectId, project.id),
					isNull(ingestTokens.revokedAt),
					ne(ingestTokens.id, id)
				)
			)
	]);

	if (!inserted) throw new Error('tokens: no se pudo insertar el token');
	return {
		id: inserted.id,
		token: generated.token,
		prefix: inserted.prefix,
		createdAt: inserted.createdAt,
		otherActive: Number(others?.total ?? 0)
	};
}

/**
 * Revoca un token por su identificador (FR-014). Revocar uno ya revocado no cambia su `revokedAt`.
 */
export async function revokeToken(
	{ db, now }: Pick<AdminDeps, 'db' | 'now'>,
	rawId: string
): Promise<RevokeTokenResult> {
	const id = rawId.trim();
	if (id.length === 0 || id.length > 64) {
		throw new AdminError('token_not_found');
	}

	const [updated] = await db
		.update(ingestTokens)
		.set({ revokedAt: now() })
		.where(and(eq(ingestTokens.id, id), isNull(ingestTokens.revokedAt)))
		.returning({
			id: ingestTokens.id,
			prefix: ingestTokens.prefix,
			createdAt: ingestTokens.createdAt,
			lastUsedAt: ingestTokens.lastUsedAt,
			revokedAt: ingestTokens.revokedAt
		});

	if (updated) {
		return { token: updated, changed: true };
	}

	const [existing] = await db
		.select({
			id: ingestTokens.id,
			prefix: ingestTokens.prefix,
			createdAt: ingestTokens.createdAt,
			lastUsedAt: ingestTokens.lastUsedAt,
			revokedAt: ingestTokens.revokedAt
		})
		.from(ingestTokens)
		.where(eq(ingestTokens.id, id))
		.limit(1);

	if (!existing) throw new AdminError('token_not_found');
	return { token: existing, changed: false };
}
