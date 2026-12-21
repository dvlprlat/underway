// Elegibilidad de personas para recibir correos de avance (spec 013, contracts/tarea.md paso A.5).
// Persona elegible: miembro en `project_members`, sin baja en `notification_optouts` para ese
// proyecto y sin baja global en `notification_global_optouts` (FR-007).
import { and, asc, eq, isNull } from 'drizzle-orm';
import type { Db } from '#lib/server/db/index.js';
import {
	notificationGlobalOptouts,
	notificationOptouts,
	projectMembers,
	user
} from '#lib/server/db/schema.js';

export interface EligibleRecipient {
	userId: string;
	email: string;
}

/** Lista las personas elegibles de un proyecto, ordenadas por `userId`. */
export async function listEligibleRecipients(
	db: Db,
	projectId: string
): Promise<EligibleRecipient[]> {
	return db
		.select({
			userId: user.id,
			email: user.email
		})
		.from(projectMembers)
		.innerJoin(user, eq(user.id, projectMembers.userId))
		.leftJoin(
			notificationOptouts,
			and(
				eq(notificationOptouts.userId, projectMembers.userId),
				eq(notificationOptouts.projectId, projectMembers.projectId)
			)
		)
		.leftJoin(
			notificationGlobalOptouts,
			eq(notificationGlobalOptouts.userId, projectMembers.userId)
		)
		.where(
			and(
				eq(projectMembers.projectId, projectId),
				isNull(notificationOptouts.userId),
				isNull(notificationGlobalOptouts.userId)
			)
		)
		.orderBy(asc(user.id));
}

/** Comprueba si una persona concreta sigue siendo elegible para recibir correos de ese proyecto. */
export async function isRecipientEligible(
	db: Db,
	projectId: string,
	userId: string
): Promise<EligibleRecipient | null> {
	const [row] = await db
		.select({
			userId: user.id,
			email: user.email
		})
		.from(projectMembers)
		.innerJoin(user, eq(user.id, projectMembers.userId))
		.leftJoin(
			notificationOptouts,
			and(
				eq(notificationOptouts.userId, projectMembers.userId),
				eq(notificationOptouts.projectId, projectMembers.projectId)
			)
		)
		.leftJoin(
			notificationGlobalOptouts,
			eq(notificationGlobalOptouts.userId, projectMembers.userId)
		)
		.where(
			and(
				eq(projectMembers.projectId, projectId),
				eq(projectMembers.userId, userId),
				isNull(notificationOptouts.userId),
				isNull(notificationGlobalOptouts.userId)
			)
		)
		.limit(1);

	return row ?? null;
}
