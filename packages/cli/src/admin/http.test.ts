import { describe, expect, it, vi } from 'vitest';
import { adminRequest, resolvePortalUrl, type AdminMethod } from './http.ts';

const TOKEN = 'secreto-cli-admin-no-imprimir';

const inputUrl = (input: RequestInfo | URL): string =>
	typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

describe('resolvePortalUrl', () => {
	it('no tiene dirección por defecto y quita las barras finales', () => {
		expect(resolvePortalUrl(undefined)).toMatchObject({ ok: false });
		expect(resolvePortalUrl('   ')).toMatchObject({ ok: false });
		expect(resolvePortalUrl('http://localhost:5173///')).toEqual({
			ok: true,
			url: 'http://localhost:5173'
		});
	});
});

describe('adminRequest', () => {
	it.each<AdminMethod>(['POST', 'PATCH', 'PUT', 'DELETE'])(
		'%s siempre envía content-type: application/json y cuerpo JSON (R2)',
		async (method) => {
			const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
			const fakeFetch: typeof fetch = (input, init) => {
				calls.push({ url: inputUrl(input), init });
				return Promise.resolve(
					new Response(JSON.stringify({ ok: true }), {
						status: 200,
						headers: { 'content-type': 'application/json' }
					})
				);
			};
			const res = await adminRequest(
				{ fetch: fakeFetch, baseUrl: 'https://avances.astel.mx', token: TOKEN },
				method,
				'/clients'
			);
			expect(res.kind).toBe('ok');
			expect(calls).toHaveLength(1);
			const headers = calls[0]?.init?.headers as Record<string, string>;
			expect(headers['content-type']).toBe('application/json');
			expect(headers.authorization).toBe(`Bearer ${TOKEN}`);
			expect(headers.accept).toBe('application/json');
			expect(calls[0]?.init?.body).toBe('{}');
		}
	);

	it('GET no manda content-type ni cuerpo', async () => {
		let captured: RequestInit | undefined;
		const fakeFetch: typeof fetch = (_input, init) => {
			captured = init;
			return Promise.resolve(new Response(JSON.stringify({ clients: [] }), { status: 200 }));
		};
		const res = await adminRequest(
			{ fetch: fakeFetch, baseUrl: 'https://avances.astel.mx', token: TOKEN },
			'GET',
			'/clients'
		);
		expect(res.kind).toBe('ok');
		const headers = captured?.headers as Record<string, string>;
		expect(headers['content-type']).toBeUndefined();
		expect(captured?.body).toBeUndefined();
	});

	it('un 503 hace un solo intento (sin reintentos, FR-018)', async () => {
		const fakeFetch = vi.fn<typeof fetch>(() =>
			Promise.resolve(
				new Response(JSON.stringify({ error: 'internal_error', message: 'Error' }), { status: 503 })
			)
		);
		const res = await adminRequest(
			{ fetch: fakeFetch, baseUrl: 'https://avances.astel.mx', token: TOKEN },
			'POST',
			'/projects/tienda/tokens'
		);
		expect(fakeFetch).toHaveBeenCalledTimes(1);
		expect(res.kind).toBe('http-error');
		if (res.kind === 'http-error') {
			expect(res.status).toBe(503);
		}
	});

	it('timeout y error de red devuelven kind network sin incluir la llave', async () => {
		const timeoutFetch: typeof fetch = () => {
			const err = new Error('aborted');
			err.name = 'TimeoutError';
			return Promise.reject(err);
		};
		const resTimeout = await adminRequest(
			{ fetch: timeoutFetch, baseUrl: 'https://avances.astel.mx', token: TOKEN, timeoutMs: 5000 },
			'GET',
			'/clients'
		);
		expect(resTimeout.kind).toBe('network');
		if (resTimeout.kind === 'network') {
			expect(resTimeout.cause).toContain('5 s');
			expect(resTimeout.cause).not.toContain(TOKEN);
		}

		const netFetch: typeof fetch = () => Promise.reject(new Error(`ECONNREFUSED con ${TOKEN}`));
		const resNet = await adminRequest(
			{ fetch: netFetch, baseUrl: 'https://avances.astel.mx', token: TOKEN },
			'GET',
			'/clients'
		);
		expect(resNet.kind).toBe('network');
		if (resNet.kind === 'network') {
			expect(resNet.cause).not.toContain(TOKEN);
		}
	});

	it('una respuesta que no es JSON devuelve unexpected', async () => {
		const fakeFetch: typeof fetch = () =>
			Promise.resolve(new Response('<html>502</html>', { status: 502 }));
		const res = await adminRequest(
			{ fetch: fakeFetch, baseUrl: 'https://avances.astel.mx', token: TOKEN },
			'GET',
			'/clients'
		);
		expect(res).toEqual({ kind: 'unexpected', status: 502 });
	});
});
