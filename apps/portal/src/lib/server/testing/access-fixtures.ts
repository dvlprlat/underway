// Datos de prueba de 002 (personas, clientes, proyectos y membresías) encima del arnés de D1.
// Acuerdo A1 con 003: estos datos nunca van dentro de `d1.ts`.
import { newId } from '@avances/core';
import { env, resetTestEnv } from './cloudflare-workers.js';
import type { Mailbox } from './mailbox.js';

/** Secreto de prueba; nunca se usa fuera de Vitest. */
export const TEST_SECRET = 'secreto-de-prueba-de-002-acceso-0123456789';
export const TEST_ORIGIN = 'https://avances.astel.mx';
export const TEST_MAIL_FROM = 'avances@astel.mx';

/** Fecha fija para `created_at`: las tablas del dominio no tienen valor por defecto. */
const CREATED_AT = Date.UTC(2026, 11, 1);

export interface Fixture {
	id: string;
	slug: string;
	name: string;
}

export async function insertClient(
	db: D1Database,
	{ slug, name }: { slug: string; name: string }
): Promise<Fixture> {
	const id = newId();
	await db
		.prepare('INSERT INTO clients (id, slug, name, created_at) VALUES (?, ?, ?, ?)')
		.bind(id, slug, name, CREATED_AT)
		.run();
	return { id, slug, name };
}

export async function insertProject(
	db: D1Database,
	{
		clientId,
		slug,
		name,
		status = 'active'
	}: { clientId: string; slug: string; name: string; status?: 'active' | 'finished' }
): Promise<Fixture> {
	const id = newId();
	await db
		.prepare(
			'INSERT INTO projects (id, client_id, slug, name, status, created_at) VALUES (?, ?, ?, ?, ?, ?)'
		)
		.bind(id, clientId, slug, name, status, CREATED_AT)
		.run();
	return { id, slug, name };
}

export interface UserFixture {
	id: string;
	email: string;
	isAdmin: boolean;
}

/** Persona con la misma forma que crea `inviteMember` (correo sin verificar, sin nombre). */
export async function insertUser(
	db: D1Database,
	{ email, isAdmin = false }: { email: string; isAdmin?: boolean }
): Promise<UserFixture> {
	const id = newId();
	await db
		.prepare("INSERT INTO user (id, name, email, email_verified, is_admin) VALUES (?, '', ?, 0, ?)")
		.bind(id, email, isAdmin ? 1 : 0)
		.run();
	return { id, email, isAdmin };
}

export async function addMember(db: D1Database, projectId: string, userId: string): Promise<void> {
	await db
		.prepare('INSERT INTO project_members (project_id, user_id, created_at) VALUES (?, ?, ?)')
		.bind(projectId, userId, CREATED_AT)
		.run();
}

export async function removeMember(
	db: D1Database,
	projectId: string,
	userId: string
): Promise<void> {
	await db
		.prepare('DELETE FROM project_members WHERE project_id = ? AND user_id = ?')
		.bind(projectId, userId)
		.run();
}

export async function countRows(db: D1Database, table: string): Promise<number> {
	if (!/^[a-z_]+$/.test(table)) throw new Error(`tabla inválida: ${table}`);
	const row = await db.prepare(`SELECT count(*) AS n FROM "${table}"`).first<{ n: number }>();
	return row?.n ?? 0;
}

/**
 * Llena el `env` falso de `cloudflare:workers` (A2) con la D1 del arnés, el buzón como `EMAIL` y los
 * valores de producción de las variables. Descarta lo que hubiera de una prueba anterior.
 */
export function fillTestEnv({ db, mailbox }: { db: D1Database; mailbox: Mailbox }): void {
	resetTestEnv();
	Object.assign(env, {
		DB: db,
		EMAIL: mailbox,
		BETTER_AUTH_SECRET: TEST_SECRET,
		PUBLIC_ORIGIN: TEST_ORIGIN,
		MAIL_FROM: TEST_MAIL_FROM,
		ADMIN_TOKEN: 'token-admin-de-prueba'
	} satisfies Partial<Env>);
}
