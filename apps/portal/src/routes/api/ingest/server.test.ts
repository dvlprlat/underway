// La ruta usa `env` de `cloudflare:workers` (módulo falso del acuerdo A2) con la D1 del arnés A1.
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { env, resetTestEnv } from '#lib/server/testing/cloudflare-workers.js';
import { seedIngestFixtures, type IngestFixtures } from '#lib/server/ingest/test-fixtures.js';
import type { RequestEvent } from '@sveltejs/kit';
import { handleSecurityHeaders } from '#lib/server/security-headers.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fallback, POST } from './+server.js';

// Levantar el proxy de wrangler en frío puede tardar más que el límite por defecto de un hook.
let d1: TestD1;
let fx: IngestFixtures;

beforeAll(async () => {
	d1 = await createTestD1();
	fx = await seedIngestFixtures(d1.db);
	Object.assign(env, {
		DB: d1.db,
		INGEST_RATE_LIMITER: { limit: () => Promise.resolve({ success: true }) }
	});
}, 30_000);
afterAll(async () => {
	resetTestEnv();
	await d1.dispose();
});

type Handler = typeof POST;
const call = (handler: Handler, request: Request) =>
	handler({ request } as Parameters<Handler>[0]) as Promise<Response>;

describe('/api/ingest', () => {
	it('POST válido responde 200 y deja la fila en snapshots', async () => {
		const body = {
			schemaVersion: 1,
			project: 'demo',
			branch: 'main',
			commit: 'a1b2c3d',
			baseCommit: null,
			sentAt: '2026-12-15T18:04:00Z',
			full: true,
			config: {
				proyecto: 'demo',
				etapas: [{ nombre: 'Base', specs: [{ id: '001-a', titulo: 'A' }] }]
			},
			specs: [
				{
					id: '001-a',
					files: { spec: true, plan: false, tasks: true },
					tasks: { total: 1, done: 1 },
					items: [{ text: 'Hecha', done: true, phase: null }]
				}
			]
		};
		const response = await call(
			POST,
			new Request('http://localhost/api/ingest', {
				method: 'POST',
				headers: { 'content-type': 'application/json', authorization: `Bearer ${fx.demo.token}` },
				body: JSON.stringify(body)
			})
		);
		expect(response.status).toBe(200);
		const json = await response.json<{ snapshotId: string; updatedSpecs: string[] }>();
		expect(json.updatedSpecs).toEqual(['001-a']);
		const row = await d1.db
			.prepare('SELECT branch FROM snapshots WHERE id = ?')
			.bind(json.snapshotId)
			.first<{ branch: string }>();
		expect(row?.branch).toBe('main');
	});

	it.each(['GET', 'PUT'])('%s responde 405 en JSON con Allow: POST', async (method) => {
		const response = await call(fallback, new Request('http://localhost/api/ingest', { method }));
		expect(response.status).toBe(405);
		expect(response.headers.get('allow')).toBe('POST');
		expect(response.headers.get('content-type')).toContain('application/json');
		expect(await response.json()).toMatchObject({ error: 'method_not_allowed' });
	});

	it('una respuesta de /api/ingest pasa por handleSecurityHeaders con X-Robots-Tag: noindex (FR-026)', async () => {
		const request = new Request('http://localhost/api/ingest', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: '{}'
		});
		const event = { url: new URL(request.url), request } as RequestEvent;
		const response = await handleSecurityHeaders({ event, resolve: () => call(POST, request) });
		expect(response.status).toBe(401);
		expect(response.headers.get('x-robots-tag')).toBe('noindex');
		expect(response.headers.get('content-type')).toContain('application/json');
		expect(await response.json()).toMatchObject({ error: 'unauthorized' });
	});
});
