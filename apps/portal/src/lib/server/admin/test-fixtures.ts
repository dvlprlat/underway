// Ayudas y datos para las pruebas de administración (solo pruebas; no toca testing/*, acuerdo C6).
import type { Cookies, RequestEvent } from '@sveltejs/kit';
import type { AuthUser } from '#lib/server/auth/types.js';
import { getDb, type Db } from '#lib/server/db/index.js';
import { createSendEmail } from '#lib/server/email/send.js';
import { insertUser, TEST_ORIGIN } from '#lib/server/testing/access-fixtures.js';
import type { TestD1 } from '#lib/server/testing/d1.js';
import type { Mailbox } from '#lib/server/testing/mailbox.js';
import type { AdminApiDeps } from './api.js';

export const ADMIN_TEST_TOKEN = 'llave-admin-de-pruebas-005-suficientemente-larga';
export const ADMIN_TEST_ORIGIN = 'http://portal.test';

const TABLES_IN_DELETE_ORDER = [
	'notification_deliveries',
	'notification_runs',
	'notification_global_optouts',
	'notification_optouts',
	'project_notifications',
	'project_days',
	'spec_states',
	'events',
	'snapshots',
	'ingest_tokens',
	'project_members',
	'session',
	'verification',
	'user',
	'projects',
	'clients'
] as const;

/** Vacía todas las tablas del portal en orden seguro por claves foráneas. */
export async function resetAdminTables(d1: D1Database): Promise<void> {
	await d1.batch(TABLES_IN_DELETE_ORDER.map((table) => d1.prepare(`DELETE FROM ${table}`)));
}

/** Cuenta filas por tabla para comprobar que un rechazo no escribió nada (SC-003). */
export async function countAllRows(d1: D1Database): Promise<Record<string, number>> {
	const counts: Record<string, number> = {};
	for (const table of TABLES_IN_DELETE_ORDER) {
		const row = await d1.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>();
		counts[table] = row?.n ?? 0;
	}
	return counts;
}

export interface AdminRequestOptions {
	token?: string | null;
	body?: unknown;
	rawBody?: string;
	headers?: Record<string, string>;
}

/** Construye un `Request` hacia `http://portal.test/api/admin/...` con JSON por defecto. */
export function adminRequest(
	method: string,
	path: string,
	options: AdminRequestOptions = {}
): Request {
	const cleanPath = path.startsWith('/') ? path : `/${path}`;
	const headers = new Headers(options.headers);
	const token = options.token === undefined ? ADMIN_TEST_TOKEN : options.token;
	if (token !== null && !headers.has('authorization')) {
		headers.set('authorization', `Bearer ${token}`);
	}
	if (!headers.has('accept')) {
		headers.set('accept', 'application/json');
	}

	let body: string | undefined;
	if (method !== 'GET') {
		if (options.rawBody !== undefined) {
			body = options.rawBody;
		} else if (options.body !== undefined) {
			body = JSON.stringify(options.body);
		} else {
			body = '{}';
		}
		if (!headers.has('content-type')) {
			headers.set('content-type', 'application/json');
		}
	}

	return new Request(`${ADMIN_TEST_ORIGIN}/api/admin${cleanPath}`, {
		method,
		headers,
		body
	});
}

/** Arma las dependencias de `handleAdminRequest` sobre un `TestD1` y un `Mailbox`. */
export function adminDeps(
	d1: TestD1,
	mailbox: Mailbox,
	now: () => Date = () => new Date('2026-12-10T12:00:00Z'),
	adminToken: string | undefined = ADMIN_TEST_TOKEN
): AdminApiDeps & { db: Db } {
	return {
		db: getDb(d1.db),
		sendEmail: createSendEmail(mailbox, 'avances@astel.mx'),
		origin: ADMIN_TEST_ORIGIN,
		now,
		adminToken
	};
}

/** Inserta un administrador de prueba usando `insertUser` de 002. */
export async function adminUser(db: D1Database, email = 'admin@example.com'): Promise<AuthUser> {
	return insertUser(db, { email, isAdmin: true });
}

/** Inserta un viewer (no admin) de prueba usando `insertUser` de 002. */
export async function viewerUser(db: D1Database, email = 'cliente@example.com'): Promise<AuthUser> {
	return insertUser(db, { email, isAdmin: false });
}

export interface AdminPageEventOptions {
	user?: AuthUser | null;
	path?: string;
	action?: string;
	fields?: Record<string, string>;
	params?: Record<string, string>;
	authUnavailable?: boolean;
	setHeaders?: (headers: Record<string, string>) => void;
}

/**
 * Construye un `RequestEvent` falso para probar `load` y form actions de `/admin`.
 * Sigue el patrón de `routes/login/page.server.test.ts`.
 */
export function adminPageEvent(options: AdminPageEventOptions = {}): RequestEvent {
	const path = options.path ?? '/admin';
	const query = options.action ? `?/${options.action}` : '';
	const url = new URL(`${path}${query}`, TEST_ORIGIN);

	const isPost = options.action !== undefined || options.fields !== undefined;
	const request = isPost
		? new Request(url, {
				method: 'POST',
				headers: {
					'content-type': 'application/x-www-form-urlencoded',
					origin: TEST_ORIGIN
				},
				body: new URLSearchParams(options.fields ?? {})
			})
		: new Request(url, { method: 'GET' });

	const user = options.user ?? null;
	const session = user
		? { id: `session-${user.id}`, expiresAt: new Date('2027-01-10T00:00:00Z') }
		: null;

	return {
		url,
		request,
		params: options.params ?? {},
		locals: {
			user,
			session,
			authUnavailable: options.authUnavailable ?? false
		},
		cookies: {} as unknown as Cookies,
		setHeaders: options.setHeaders ?? (() => {})
	} as unknown as RequestEvent;
}
