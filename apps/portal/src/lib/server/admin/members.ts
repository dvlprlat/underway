// Servicios de miembros de proyecto: invitar (vía inviteMember de 002), quitar y listar (US3, US8).
import { emailSchema, normalizeEmail, projectSlugSchema } from '@avances/core';
import { and, asc, eq } from 'drizzle-orm';
import { projectMembers, projects, user } from '#lib/server/db/schema.js';
import {
	InviteError,
	consumeInviteLimit,
	inviteMember,
	refundInviteLimit
} from '#lib/server/members/invite.js';
import type { AdminDeps } from './deps.js';
import { AdminError } from './errors.js';

export interface MemberRecord {
	email: string;
	isAdmin: boolean;
	verified: boolean;
	addedAt: Date;
}

export async function listMembers(
	{ db }: Pick<AdminDeps, 'db'>,
	projectSlug: string
): Promise<MemberRecord[]> {
	if (!projectSlugSchema.safeParse(projectSlug).success) {
		throw new AdminError('project_not_found');
	}
	const [project] = await db
		.select({ id: projects.id })
		.from(projects)
		.where(eq(projects.slug, projectSlug))
		.limit(1);
	if (!project) throw new AdminError('project_not_found');

	const rows = await db
		.select({
			email: user.email,
			isAdmin: user.isAdmin,
			verified: user.emailVerified,
			addedAt: projectMembers.createdAt
		})
		.from(projectMembers)
		.innerJoin(user, eq(user.id, projectMembers.userId))
		.where(eq(projectMembers.projectId, project.id))
		.orderBy(asc(user.email));

	return rows.map((r) => ({
		email: r.email,
		isAdmin: Boolean(r.isAdmin),
		verified: Boolean(r.verified),
		addedAt: r.addedAt
	}));
}

export interface AddMemberResult {
	email: string;
	userCreated: boolean;
	membershipCreated: boolean;
	notified: boolean;
}

/**
 * Invita a una persona a un proyecto delegando en `inviteMember` de 002 (FR-009, FR-010).
 * No reimplementa la inserción ni el correo de aviso.
 */
export async function addMember(
	{
		db,
		sendEmail,
		origin,
		brandName,
		logo
	}: Pick<AdminDeps, 'db' | 'sendEmail' | 'origin' | 'brandName' | 'logo'>,
	projectSlug: string,
	rawEmail: string
): Promise<AddMemberResult> {
	try {
		const res = await inviteMember(
			{ db, sendEmail, origin, brandName, logo },
			projectSlug,
			rawEmail
		);
		return {
			email: normalizeEmail(rawEmail),
			userCreated: res.userCreated,
			membershipCreated: res.membershipCreated,
			notified: res.notified
		};
	} catch (error) {
		if (error instanceof InviteError) {
			throw new AdminError(error.code, error.detail);
		}
		throw error;
	}
}

/**
 * Invitar desde la página de administración: como `addMember`, pero un correo de invitación cuenta para
 * los 30 por hora del administrador (spec 012, FR-031). Quien ya tiene acceso no recibe correo y no
 * cuenta; al pasarse no se agrega ni se envía nada. `/api/admin` no pasa por aquí.
 */
export async function inviteFromPage(
	deps: Pick<AdminDeps, 'db' | 'sendEmail' | 'origin' | 'brandName' | 'logo'>,
	adminId: string,
	projectSlug: string,
	rawEmail: string
): Promise<AddMemberResult> {
	const email = normalizeEmail(rawEmail);
	if (!emailSchema.safeParse(email).success) throw new AdminError('invalid_email');
	const members = await listMembers(deps, projectSlug);
	if (members.some((member) => member.email === email)) {
		return addMember(deps, projectSlug, rawEmail);
	}
	try {
		await consumeInviteLimit(deps.db, adminId);
	} catch (error) {
		if (error instanceof InviteError) throw new AdminError(error.code, error.detail);
		throw error;
	}
	let notified = false;
	try {
		const result = await addMember(deps, projectSlug, rawEmail);
		notified = result.notified;
		return result;
	} finally {
		// Sin correo (falló, o alguien más la agregó antes), no cuenta.
		if (!notified) await refundInviteLimit(deps.db, adminId);
	}
}

/**
 * Quita a una persona de un proyecto borrando solo su fila en `project_members` (FR-011).
 * La cuenta y sus sesiones no se tocan.
 */
export async function removeMember(
	{ db }: Pick<AdminDeps, 'db'>,
	projectSlug: string,
	rawEmail: string
): Promise<void> {
	const email = normalizeEmail(rawEmail);
	if (!emailSchema.safeParse(email).success) {
		throw new AdminError('invalid_email');
	}
	if (!projectSlugSchema.safeParse(projectSlug).success) {
		throw new AdminError('project_not_found');
	}

	const [project] = await db
		.select({ id: projects.id })
		.from(projects)
		.where(eq(projects.slug, projectSlug))
		.limit(1);
	if (!project) throw new AdminError('project_not_found');

	const [targetUser] = await db
		.select({ id: user.id })
		.from(user)
		.where(eq(user.email, email))
		.limit(1);
	if (!targetUser) throw new AdminError('member_not_found');

	const deleted = await db
		.delete(projectMembers)
		.where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, targetUser.id)))
		.returning({ userId: projectMembers.userId });

	if (deleted.length === 0) throw new AdminError('member_not_found');
}
