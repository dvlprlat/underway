// Pruebas de `POST /baja/[token]/un-clic` (T017, RFC 8058, R8, contracts/rutas.md).
import type { RequestEvent } from '@sveltejs/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAdminTables } from '#lib/server/admin/test-fixtures.js';
import { getDb } from '#lib/server/db/index.js';
import { notificationOptouts } from '#lib/server/db/schema.js';
import { signUnsubscribeToken } from '#lib/server/notifications/token.js';
import { handleSecurityHeaders } from '#lib/server/security-headers.js';
import {
	addMember,
	fillTestEnv,
	insertClient,
	insertProject,
	insertUser,
	removeMember,
	TEST_ORIGIN,
	TEST_SECRET
} from '#lib/server/testing/access-fixtures.js';
import { resetTestEnv } from '#lib/server/testing/cloudflare-workers.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import { wrapWorker } from '../../../../worker-entry.js';
import { fallback, POST } from './+server.js';

type Handler = typeof POST;

async function through(handler: Handler, token: string, request: Request): Promise<Response> {
	const event = { url: new URL(request.url), request } as RequestEvent;
	return handleSecurityHeaders({
		event,
		resolve: () =>
			handler({ params: { token }, request } as Parameters<Handler>[0]) as Promise<Response>
	});
}

describe('/baja/[token]/un-clic (T017)', () => {
	let d1: TestD1;

	beforeAll(async () => {
		d1 = await createTestD1();
	}, 30_000);

	afterAll(async () => {
		resetTestEnv();
		await d1.dispose();
	});

	beforeEach(async () => {
		await resetAdminTables(d1.db);
		fillTestEnv({ db: d1.db, mailbox: createMailbox() });
	});

	it('cuerpo exacto List-Unsubscribe=One-Click da de baja con source=one_click y responde 200 vacío', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});
		const ana = await insertUser(d1.db, { email: 'ana@example.com' });
		await addMember(d1.db, project.id, ana.id);
		const token = await signUnsubscribeToken(TEST_SECRET, ana.id, project.id);

		const makeReq = () =>
			new Request(`${TEST_ORIGIN}/baja/${token}/un-clic`, {
				method: 'POST',
				headers: { 'content-type': 'application/x-www-form-urlencoded' },
				body: 'List-Unsubscribe=One-Click'
			});

		const res = await through(POST, token, makeReq());
		expect(res.status).toBe(200);
		expect(await res.text()).toBe('');
		expect(res.headers.get('cache-control')).toBe('private, no-store');
		expect(res.headers.get('x-robots-tag')).toBe('noindex');

		// Repetirlo sigue dando 200 sin duplicar.
		const second = await through(POST, token, makeReq());
		expect(second.status).toBe(200);

		const rows = await db.select().from(notificationOptouts);
		expect(rows).toHaveLength(1);
		expect(rows[0]?.source).toBe('one_click');
		expect(rows[0]?.userId).toBe(ana.id);
		expect(rows[0]?.projectId).toBe(project.id);
	});

	it('T2-2: acepta multipart/form-data (FormData, RFC 8058 §3.1) y rechaza JSON con 400', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});
		const ana = await insertUser(d1.db, { email: 'ana@example.com' });
		await addMember(d1.db, project.id, ana.id);
		const token = await signUnsubscribeToken(TEST_SECRET, ana.id, project.id);

		// JSON u otro Content-Type que no es formulario → 400 sin escribir.
		const jsonRes = await through(
			POST,
			token,
			new Request(`${TEST_ORIGIN}/baja/${token}/un-clic`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ 'List-Unsubscribe': 'One-Click' })
			})
		);
		expect(jsonRes.status).toBe(400);
		expect(await db.select().from(notificationOptouts)).toHaveLength(0);

		// FormData (`multipart/form-data`) con List-Unsubscribe=One-Click → 200 y baja registrada.
		const fd = new FormData();
		fd.set('List-Unsubscribe', 'One-Click');
		const multipartRes = await through(
			POST,
			token,
			new Request(`${TEST_ORIGIN}/baja/${token}/un-clic`, {
				method: 'POST',
				body: fd
			})
		);
		expect(multipartRes.status).toBe(200);
		expect(await multipartRes.text()).toBe('');

		const rows = await db.select().from(notificationOptouts);
		expect(rows).toHaveLength(1);
		expect(rows[0]?.source).toBe('one_click');
	});

	it.each(['', 'List-Unsubscribe=Other', 'List-Unsubscribe=One-Click&extra=1', 'otra=cosa'])(
		'otro cuerpo (%j) responde 400 sin escribir nada',
		async (body) => {
			const db = getDb(d1.db);
			const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
			const project = await insertProject(d1.db, {
				clientId: client.id,
				slug: 'tienda',
				name: 'Tienda'
			});
			const ana = await insertUser(d1.db, { email: 'ana@example.com' });
			await addMember(d1.db, project.id, ana.id);
			const token = await signUnsubscribeToken(TEST_SECRET, ana.id, project.id);

			const req = new Request(`${TEST_ORIGIN}/baja/${token}/un-clic`, {
				method: 'POST',
				headers: { 'content-type': 'application/x-www-form-urlencoded' },
				body
			});
			const res = await through(POST, token, req);
			expect(res.status).toBe(400);
			expect(await db.select().from(notificationOptouts)).toHaveLength(0);
		}
	);

	it('token inválido o persona quitada responden el mismo 404 vacío sin escribir', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});
		const ana = await insertUser(d1.db, { email: 'ana@example.com' });
		await addMember(d1.db, project.id, ana.id);
		const token = await signUnsubscribeToken(TEST_SECRET, ana.id, project.id);
		await removeMember(d1.db, project.id, ana.id);

		for (const candidate of ['malo', token]) {
			const req = new Request(`${TEST_ORIGIN}/baja/${candidate}/un-clic`, {
				method: 'POST',
				headers: { 'content-type': 'application/x-www-form-urlencoded' },
				body: 'List-Unsubscribe=One-Click'
			});
			const res = await through(POST, candidate, req);
			expect(res.status).toBe(404);
			expect(await res.text()).toBe('');
		}
		expect(await db.select().from(notificationOptouts)).toHaveLength(0);
	});

	it('GET responde 405 con Allow: POST', async () => {
		const req = new Request(`${TEST_ORIGIN}/baja/tok/un-clic`, { method: 'GET' });
		const res = await through(fallback, 'tok', req);
		expect(res.status).toBe(405);
		expect(res.headers.get('allow')).toBe('POST');
		expect(res.headers.get('cache-control')).toBe('private, no-store');
	});

	it('a través de wrapWorker, POST sin Origin a un-clic da de baja mientras /login sin Origin sigue en 403', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});
		const ana = await insertUser(d1.db, { email: 'ana@example.com' });
		await addMember(d1.db, project.id, ana.id);
		const token = await signUnsubscribeToken(TEST_SECRET, ana.id, project.id);

		// Simula la comprobación CSRF de SvelteKit: todo POST de formulario exige Origin === PUBLIC_ORIGIN.
		const innerSvelteKit = {
			fetch: async (req: Request): Promise<Response> => {
				const ct = req.headers.get('content-type') ?? '';
				if (
					req.method === 'POST' &&
					ct.includes('application/x-www-form-urlencoded') &&
					req.headers.get('origin') !== TEST_ORIGIN
				) {
					return new Response('Cross-site POST form submissions are forbidden', { status: 403 });
				}
				const url = new URL(req.url);
				const match = /^\/baja\/([^/]+)\/un-clic$/.exec(url.pathname);
				if (match?.[1]) {
					return through(POST, match[1], req);
				}
				return new Response('ok', { status: 200 });
			}
		};

		const wrapped = wrapWorker(innerSvelteKit);
		const env = { PUBLIC_ORIGIN: TEST_ORIGIN, BETTER_AUTH_SECRET: TEST_SECRET };
		const ctx = {
			waitUntil: vi.fn(),
			passThroughOnException: vi.fn()
		} as unknown as ExecutionContext;

		// 1. POST sin Origin a /baja/<token>/un-clic → wrapWorker fija Origin y la baja procede (200).
		const oneClickRes = await wrapped.fetch(
			new Request(`${TEST_ORIGIN}/baja/${token}/un-clic`, {
				method: 'POST',
				headers: { 'content-type': 'application/x-www-form-urlencoded' },
				body: 'List-Unsubscribe=One-Click'
			}),
			env,
			ctx
		);
		expect(oneClickRes.status).toBe(200);
		expect(await db.select().from(notificationOptouts)).toHaveLength(1);

		// 2. POST sin Origin a /login → NO se reescribe y sigue en 403.
		const loginRes = await wrapped.fetch(
			new Request(`${TEST_ORIGIN}/login`, {
				method: 'POST',
				headers: { 'content-type': 'application/x-www-form-urlencoded' },
				body: 'email=ana@example.com'
			}),
			env,
			ctx
		);
		expect(loginRes.status).toBe(403);
	});
});
