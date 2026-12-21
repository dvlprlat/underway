// Servicio de baja sin sesión y bajas por proyecto o globales (spec 013, data-model.md, FR-014 a FR-016).
// Nunca selecciona ni expone el correo de la persona: solo el nombre del proyecto.
import { and, asc, eq, sql } from 'drizzle-orm';
import type { Db } from '#lib/server/db/index.js';
import {
	clients,
	notificationGlobalOptouts,
	notificationOptouts,
	projectMembers,
	projectNotifications,
	projects,
	user
} from '#lib/server/db/schema.js';
import { isValidProjectSlug } from '../auth/normalize.js';
import { verifyUnsubscribeToken } from './token.js';

export type ProjectOptoutSource = 'link' | 'one_click' | 'portal';
export type GlobalOptoutSource = 'link' | 'portal';

export interface UnsubscribeTarget {
	userId: string;
	projectId: string;
	projectName: string;
}

/**
 * Valida el token firmado y comprueba que la persona siga siendo miembro del proyecto.
 * Token mal formado, firma inválida, proyecto inexistente o persona quitada devuelven el mismo `null`.
 */
export async function resolveUnsubscribeTarget(
	db: Db,
	secret: string | undefined,
	token: string | undefined
): Promise<UnsubscribeTarget | null> {
	const payload = await verifyUnsubscribeToken(secret, token);
	if (!payload) return null;

	const [row] = await db
		.select({
			userId: projectMembers.userId,
			projectId: projectMembers.projectId,
			projectName: projects.name
		})
		.from(projectMembers)
		.innerJoin(projects, eq(projects.id, projectMembers.projectId))
		.innerJoin(user, eq(user.id, projectMembers.userId))
		.where(
			and(
				eq(projectMembers.projectId, payload.projectId),
				eq(projectMembers.userId, payload.userId)
			)
		)
		.limit(1);

	return row ?? null;
}

/** Registra la baja de un proyecto (idempotente: repetirla conserva la fecha original). */
export async function optOutProject(
	db: Db,
	{
		userId,
		projectId,
		source,
		now = new Date()
	}: {
		userId: string;
		projectId: string;
		source: ProjectOptoutSource;
		now?: Date;
	}
): Promise<void> {
	await db
		.insert(notificationOptouts)
		.values({
			userId,
			projectId,
			source,
			createdAt: now
		})
		.onConflictDoNothing({
			target: [notificationOptouts.userId, notificationOptouts.projectId]
		});
}

/** Registra la baja de todos los proyectos presentes y futuros (idempotente). */
export async function optOutAll(
	db: Db,
	{
		userId,
		source,
		now = new Date()
	}: {
		userId: string;
		source: GlobalOptoutSource;
		now?: Date;
	}
): Promise<void> {
	await db
		.insert(notificationGlobalOptouts)
		.values({
			userId,
			source,
			createdAt: now
		})
		.onConflictDoNothing({
			target: notificationGlobalOptouts.userId
		});
}

export interface UserProjectEmailPreference {
	projectId: string;
	slug: string;
	name: string;
	clientName: string;
	notificationsEnabled: boolean;
	optedOutAt: Date | null;
}

export interface UserEmailPreferences {
	globalOptOutAt: Date | null;
	projects: UserProjectEmailPreference[];
}

export interface MemberProjectRef {
	id: string;
	slug: string;
	name: string;
	notificationsEnabled: boolean;
}

/**
 * Carga las preferencias de correo de una persona: solo los proyectos donde es miembro
 * (incluso si administra el portal, research R9 / T191).
 */
export async function loadUserEmailPreferences(
	db: Db,
	userId: string
): Promise<UserEmailPreferences> {
	const [globalRow] = await db
		.select({ createdAt: notificationGlobalOptouts.createdAt })
		.from(notificationGlobalOptouts)
		.where(eq(notificationGlobalOptouts.userId, userId))
		.limit(1);

	const rows = await db
		.select({
			projectId: projects.id,
			slug: projects.slug,
			name: projects.name,
			clientName: clients.name,
			enabled: projectNotifications.enabled,
			optedOutAt: notificationOptouts.createdAt
		})
		.from(projectMembers)
		.innerJoin(projects, eq(projects.id, projectMembers.projectId))
		.innerJoin(clients, eq(clients.id, projects.clientId))
		.leftJoin(projectNotifications, eq(projectNotifications.projectId, projects.id))
		.leftJoin(
			notificationOptouts,
			and(eq(notificationOptouts.projectId, projects.id), eq(notificationOptouts.userId, userId))
		)
		.where(eq(projectMembers.userId, userId))
		.orderBy(asc(sql`${projects.name} collate nocase`));

	return {
		globalOptOutAt: globalRow?.createdAt ?? null,
		projects: rows.map((row) => ({
			projectId: row.projectId,
			slug: row.slug,
			name: row.name,
			clientName: row.clientName,
			notificationsEnabled: Boolean(row.enabled),
			optedOutAt: row.optedOutAt ?? null
		}))
	};
}

/**
 * Busca un proyecto por `slug` exigiendo membresía directa (un admin no invitado recibe `null`).
 */
export async function findMemberProjectBySlug(
	db: Db,
	userId: string,
	slug: string
): Promise<MemberProjectRef | null> {
	if (!isValidProjectSlug(slug)) return null;

	const [row] = await db
		.select({
			id: projects.id,
			slug: projects.slug,
			name: projects.name,
			enabled: projectNotifications.enabled
		})
		.from(projectMembers)
		.innerJoin(projects, eq(projects.id, projectMembers.projectId))
		.leftJoin(projectNotifications, eq(projectNotifications.projectId, projects.id))
		.where(and(eq(projectMembers.userId, userId), eq(projects.slug, slug)))
		.limit(1);

	if (!row) return null;
	return {
		id: row.id,
		slug: row.slug,
		name: row.name,
		notificationsEnabled: Boolean(row.enabled)
	};
}

/** Máximo de filas por INSERT en `db.batch` para respetar el límite de parámetros de D1 (T130). */
const OPTOUT_BATCH_CHUNK = 20;

/**
 * Reactiva los correos de un proyecto. Si la persona tenía baja de todos, quita esa baja global y
 * deja bajas en todos sus demás proyectos actuales en un solo `db.batch` (research R9).
 */
export async function optInProject(
	db: Db,
	{
		userId,
		projectId,
		now = new Date()
	}: {
		userId: string;
		projectId: string;
		now?: Date;
	}
): Promise<void> {
	const [globalRow] = await db
		.select({ userId: notificationGlobalOptouts.userId })
		.from(notificationGlobalOptouts)
		.where(eq(notificationGlobalOptouts.userId, userId))
		.limit(1);

	const clearProject = db
		.delete(notificationOptouts)
		.where(
			and(eq(notificationOptouts.userId, userId), eq(notificationOptouts.projectId, projectId))
		);

	if (!globalRow) {
		await clearProject;
		return;
	}

	const memberRows = await db
		.select({ projectId: projectMembers.projectId })
		.from(projectMembers)
		.where(eq(projectMembers.userId, userId));

	const otherIds = memberRows.map((r) => r.projectId).filter((id) => id !== projectId);

	const clearGlobal = db
		.delete(notificationGlobalOptouts)
		.where(eq(notificationGlobalOptouts.userId, userId));

	const inserts = [];
	for (let offset = 0; offset < otherIds.length; offset += OPTOUT_BATCH_CHUNK) {
		const chunk = otherIds.slice(offset, offset + OPTOUT_BATCH_CHUNK);
		inserts.push(
			db
				.insert(notificationOptouts)
				.values(
					chunk.map((pid) => ({
						userId,
						projectId: pid,
						source: 'portal' as const,
						createdAt: now
					}))
				)
				.onConflictDoNothing({
					target: [notificationOptouts.userId, notificationOptouts.projectId]
				})
		);
	}

	await db.batch([clearGlobal, ...inserts, clearProject]);
}

/** Quita la baja global conservando las bajas por proyecto existentes (contracts/rutas.md). */
export async function optInAll(db: Db, userId: string): Promise<void> {
	await db.delete(notificationGlobalOptouts).where(eq(notificationGlobalOptouts.userId, userId));
}
