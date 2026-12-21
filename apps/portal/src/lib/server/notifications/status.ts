// Estado de correos de avance para `/admin/proyectos/[slug]/personas` (spec 013, T021, contracts/rutas.md).
// Solo lectura: quien administra ve el estado, pero no puede reactivar a nadie (FR-017).
import { addDays } from '@avances/core';
import { and, asc, desc, eq, gte, sql } from 'drizzle-orm';
import { calendarDay } from '#lib/calendar.js';
import type { Db } from '#lib/server/db/index.js';
import {
	notificationDeliveries,
	notificationGlobalOptouts,
	notificationOptouts,
	projectMembers,
	projectNotifications,
	user
} from '#lib/server/db/schema.js';

export type MemberEmailStatus =
	{ kind: 'receiving' } | { kind: 'opted_out_project'; since: Date } | { kind: 'opted_out_all' };

export interface RecentEmailFailure {
	day: string;
	email: string;
	attempts: number;
}

export interface ProjectEmailStatusEnabled {
	enabled: true;
	lastSent: { day: string; sentAt: Date; recipients: number } | null;
	recentFailures: RecentEmailFailure[];
	memberStatusByEmail: Record<string, MemberEmailStatus>;
}

export type ProjectEmailStatus = { enabled: false } | ProjectEmailStatusEnabled;

/**
 * Carga el estado de correos de avance de un proyecto para la pestaña Personas.
 * Cuando los correos están apagados devuelve `{ enabled: false }` sin consultar bajas ni envíos.
 */
export async function loadProjectEmailStatus(
	db: Db,
	projectId: string,
	now: Date
): Promise<ProjectEmailStatus> {
	const [settings] = await db
		.select({ enabled: projectNotifications.enabled })
		.from(projectNotifications)
		.where(eq(projectNotifications.projectId, projectId))
		.limit(1);

	if (!settings?.enabled) {
		return { enabled: false };
	}

	const failureCutoffDay = addDays(calendarDay(now), -6);

	const [projectOptoutRows, globalOptoutRows, lastSentRows, failedRows] = await Promise.all([
		db
			.select({
				email: user.email,
				createdAt: notificationOptouts.createdAt
			})
			.from(notificationOptouts)
			.innerJoin(user, eq(user.id, notificationOptouts.userId))
			.where(eq(notificationOptouts.projectId, projectId)),

		db
			.select({ email: user.email })
			.from(projectMembers)
			.innerJoin(
				notificationGlobalOptouts,
				eq(notificationGlobalOptouts.userId, projectMembers.userId)
			)
			.innerJoin(user, eq(user.id, projectMembers.userId))
			.where(eq(projectMembers.projectId, projectId)),

		db
			.select({
				day: notificationDeliveries.day,
				recipients: sql<number>`count(*)`,
				lastSentAt: sql<number>`max(${notificationDeliveries.sentAt})`
			})
			.from(notificationDeliveries)
			.where(
				and(
					eq(notificationDeliveries.projectId, projectId),
					eq(notificationDeliveries.status, 'sent')
				)
			)
			.groupBy(notificationDeliveries.day)
			.orderBy(desc(notificationDeliveries.day))
			.limit(1),

		db
			.select({
				day: notificationDeliveries.day,
				email: user.email,
				attempts: notificationDeliveries.attempts
			})
			.from(notificationDeliveries)
			.innerJoin(user, eq(user.id, notificationDeliveries.userId))
			.where(
				and(
					eq(notificationDeliveries.projectId, projectId),
					eq(notificationDeliveries.status, 'failed'),
					gte(notificationDeliveries.day, failureCutoffDay)
				)
			)
			.orderBy(desc(notificationDeliveries.day), asc(user.email))
	]);

	const memberStatusByEmail: Record<string, MemberEmailStatus> = {};
	for (const row of projectOptoutRows) {
		memberStatusByEmail[row.email] = {
			kind: 'opted_out_project',
			since: row.createdAt
		};
	}
	// La baja global prevalece en el texto (indica que no recibe correos de ningún proyecto).
	for (const row of globalOptoutRows) {
		memberStatusByEmail[row.email] = { kind: 'opted_out_all' };
	}

	const lastRow = lastSentRows[0];
	const lastSent =
		lastRow && lastRow.lastSentAt !== null
			? {
					day: lastRow.day,
					sentAt: new Date(Number(lastRow.lastSentAt)),
					recipients: Number(lastRow.recipients)
				}
			: null;

	return {
		enabled: true,
		lastSent,
		recentFailures: failedRows.map((row) => ({
			day: row.day,
			email: row.email,
			attempts: row.attempts
		})),
		memberStatusByEmail
	};
}
