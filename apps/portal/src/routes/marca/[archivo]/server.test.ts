import type { Cookies, RequestEvent } from '@sveltejs/kit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import defaultIconSvg from '#lib/brand/icon.svg?raw';
import { createHandleAuth } from '#lib/server/auth/hook.js';
import type { Auth } from '#lib/server/auth/index.js';
import { SECURITY_HEADERS, handleSecurityHeaders } from '#lib/server/security-headers.js';
import { env, resetTestEnv } from '#lib/server/testing/cloudflare-workers.js';
import { makeTestPng, toBase64 } from '#lib/server/testing/png.js';
import { GET } from './+server.js';

const testEnv = env as unknown as Record<string, unknown>;
const CUSTOM_LOGO =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 24"><rect width="80" height="24"/></svg>';
const CUSTOM_ICON =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>';

function callGet(archivo: string, headers: Record<string, string> = {}, search = '') {
	const url = new URL(`https://avances.astel.mx/marca/${archivo}${search}`);
	return GET({
		params: { archivo },
		url,
		request: new Request(url, { headers })
	} as Parameters<typeof GET>[0]);
}

afterEach(() => {
	resetTestEnv();
	vi.restoreAllMocks();
});

describe('GET /marca/[archivo]', () => {
	it('sirve icono.svg por defecto con cabeceras de caché y CSP propia', async () => {
		const response = await callGet('icono.svg');
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toContain('image/svg+xml');
		expect(response.headers.get('cache-control')).toBe('public, max-age=3600');
		expect(response.headers.get('content-security-policy')).toBe(
			"default-src 'none'; style-src 'unsafe-inline'"
		);
		expect(response.headers.get('set-cookie')).toBeNull();
		expect(await response.text()).toBe(defaultIconSvg.trim());
	});

	it('sirve logo.svg e icono.svg configurados en el Worker', async () => {
		testEnv.BRAND_LOGO_SVG = CUSTOM_LOGO;
		testEnv.BRAND_ICON_SVG = CUSTOM_ICON;

		const logo = await callGet('logo.svg');
		expect(logo.status).toBe(200);
		expect(logo.headers.get('content-type')).toContain('image/svg+xml');
		expect(logo.headers.get('cache-control')).toBe('public, max-age=3600');
		expect(logo.headers.get('content-security-policy')).toBe(
			"default-src 'none'; style-src 'unsafe-inline'"
		);
		expect(await logo.text()).toBe(CUSTOM_LOGO);

		const icon = await callGet('icono.svg');
		expect(icon.status).toBe(200);
		expect(await icon.text()).toBe(CUSTOM_ICON);
	});

	it('responde 404 para logo.svg sin configurar y para cualquier otro archivo', async () => {
		expect((await callGet('logo.svg')).status).toBe(404);
		expect((await callGet('otro.svg')).status).toBe(404);
		expect((await callGet('favicon.ico')).status).toBe(404);
	});

	it('al pasar por los hooks con cookie de sesión no lee sesión ni emite Set-Cookie y lleva cabeceras de seguridad', async () => {
		const getAuth = vi.fn((): Auth => {
			throw new Error('no debía leer sesión');
		});
		const set = vi.fn();
		const url = new URL('https://avances.astel.mx/marca/icono.svg');
		const event = {
			url,
			request: new Request(url, { headers: { cookie: 'better-auth.session_token=abc' } }),
			cookies: { set } as unknown as Cookies,
			locals: {} as App.Locals
		};
		const handleAuth = createHandleAuth({ getAuth });
		const response = await handleSecurityHeaders({
			event: event as unknown as RequestEvent,
			resolve: async (e) =>
				await handleAuth({
					event: e,
					resolve: async () => await callGet('icono.svg')
				})
		});

		expect(response.status).toBe(200);
		expect(getAuth).not.toHaveBeenCalled();
		expect(set).not.toHaveBeenCalled();
		expect(response.headers.get('set-cookie')).toBeNull();
		for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
			expect(response.headers.get(name)).toBe(value);
		}
	});
});

describe('GET /marca/logo-correo.png (T184)', () => {
	const png = makeTestPng();

	it('responde 404 sin BRAND_EMAIL_LOGO_PNG o con un valor inválido', async () => {
		expect((await callGet('logo-correo.png')).status).toBe(404);
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		testEnv.BRAND_EMAIL_LOGO_PNG = 'no-es-un-png';
		expect((await callGet('logo-correo.png')).status).toBe(404);
	});

	it('sirve los bytes exactos como image/png con caché larga, ETag y nosniff', async () => {
		testEnv.BRAND_EMAIL_LOGO_PNG = toBase64(png);
		const response = await callGet('logo-correo.png');
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toBe('image/png');
		expect(response.headers.get('x-content-type-options')).toBe('nosniff');
		expect(response.headers.get('content-length')).toBe(String(png.length));
		expect(response.headers.get('etag')).toMatch(/^"[0-9a-f]{8}"$/);
		expect(response.headers.get('set-cookie')).toBeNull();
		expect(new Uint8Array(await response.arrayBuffer())).toEqual(png);
	});

	it('con la versión vigente en la URL es inmutable por un año; sin ella o con otra, solo una hora', async () => {
		testEnv.BRAND_EMAIL_LOGO_PNG = toBase64(png);
		const etag = (await callGet('logo-correo.png')).headers.get('etag') ?? '';
		const version = etag.replaceAll('"', '');
		const current = await callGet('logo-correo.png', {}, `?v=${version}`);
		expect(current.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
		for (const search of ['', '?v=viejo']) {
			const other = await callGet('logo-correo.png', {}, search);
			expect(other.headers.get('cache-control')).toBe('public, max-age=3600');
		}
	});

	it('responde 304 sin cuerpo si el ETag coincide', async () => {
		testEnv.BRAND_EMAIL_LOGO_PNG = toBase64(png);
		const etag = (await callGet('logo-correo.png')).headers.get('etag') ?? '';
		const response = await callGet('logo-correo.png', { 'if-none-match': etag });
		expect(response.status).toBe(304);
		expect(response.headers.get('etag')).toBe(etag);
		expect(await response.text()).toBe('');
		expect((await callGet('logo-correo.png', { 'if-none-match': '"otro"' })).status).toBe(200);
	});

	it('pasa por los hooks sin leer sesión ni Set-Cookie y con noindex y el resto de cabeceras de seguridad', async () => {
		testEnv.BRAND_EMAIL_LOGO_PNG = toBase64(png);
		const getAuth = vi.fn((): Auth => {
			throw new Error('no debía leer sesión');
		});
		const set = vi.fn();
		const url = new URL('https://avances.astel.mx/marca/logo-correo.png');
		const event = {
			url,
			request: new Request(url, { headers: { cookie: 'better-auth.session_token=abc' } }),
			cookies: { set } as unknown as Cookies,
			locals: {} as App.Locals,
			params: { archivo: 'logo-correo.png' }
		};
		const handleAuth = createHandleAuth({ getAuth });
		const response = await handleSecurityHeaders({
			event: event as unknown as RequestEvent,
			resolve: async (e) =>
				await handleAuth({
					event: e,
					resolve: async () => await GET(e as unknown as Parameters<typeof GET>[0])
				})
		});

		expect(response.status).toBe(200);
		expect(getAuth).not.toHaveBeenCalled();
		expect(set).not.toHaveBeenCalled();
		expect(response.headers.get('set-cookie')).toBeNull();
		expect(response.headers.get('content-security-policy')).toBe("default-src 'none'");
		for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
			expect(response.headers.get(name)).toBe(value);
		}
		expect(response.headers.get('x-robots-tag')).toBe('noindex');
	});
});
