// Pruebas de `/baja/[token]` (T016, contracts/rutas.md, FR-014, FR-016).
import { isHttpError } from '@sveltejs/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAdminTables } from '#lib/server/admin/test-fixtures.js';
import { getDb } from '#lib/server/db/index.js';
import { notificationGlobalOptouts, notificationOptouts } from '#lib/server/db/schema.js';
import { signUnsubscribeToken } from '#lib/server/notifications/token.js';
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
import { wrapWorker } from '../../../worker-entry.js';
import { csr as layoutCsr } from '../+layout.server.js';
import { actions, csr as pageCsr, load } from './+page.server.js';

function flipChar(value: string, index: number): string {
	const current = value[index] ?? 'A';
	return value.slice(0, index) + (current === 'A' ? 'B' : 'A') + value.slice(index + 1);
}

function fakeLoadEvent(token: string) {
	const headers: Record<string, string> = {};
	return {
		params: { token },
		setHeaders: (h: Record<string, string>) => Object.assign(headers, h),
		headers
	};
}

async function catchHttpError(fn: () => Promise<unknown>) {
	try {
		await fn();
		expect.unreachable('debía lanzar 404');
	} catch (caught) {
		expect(isHttpError(caught)).toBe(true);
		if (isHttpError(caught)) {
			return { status: caught.status, body: caught.body };
		}
		throw caught;
	}
}

describe('/baja/[token] (T016)', () => {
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

	it('desactiva la hidratación (csr = false) en layout y página', () => {
		expect(layoutCsr).toBe(false);
		expect(pageCsr).toBe(false);
	});

	it('GET no da de baja a nadie, fija private no-store y solo expone el nombre del proyecto', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café Tres Ríos' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda en línea'
		});
		const ana = await insertUser(d1.db, { email: 'ana@example.com' });
		await addMember(d1.db, project.id, ana.id);

		const token = await signUnsubscribeToken(TEST_SECRET, ana.id, project.id);
		const event = fakeLoadEvent(token);
		const data = await load(event as unknown as Parameters<typeof load>[0]);

		expect(data).toEqual({ projectName: 'Tienda en línea' });
		expect(JSON.stringify(data)).not.toContain('ana@example.com');
		expect(event.headers['Cache-Control']).toBe('private, no-store');
		expect(await db.select().from(notificationOptouts)).toHaveLength(0);
		expect(await db.select().from(notificationGlobalOptouts)).toHaveLength(0);
	});

	it('token mal formado, alterado, persona quitada y proyecto inexistente producen exactamente el mismo 404', async () => {
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});
		const ana = await insertUser(d1.db, { email: 'ana@example.com' });
		await addMember(d1.db, project.id, ana.id);

		const validToken = await signUnsubscribeToken(TEST_SECRET, ana.id, project.id);
		const alteredToken = flipChar(validToken, validToken.length - 2);
		const missingProjectToken = await signUnsubscribeToken(
			TEST_SECRET,
			ana.id,
			'proyecto-fantasma'
		);

		const malformedErr = await catchHttpError(async () =>
			load(fakeLoadEvent('no-sirve') as unknown as Parameters<typeof load>[0])
		);
		const alteredErr = await catchHttpError(async () =>
			load(fakeLoadEvent(alteredToken) as unknown as Parameters<typeof load>[0])
		);
		const missingProjectErr = await catchHttpError(async () =>
			load(fakeLoadEvent(missingProjectToken) as unknown as Parameters<typeof load>[0])
		);

		// Quitamos a Ana del proyecto y probamos el token que antes sí era válido.
		await removeMember(d1.db, project.id, ana.id);
		const removedErr = await catchHttpError(async () =>
			load(fakeLoadEvent(validToken) as unknown as Parameters<typeof load>[0])
		);

		expect(malformedErr).toEqual({ status: 404, body: { status: 404, message: 'Not found' } });
		expect(alteredErr).toEqual(malformedErr);
		expect(missingProjectErr).toEqual(malformedErr);
		expect(removedErr).toEqual(malformedErr);

		// Las acciones también responden el mismo 404.
		const actionErr = await catchHttpError(async () =>
			actions.proyecto(
				fakeLoadEvent(validToken) as unknown as Parameters<typeof actions.proyecto>[0]
			)
		);
		expect(actionErr).toEqual(malformedErr);
	});

	it('acciones proyecto y todos registran source=link y repetir la baja da el mismo resultado sin duplicar', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda en línea'
		});
		const ana = await insertUser(d1.db, { email: 'ana@example.com' });
		await addMember(d1.db, project.id, ana.id);
		const token = await signUnsubscribeToken(TEST_SECRET, ana.id, project.id);

		const first = await actions.proyecto(
			fakeLoadEvent(token) as unknown as Parameters<typeof actions.proyecto>[0]
		);
		const second = await actions.proyecto(
			fakeLoadEvent(token) as unknown as Parameters<typeof actions.proyecto>[0]
		);
		expect(first).toEqual({ done: 'project', projectName: 'Tienda en línea' });
		expect(second).toEqual(first);

		const projectRows = await db.select().from(notificationOptouts);
		expect(projectRows).toHaveLength(1);
		expect(projectRows[0]?.source).toBe('link');
		expect(projectRows[0]?.userId).toBe(ana.id);
		expect(projectRows[0]?.projectId).toBe(project.id);

		const allFirst = await actions.todos(
			fakeLoadEvent(token) as unknown as Parameters<typeof actions.todos>[0]
		);
		const allSecond = await actions.todos(
			fakeLoadEvent(token) as unknown as Parameters<typeof actions.todos>[0]
		);
		expect(allFirst).toEqual({ done: 'all', projectName: 'Tienda en línea' });
		expect(allSecond).toEqual(allFirst);

		const globalRows = await db.select().from(notificationGlobalOptouts);
		expect(globalRows).toHaveLength(1);
		expect(globalRows[0]?.source).toBe('link');
		expect(globalRows[0]?.userId).toBe(ana.id);
	});

	it('POST desde otro origen a /baja/[token]?/proyecto o ?/todos no se reescribe en wrapWorker (CSRF activo)', async () => {
		const forwarded: Request[] = [];
		const wrapped = wrapWorker({
			fetch: vi.fn((req: Request) => {
				forwarded.push(req);
				// SvelteKit rechaza POST de formulario con Origin distinto a PUBLIC_ORIGIN con 403.
				return new Response('Cross-site POST form submissions are forbidden', { status: 403 });
			})
		});
		const ctx = {
			waitUntil: vi.fn(),
			passThroughOnException: vi.fn()
		} as unknown as ExecutionContext;
		const env = { PUBLIC_ORIGIN: TEST_ORIGIN, BETTER_AUTH_SECRET: TEST_SECRET };

		for (const action of ['?/proyecto', '?/todos']) {
			const req = new Request(`${TEST_ORIGIN}/baja/tok.1.2${action}`, {
				method: 'POST',
				headers: {
					origin: 'https://sitio-ajeno.example',
					'content-type': 'application/x-www-form-urlencoded'
				},
				body: ''
			});
			const res = await wrapped.fetch(req, env, ctx);
			expect(res.status).toBe(403);
			expect(forwarded.at(-1)?.headers.get('origin')).toBe('https://sitio-ajeno.example');
		}
	});
});
