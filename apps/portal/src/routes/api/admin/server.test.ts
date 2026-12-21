// Pruebas de cableado de `/api/admin/[...path]/+server.ts` con `cloudflare:workers` falso (A2).
import { ADMIN_TEST_TOKEN } from '#lib/server/admin/test-fixtures.js';
import { handleSecurityHeaders } from '#lib/server/security-headers.js';
import { env, resetTestEnv } from '#lib/server/testing/cloudflare-workers.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import type { RequestEvent } from '@sveltejs/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { withLocale } from '#lib/i18n/locale.js';
import { getLocale } from '#lib/paraglide/runtime.js';
import { fallback } from './[...path]/+server.js';

// Deja pasar la lógica real y anota en qué idioma corre (spec 014, T009): el `message` de la API no debe
// cambiar con PORTAL_LANG, y con el catálogo en inglés vacío un mensaje en español no lo demostraría.
const seenLocales: string[] = [];
vi.mock('#lib/server/admin/api.js', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/server/admin/api.js')>();
	return {
		...actual,
		handleAdminRequest: (...args: Parameters<typeof actual.handleAdminRequest>) => {
			seenLocales.push(getLocale());
			return actual.handleAdminRequest(...args);
		}
	};
});

let d1: TestD1;

beforeAll(async () => {
	d1 = await createTestD1();
}, 30_000);

afterAll(async () => {
	resetTestEnv();
	await d1.dispose();
});

beforeEach(() => {
	seenLocales.length = 0;
	resetTestEnv();
	Object.assign(env, {
		DB: d1.db,
		EMAIL: createMailbox(),
		MAIL_FROM: 'avances@astel.mx',
		PUBLIC_ORIGIN: 'https://avances.astel.mx',
		ADMIN_TOKEN: ADMIN_TEST_TOKEN
	});
});

const callFallback = (request: Request) =>
	fallback({ request } as Parameters<typeof fallback>[0]) as Promise<Response>;

describe('/api/admin/[...path]', () => {
	it('con ADMIN_TOKEN vacío toda petición responde 404 JSON', async () => {
		Object.assign(env, { ADMIN_TOKEN: '' });
		const request = new Request('http://localhost/api/admin/clients', {
			method: 'GET',
			headers: { authorization: 'Bearer ' }
		});
		const response = await callFallback(request);
		expect(response.status).toBe(404);
		expect(response.headers.get('content-type')).toContain('application/json');
		expect(await response.json()).toMatchObject({ error: 'not_found' });
	});

	it('con llave válida a una ruta inexistente responde 404 JSON con mensaje en español', async () => {
		const request = new Request('http://localhost/api/admin/no-existe', {
			method: 'GET',
			headers: { authorization: `Bearer ${ADMIN_TEST_TOKEN}` }
		});
		const response = await callFallback(request);
		expect(response.status).toBe(404);
		expect(response.headers.get('content-type')).toContain('application/json');
		const body = await response.json<{ error: string; message: string }>();
		expect(body.error).toBe('not_found');
		expect(body.message).toContain('No encontrado');
	});

	it('la respuesta pasada por handleSecurityHeaders lleva las tres cabeceras de §11', async () => {
		const request = new Request('http://localhost/api/admin/no-existe', {
			method: 'GET',
			headers: { authorization: `Bearer ${ADMIN_TEST_TOKEN}` }
		});
		const event = { url: new URL(request.url), request } as RequestEvent;
		const response = await handleSecurityHeaders({
			event,
			resolve: () => callFallback(request)
		});
		expect(response.status).toBe(404);
		expect(response.headers.get('x-robots-tag')).toBe('noindex');
		expect(response.headers.get('referrer-policy')).toBe('same-origin');
		expect(response.headers.get('x-content-type-options')).toBe('nosniff');
	});

	it('con PORTAL_LANG=en y la petición en inglés, la API sigue respondiendo en español (spec 014, FR-012)', async () => {
		Object.assign(env, { PORTAL_LANG: 'en' });
		const request = new Request('http://localhost/api/admin/no-existe', {
			method: 'GET',
			headers: { authorization: `Bearer ${ADMIN_TEST_TOKEN}` }
		});
		// Como en producción: el hook de idioma ya puso el de la instancia antes de llegar a la ruta.
		const response = await withLocale('en', () => callFallback(request));
		expect(seenLocales).toEqual(['es']);
		expect(response.status).toBe(404);
		const body = await response.json<{ error: string; message: string }>();
		expect(body.error).toBe('not_found');
		expect(body.message).toContain('No encontrado');
	});

	it('la instancia en español también corre la API en español', async () => {
		const request = new Request('http://localhost/api/admin/no-existe', {
			method: 'GET',
			headers: { authorization: `Bearer ${ADMIN_TEST_TOKEN}` }
		});
		await callFallback(request);
		expect(seenLocales).toEqual(['es']);
	});
});
