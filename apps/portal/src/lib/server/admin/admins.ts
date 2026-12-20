// Servicios de administradores: dar, quitar y listar `is_admin` (005 T28, 007 US6).
import { emailSchema, newId, normalizeEmail, type AdminUser } from '@avances/core';
import { and, asc, eq } from 'drizzle-orm';
import { user } from '#lib/server/db/schema.js';
import type { AdminDeps } from './deps.js';
import { AdminError } from './errors.js';

export interface AdminListEntry {
	email: string;
	verified: boolean;
}

/** Lista los administradores del portal ordenados por correo (solo lectura, T82). */
export async function listAdmins({ db }: Pick<AdminDeps, 'db'>): Promise<AdminListEntry[]> {
	const rows = await db
		.select({
			email: user.email,
			verified: user.emailVerified
		})
		.from(user)
		.where(eq(user.isAdmin, true))
		.orderBy(asc(user.email));

	return rows.map((r) => ({
		email: r.email,
		verified: Boolean(r.verified)
	}));
}

export interface GrantAdminResult {
	user: AdminUser;
	userCreated: boolean;
	changed: boolean;
}

export interface RevokeAdminResult {
	user: AdminUser;
	changed: boolean;
}

function parseEmailOrThrow(rawEmail: string): string {
	const email = normalizeEmail(rawEmail);
	if (!emailSchema.safeParse(email).success) {
		throw new AdminError('invalid_email');
	}
	return email;
}

/**
 * Da permiso de administrador a un correo, creando la cuenta si no existe (sin enviar correo).
 * Misma forma de fila que `inviteMember` (handoff 002): `name = ''`, `email_verified = false`.
 */
export async function grantAdmin(
	{ db }: Pick<AdminDeps, 'db'>,
	rawEmail: string
): Promise<GrantAdminResult> {
	const email = parseEmailOrThrow(rawEmail);

	const [created, updated] = await db.batch([
		db
			.insert(user)
			.values({
				id: newId(),
				name: '',
				email,
				emailVerified: false,
				isAdmin: true
			})
			.onConflictDoNothing({ target: user.email })
			.returning({ id: user.id }),
		db
			.update(user)
			.set({ isAdmin: true })
			.where(and(eq(user.email, email), eq(user.isAdmin, false)))
			.returning({ id: user.id })
	]);

	const userCreated = created.length > 0;
	const changed = userCreated || updated.length > 0;
	return {
		user: { email, isAdmin: true },
		userCreated,
		changed
	};
}

/**
 * Quita el permiso de administrador sin borrar la cuenta ni sus membresías (FR-005).
 * Surte efecto en la siguiente petición (research R11).
 */
export async function revokeAdmin(
	{ db }: Pick<AdminDeps, 'db'>,
	rawEmail: string
): Promise<RevokeAdminResult> {
	const email = parseEmailOrThrow(rawEmail);

	const updated = await db
		.update(user)
		.set({ isAdmin: false })
		.where(and(eq(user.email, email), eq(user.isAdmin, true)))
		.returning({ id: user.id });

	if (updated.length > 0) {
		return { user: { email, isAdmin: false }, changed: true };
	}

	const [existing] = await db
		.select({ id: user.id })
		.from(user)
		.where(eq(user.email, email))
		.limit(1);
	if (!existing) {
		throw new AdminError('user_not_found');
	}

	return { user: { email, isAdmin: false }, changed: false };
}
