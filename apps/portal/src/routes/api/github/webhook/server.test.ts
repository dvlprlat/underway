// La ruta usa `env` de `cloudflare:workers` (módulo falso) con la D1 del arnés y el falso de GitHub.
import { createHmac } from 'node:crypto';
import type { RequestEvent } from '@sveltejs/kit';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeWithRepo, WEBHOOK_SECRET } from '#lib/server/github/test-fixtures.js';
import { handleSecurityHeaders } from '#lib/server/security-headers.js';
import { env, resetTestEnv } from '#lib/server/testing/cloudflare-workers.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { fallback, POST } from './+server.js';

let d1: TestD1;

beforeAll(async () => {
	d1 = await createTestD1();
}, 30_000);
afterAll(async () => {
	resetTestEnv();
	await d1.dispose();
});

const { gh } = fakeWithRepo();
const GITHUB_ENV = {
	GITHUB_APP_CLIENT_ID: gh.clientId,
	GITHUB_APP_SLUG: 'avances-prueba',
	GITHUB_APP_PRIVATE_KEY: gh.privateKeyPem,
	GITHUB_WEBHOOK_SECRET: WEBHOOK_SECRET
};

beforeEach(() => {
	resetTestEnv();
	Object.assign(env, { DB: d1.db, ...GITHUB_ENV });
	vi.stubGlobal('fetch', gh.fetch);
});
afterEach(() => {
	vi.unstubAllGlobals();
});

type Handler = typeof POST;
const URL_WEBHOOK = 'https://avances.astel.mx/api/github/webhook';

/** Pasa la respuesta por `handleSecurityHeaders`, como en el Worker. */
async function through(handler: Handler, request: Request) {
	const event = { url: new URL(request.url), request } as RequestEvent;
	return handleSecurityHeaders({
		event,
		resolve: () => handler({ request } as Parameters<Handler>[0]) as Promise<Response>
	});
}

function signed(body: string, delivery: string, event = 'ping') {
	return new Request(URL_WEBHOOK, {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			'x-github-event': event,
			'x-github-delivery': delivery,
			'x-hub-signature-256': `sha256=${createHmac('sha256', WEBHOOK_SECRET).update(body).digest('hex')}`
		},
		body
	});
}

function expectHeaders(response: Response) {
	expect(response.headers.get('x-robots-tag')).toBe('noindex');
	expect(response.headers.get('x-content-type-options')).toBe('nosniff');
	expect(response.headers.get('referrer-policy')).toBe('same-origin');
	expect(response.headers.get('content-type')).toContain('application/json');
}

describe('/api/github/webhook', () => {
	it('ping firmado → 200 con las cabeceras de seguridad', async () => {
		const response = await through(POST, signed('{"zen":"x"}', 'ruta-1'));
		expect(response.status).toBe(200);
		expectHeaders(response);
		expect(await response.json()).toEqual({ ok: true });
	});

	it('firma inválida → 401 con las cabeceras de seguridad', async () => {
		const request = signed('{"zen":"x"}', 'ruta-2');
		const tampered = new Request(request, { body: '{"zen":"y"}' });
		const response = await through(POST, tampered);
		expect(response.status).toBe(401);
		expectHeaders(response);
	});

	it.each(['GET', 'PUT', 'DELETE'])('%s → 405 en JSON con Allow: POST', async (method) => {
		const response = await through(fallback, new Request(URL_WEBHOOK, { method }));
		expect(response.status).toBe(405);
		expect(response.headers.get('allow')).toBe('POST');
		expectHeaders(response);
		expect(await response.json()).toMatchObject({ error: 'method_not_allowed' });
	});

	it('una excepción → 500 internal_error en JSON', async () => {
		Object.assign(env, { DB: undefined });
		const response = await through(POST, signed('{"zen":"x"}', 'ruta-3'));
		expect(response.status).toBe(500);
		expectHeaders(response);
		expect(await response.json()).toMatchObject({ error: 'internal_error' });
	});

	it('sin App configurada: 404 en JSON sin tocar D1 (FR-008)', async () => {
		resetTestEnv();
		const prepare = vi.spyOn(d1.db, 'prepare');
		const batch = vi.spyOn(d1.db, 'batch');
		Object.assign(env, { DB: d1.db, GITHUB_APP_CLIENT_ID: '', GITHUB_APP_SLUG: '' });
		try {
			const response = await through(POST, signed('{"zen":"x"}', 'ruta-4'));
			expect(response.status).toBe(404);
			expectHeaders(response);
			expect(await response.json()).toMatchObject({ error: 'not_found' });
			expect(prepare).not.toHaveBeenCalled();
			expect(batch).not.toHaveBeenCalled();
		} finally {
			prepare.mockRestore();
			batch.mockRestore();
		}
	});
});
