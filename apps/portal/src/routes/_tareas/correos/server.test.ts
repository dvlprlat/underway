// Pruebas de la ruta interna `POST /_tareas/correos` (T009, P1-3, contracts/rutas.md).
import { avancesConfigSchema } from '@avances/core';
import type { RequestEvent } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAdminTables } from '#lib/server/admin/test-fixtures.js';
import { getDb } from '#lib/server/db/index.js';
import { notificationRuns, projects } from '#lib/server/db/schema.js';
import { recordProjectDay } from '#lib/server/history/record.js';
import { enableNotifications } from '#lib/server/notifications/settings.js';
import { taskKey } from '#lib/server/notifications/token.js';
import { setSpecState } from '#lib/server/project-view-fixtures.js';
import { handleSecurityHeaders } from '#lib/server/security-headers.js';
import {
	addMember,
	fillTestEnv,
	insertClient,
	insertProject,
	insertUser,
	TEST_ORIGIN,
	TEST_SECRET
} from '#lib/server/testing/access-fixtures.js';
import { resetTestEnv } from '#lib/server/testing/cloudflare-workers.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import { fallback, POST } from './+server.js';

const URL_TASK = `${TEST_ORIGIN}/_tareas/correos`;

type Handler = typeof POST;

/** Pasa la respuesta HTTP real por `handleSecurityHeaders`, igual que en el Worker. */
async function through(handler: Handler, request: Request): Promise<Response> {
	const event = { url: new URL(request.url), request } as RequestEvent;
	return handleSecurityHeaders({
		event,
		resolve: () => handler({ request } as Parameters<Handler>[0]) as Promise<Response>
	});
}

async function expectNotFoundJson(response: Response): Promise<void> {
	expect(response.status).toBe(404);
	expect(response.headers.get('content-type')).toContain('application/json');
	expect(response.headers.get('cache-control')).toBe('private, no-store');
	expect(response.headers.get('x-robots-tag')).toBe('noindex');
	expect(response.headers.get('referrer-policy')).toBe('same-origin');
	expect(response.headers.get('x-content-type-options')).toBe('nosniff');
	expect(await response.json()).toEqual({
		error: 'not_found',
		message: 'No encontrado.'
	});
}

describe('/_tareas/correos', () => {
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

	afterEach(() => {
		vi.useRealTimers();
	});

	it('sin clave responde 404 en JSON con cabeceras de seguridad y no corre nada (P1-3)', async () => {
		const request = new Request(URL_TASK, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: '{}'
		});
		await expectNotFoundJson(await through(POST, request));
	});

	it('con clave de otro secreto responde el mismo 404 en JSON (P1-3)', async () => {
		const wrongKey = await taskKey('otro-secreto-distinto');
		const request = new Request(URL_TASK, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				'x-avances-tarea': wrongKey
			},
			body: '{}'
		});
		await expectNotFoundJson(await through(POST, request));
	});

	it('GET incluso con Accept text/html responde el mismo 404 en JSON (P1-3)', async () => {
		const request = new Request(URL_TASK, {
			method: 'GET',
			headers: { accept: 'text/html' }
		});
		await expectNotFoundJson(await through(fallback, request));
	});

	it('cuerpo de formulario responde el mismo 404 en JSON incluso con clave buena (P1-3)', async () => {
		const validKey = await taskKey(TEST_SECRET);
		const request = new Request(URL_TASK, {
			method: 'POST',
			headers: {
				'content-type': 'application/x-www-form-urlencoded',
				'x-avances-tarea': validKey
			},
			body: 'a=1'
		});
		await expectNotFoundJson(await through(POST, request));
	});

	it('con clave buena y JSON corre runProgressEmails y responde 200 con cabeceras', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});
		const ana = await insertUser(d1.db, { email: 'ana@example.com' });
		await addMember(d1.db, project.id, ana.id);

		const config = avancesConfigSchema.parse({
			proyecto: 'tienda',
			etapas: [{ nombre: 'Base', specs: [{ id: '001-base', titulo: 'Base' }] }]
		});
		const day18 = new Date('2026-12-18T18:00:00Z');
		await db
			.update(projects)
			.set({ configJson: JSON.stringify(config), configReceivedAt: day18 })
			.where(eq(projects.id, project.id));
		await setSpecState(d1.db, project.id, {
			specId: '001-base',
			status: 'in_progress',
			total: 5,
			done: 4,
			updatedAt: day18
		});
		await enableNotifications(db, project.id, { now: day18 });

		const day19 = new Date('2026-12-19T18:00:00Z');
		await setSpecState(d1.db, project.id, {
			specId: '001-base',
			status: 'done',
			total: 5,
			done: 5,
			updatedAt: day19
		});
		await recordProjectDay(db, project.id, day19, () => day19);

		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-12-20T14:00:00Z'));

		const validKey = await taskKey(TEST_SECRET);
		const request = new Request(URL_TASK, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				'x-avances-tarea': validKey
			},
			body: JSON.stringify({ scheduledTime: Date.now() })
		});

		const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
		try {
			const response = await through(POST, request);
			expect(response.status).toBe(200);
			expect(response.headers.get('content-type')).toContain('application/json');
			expect(response.headers.get('cache-control')).toBe('private, no-store');
			expect(response.headers.get('x-robots-tag')).toBe('noindex');
			expect(await response.json()).toEqual({
				decided: 1,
				sent: 1,
				failed: 0,
				skipped: 0
			});
		} finally {
			infoSpy.mockRestore();
		}

		const runs = await db.select().from(notificationRuns);
		expect(runs).toHaveLength(1);
		expect(runs[0]?.day).toBe('2026-12-20');
	});
});
