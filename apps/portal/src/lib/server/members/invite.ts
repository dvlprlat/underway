// Invitar a una persona a un proyecto (FR-020, FR-021, research R4, decisión T31). Lo usa 005 desde
// `/api/admin` y el CLI. Con registro cerrado es la única forma de que alguien pueda entrar.
//
// No usa el plugin `admin` de Better Auth (columnas y roles extra): inserta la fila de `user` con la
// misma forma que crearía la librería, en un solo `db.batch()` (atómico e idempotente).
import { emailSchema, newId, normalizeEmail } from '@avances/core';
import { and, eq, sql } from 'drizzle-orm';
import { describeError } from '../auth/index.js';
import { isValidProjectSlug } from '../auth/normalize.js';
import {
	INVITE_ADMIN,
	INVITE_PERSON,
	consumeRateLimit,
	inviteAdminRateKey,
	invitePersonRateKey,
	releaseRateLimit,
	refundRateLimit
} from '../auth/rate-limit.js';
import type { Db } from '../db/index.js';
import { clients, projectMembers, projects, user } from '../db/schema.js';
import type { SendEmailFn } from '../email/send.js';
import type { EmailLogo } from '../brand.js';
import { localeForRecipient, withLocale } from '#lib/i18n/locale.js';
import { inviteEmail } from '../email/templates.js';

export interface InviteDeps {
	db: Db;
	sendEmail: SendEmailFn;
	/** Origen público del portal (`PUBLIC_ORIGIN`): el aviso enlaza a `${origin}/login`. */
	origin: string;
	/** Nombre visible de la instancia (`BRAND_NAME`, por defecto "Underway"). */
	brandName?: string;
	/** Logo de la marca para el correo (`BRAND_EMAIL_LOGO_PNG`, T184); sin él, solo el nombre. */
	logo?: EmailLogo;
}

export interface InviteResult {
	userId: string;
	/** La persona no existía. */
	userCreated: boolean;
	/** La membresía es nueva. */
	membershipCreated: boolean;
	/** Se envió el aviso (false si la membresía ya existía o si el envío falló). */
	notified: boolean;
}

export type InviteErrorCode =
	| 'project_not_found'
	| 'invalid_email'
	| 'member_not_found'
	| 'member_already_entered'
	| 'invite_rate_limited';

const INVITE_ERROR_MESSAGES: Record<InviteErrorCode, string> = {
	project_not_found: 'El proyecto no existe.',
	invalid_email: 'El correo no tiene un formato válido.',
	member_not_found: 'Esa persona no tiene acceso al proyecto.',
	member_already_entered: 'Esa persona ya entró.',
	invite_rate_limited: 'Se llegó al límite de invitaciones.'
};

export interface InviteErrorDetail {
	/** Qué límite se pasó y desde cuándo se podrá otra vez. */
	limit?: 'person' | 'admin';
	retryAt?: Date;
	email?: string;
}

export class InviteError extends Error {
	readonly code: InviteErrorCode;
	readonly detail: InviteErrorDetail;
	constructor(code: InviteErrorCode, detail: InviteErrorDetail = {}) {
		super(INVITE_ERROR_MESSAGES[code]);
		this.name = 'InviteError';
		this.code = code;
		this.detail = detail;
	}
}

/** El momento en que se podrá otra vez, en minutos enteros hacia arriba. */
function retryAt(until: number | undefined): Date {
	return new Date(Math.ceil((until ?? Date.now()) / 60_000) * 60_000);
}

/** Cuenta un correo de invitación del administrador; al pasar de 30 por hora, `invite_rate_limited`. */
export async function consumeInviteLimit(db: Db, adminId: string): Promise<void> {
	const decision = await consumeRateLimit(db, inviteAdminRateKey(adminId), INVITE_ADMIN);
	if (!decision.allowed) {
		throw new InviteError('invite_rate_limited', {
			limit: 'admin',
			retryAt: retryAt(decision.until)
		});
	}
}

/** Devuelve el cupo de un correo contado que no salió. */
export function refundInviteLimit(db: Db, adminId: string): Promise<void> {
	return refundRateLimit(db, inviteAdminRateKey(adminId));
}

function sendInvite(
	{ sendEmail, origin, brandName, logo }: InviteDeps,
	email: string,
	project: { name: string; clientName: string }
): Promise<void> {
	// En el idioma de quien recibe la invitación (spec 014, research R4), no en el de la petición.
	const content = withLocale(localeForRecipient({ email }), () =>
		inviteEmail({
			project: project.name,
			client: project.clientName,
			loginUrl: `${origin.replace(/\/+$/, '')}/login`,
			brandName,
			logo
		})
	);
	return sendEmail({ to: email, ...content });
}

export interface ResendResult {
	email: string;
	/** `false` si el correo falló; se puede volver a intentar de inmediato. */
	sent: boolean;
}

/**
 * Vuelve a enviar el mismo correo de invitación a quien ya tiene acceso y no ha entrado nunca (spec
 * 012, FR-030 y FR-031). No crea cuentas, no cambia permisos y no lleva código ni enlace que inicie
 * sesión (T31).
 */
export async function resendInvite(
	deps: InviteDeps,
	{ adminId, projectSlug, email: rawEmail }: { adminId: string; projectSlug: string; email: string }
): Promise<ResendResult> {
	const { db } = deps;
	const email = normalizeEmail(rawEmail);
	if (!emailSchema.safeParse(email).success) throw new InviteError('invalid_email');
	if (!isValidProjectSlug(projectSlug)) throw new InviteError('project_not_found');

	const [project] = await db
		.select({ id: projects.id, name: projects.name, clientName: clients.name })
		.from(projects)
		.innerJoin(clients, eq(clients.id, projects.clientId))
		.where(eq(projects.slug, projectSlug))
		.limit(1);
	if (!project) throw new InviteError('project_not_found');

	const [member] = await db
		.select({ id: user.id, entered: user.emailVerified })
		.from(projectMembers)
		.innerJoin(user, eq(user.id, projectMembers.userId))
		.where(and(eq(projectMembers.projectId, project.id), eq(user.email, email)))
		.limit(1);
	if (!member) throw new InviteError('member_not_found');
	if (member.entered) throw new InviteError('member_already_entered', { email });

	// Primero el de la persona: así un reenvío repetido no gasta la cuota del administrador.
	const personKey = invitePersonRateKey(project.id, member.id);
	const person = await consumeRateLimit(db, personKey, INVITE_PERSON);
	if (!person.allowed) {
		throw new InviteError('invite_rate_limited', {
			limit: 'person',
			retryAt: retryAt(person.until)
		});
	}
	try {
		await consumeInviteLimit(db, adminId);
	} catch (error) {
		// No va a salir ningún correo: la persona no queda bloqueada.
		await releaseRateLimit(db, personKey);
		throw error;
	}
	try {
		await sendInvite(deps, email, project);
	} catch (error) {
		// No salió ningún correo: se devuelven los dos cupos.
		await releaseRateLimit(db, personKey);
		await refundInviteLimit(db, adminId);
		console.error('invite: falló el reenvío de la invitación', describeError(error));
		return { email, sent: false };
	}
	return { email, sent: true };
}

export async function inviteMember(
	deps: InviteDeps,
	projectSlug: string,
	rawEmail: string
): Promise<InviteResult> {
	const { db } = deps;
	const email = normalizeEmail(rawEmail);
	if (!emailSchema.safeParse(email).success) throw new InviteError('invalid_email');
	if (!isValidProjectSlug(projectSlug)) throw new InviteError('project_not_found');

	const [project] = await db
		.select({ id: projects.id, name: projects.name, clientName: clients.name })
		.from(projects)
		.innerJoin(clients, eq(clients.id, projects.clientId))
		.where(eq(projects.slug, projectSlug))
		.limit(1);
	if (!project) throw new InviteError('project_not_found');

	const now = new Date();
	const [createdUsers, createdMemberships, existing] = await db.batch([
		// Devuelve fila solo si creó a la persona.
		db
			.insert(user)
			.values({ id: newId(), name: '', email, emailVerified: false, isAdmin: false })
			.onConflictDoNothing({ target: user.email })
			.returning({ id: user.id }),
		// Devuelve fila solo si la membresía es nueva. `created_at` no tiene valor por defecto.
		db
			.insert(projectMembers)
			.select(
				db
					.select({
						projectId: sql<string>`${project.id}`.as('project_id'),
						userId: user.id,
						createdAt: sql<Date>`${now.getTime()}`.as('created_at')
					})
					.from(user)
					.where(eq(user.email, email))
			)
			.onConflictDoNothing()
			.returning({ userId: projectMembers.userId }),
		db.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1)
	]);

	const userId = existing[0]?.id;
	if (!userId) throw new Error('invite: la persona no quedó guardada');
	const result: InviteResult = {
		userId,
		userCreated: createdUsers.length > 0,
		membershipCreated: createdMemberships.length > 0,
		notified: false
	};

	if (result.membershipCreated) {
		try {
			await sendInvite(deps, email, project);
			result.notified = true;
		} catch (error) {
			// Sin el correo, ni enmascarado: el dominio también dice quién es (FR-055).
			console.error('invite: falló el aviso de invitación', describeError(error));
		}
	}
	return result;
}
