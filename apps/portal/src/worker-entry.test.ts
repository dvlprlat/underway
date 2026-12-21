// Pruebas del envoltorio del Worker (`src/worker-entry.ts`, T010).
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { taskKey, verifyTaskKey } from '#lib/server/notifications/token.js';
import { wrapWorker, type InnerWorker, type WrappedWorkerEnv } from './worker-entry.js';

const TEST_ENV: WrappedWorkerEnv = {
	PUBLIC_ORIGIN: 'https://avances.astel.mx',
	BETTER_AUTH_SECRET: 'secreto-de-prueba-worker-entry-013'
};

function fakeContext() {
	const promises: Promise<unknown>[] = [];
	const ctx = {
		waitUntil: vi.fn((p: Promise<unknown>) => {
			promises.push(p);
		}),
		passThroughOnException: vi.fn()
	} as unknown as ExecutionContext;
	return { ctx, promises };
}

describe('worker-entry.ts · wrapWorker (T010)', () => {
	it('no importa ni reexporta nada de SvelteKit, #lib ni otros módulos', () => {
		const source = readFileSync(new URL('./worker-entry.ts', import.meta.url), 'utf8');
		expect(source).not.toMatch(/^\s*import\s/m);
		expect(source).not.toMatch(/^\s*export\b.*\bfrom\b/m);
		expect(source).not.toMatch(/\bimport\s*\(/m);
	});

	it('reescribe Origin en POST /baja/<token>/un-clic preservando cuerpo y cabeceras', async () => {
		const received: Request[] = [];
		const inner: InnerWorker = {
			fetch: vi.fn((req: Request) => {
				received.push(req);
				return new Response('', { status: 200 });
			})
		};
		const wrapped = wrapWorker(inner);
		const { ctx } = fakeContext();

		const req = new Request('https://avances.astel.mx/baja/abc_123.def-456.ghi789/un-clic', {
			method: 'POST',
			headers: {
				'content-type': 'application/x-www-form-urlencoded',
				'x-custom': '1'
			},
			body: 'List-Unsubscribe=One-Click'
		});

		const res = await wrapped.fetch(req, TEST_ENV, ctx);
		expect(res.status).toBe(200);
		expect(received).toHaveLength(1);
		const forwarded = received[0];
		expect(forwarded.headers.get('origin')).toBe(TEST_ENV.PUBLIC_ORIGIN);
		expect(forwarded.headers.get('x-custom')).toBe('1');
		expect(forwarded.headers.get('content-type')).toBe('application/x-www-form-urlencoded');
		expect(await forwarded.text()).toBe('List-Unsubscribe=One-Click');
	});

	it('también reemplaza un Origin ajeno en POST /baja/<token>/un-clic', async () => {
		const received: Request[] = [];
		const inner: InnerWorker = {
			fetch: vi.fn((req: Request) => {
				received.push(req);
				return new Response('', { status: 200 });
			})
		};
		const wrapped = wrapWorker(inner);
		const { ctx } = fakeContext();

		const req = new Request('https://avances.astel.mx/baja/tok.1.2/un-clic', {
			method: 'POST',
			headers: {
				origin: 'https://mail.google.com',
				'content-type': 'application/x-www-form-urlencoded'
			},
			body: 'List-Unsubscribe=One-Click'
		});

		await wrapped.fetch(req, TEST_ENV, ctx);
		expect(received[0].headers.get('origin')).toBe(TEST_ENV.PUBLIC_ORIGIN);
	});

	it.each([
		['POST', '/baja/x/un-clic/otra'],
		['GET', '/baja/x/un-clic'],
		['POST', '/baja/x'],
		['POST', '/baja//un-clic'],
		['POST', '/baja/con%20espacio/un-clic'],
		['POST', '/login'],
		['POST', '/_tareas/correos']
	])('no reescribe %s %s', async (method, path) => {
		const received: Request[] = [];
		const inner: InnerWorker = {
			fetch: vi.fn((req: Request) => {
				received.push(req);
				return new Response('ok', { status: 200 });
			})
		};
		const wrapped = wrapWorker(inner);
		const { ctx } = fakeContext();

		const req = new Request(`https://avances.astel.mx${path}`, {
			method,
			headers: method === 'POST' ? { 'content-type': 'application/x-www-form-urlencoded' } : {},
			body: method === 'POST' ? 'a=1' : undefined
		});

		await wrapped.fetch(req, TEST_ENV, ctx);
		expect(received[0]).toBe(req);
		expect(received[0].headers.get('origin')).toBeNull();
	});

	it('scheduled llama a POST /_tareas/correos con la clave correcta dentro de waitUntil', async () => {
		const received: Request[] = [];
		const inner: InnerWorker = {
			fetch: vi.fn((req: Request) => {
				received.push(req);
				return new Response(JSON.stringify({ decided: 0, sent: 0, failed: 0, skipped: 0 }), {
					status: 200,
					headers: { 'content-type': 'application/json' }
				});
			})
		};
		const wrapped = wrapWorker(inner);
		const { ctx, promises } = fakeContext();
		const scheduledTime = Date.UTC(2026, 11, 20, 14, 0, 0);
		const controller = {
			cron: '0 14-17 * * *',
			scheduledTime,
			noRetry: vi.fn()
		} as unknown as ScheduledController;

		await wrapped.scheduled(controller, TEST_ENV, ctx);
		expect(promises).toHaveLength(1);
		await Promise.all(promises);

		expect(received).toHaveLength(1);
		const req = received[0];
		expect(req.method).toBe('POST');
		expect(req.url).toBe('https://avances.astel.mx/_tareas/correos');
		expect(req.headers.get('content-type')).toBe('application/json');

		const headerKey = req.headers.get('x-avances-tarea');
		expect(headerKey).toBe(await taskKey(TEST_ENV.BETTER_AUTH_SECRET));
		expect(await verifyTaskKey(TEST_ENV.BETTER_AUTH_SECRET, headerKey)).toBe(true);

		expect(await req.json()).toEqual({ scheduledTime });
	});

	it('scheduled es async y rechaza cuando /_tareas/correos responde error (P1-5)', async () => {
		const inner: InnerWorker = {
			fetch: vi.fn(() => new Response('error interno', { status: 500 }))
		};
		const wrapped = wrapWorker(inner);
		const { ctx, promises } = fakeContext();
		const controller = {
			cron: '0 14-17 * * *',
			scheduledTime: Date.UTC(2026, 11, 20, 14, 0, 0),
			noRetry: vi.fn()
		} as unknown as ScheduledController;

		await expect(wrapped.scheduled(controller, TEST_ENV, ctx)).rejects.toThrow(/500/);
		expect(promises).toHaveLength(1);
	});
});
