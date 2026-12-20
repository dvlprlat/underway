import { describe, expect, it } from 'vitest';
import { ingestUrl, sendPayload, type HttpDeps } from './http.ts';

const ok = { snapshotId: 's1', updatedSpecs: ['003-carrito'], events: 2 };
const json = (status: number, body: unknown) =>
	new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function fakeDeps(responses: (Response | Error)[]) {
	const calls: { url: string; init: RequestInit }[] = [];
	const sleeps: number[] = [];
	const deps: HttpDeps = {
		fetch: ((url: string, init: RequestInit) => {
			calls.push({ url, init });
			const next = responses.shift();
			if (!next) return Promise.reject(new Error('sin más respuestas'));
			if (next instanceof Error) return Promise.reject(next);
			return Promise.resolve(next);
		}) as typeof fetch,
		sleep: (ms) => {
			sleeps.push(ms);
			return Promise.resolve();
		}
	};
	return { deps, calls, sleeps };
}

const URL_ = 'http://portal.test/api/ingest';

describe('ingestUrl', () => {
	it('por defecto avances.astel.mx; quita barras finales', () => {
		expect(ingestUrl(undefined)).toBe('https://avances.astel.mx/api/ingest');
		expect(ingestUrl('')).toBe('https://avances.astel.mx/api/ingest');
		expect(ingestUrl('http://localhost:5173/')).toBe('http://localhost:5173/api/ingest');
	});
});

describe('sendPayload', () => {
	it('POST con JSON y Bearer; éxito al primer intento', async () => {
		const { deps, calls, sleeps } = fakeDeps([json(200, ok)]);
		expect(await sendPayload(deps, URL_, 'avn_x', { a: 1 })).toEqual({ kind: 'ok', body: ok });
		expect(calls).toHaveLength(1);
		expect(calls[0]!.init.method).toBe('POST');
		expect(calls[0]!.init.body).toBe('{"a":1}');
		expect(calls[0]!.init.headers).toEqual({
			'content-type': 'application/json',
			authorization: 'Bearer avn_x'
		});
		expect(calls[0]!.init.signal).toBeInstanceOf(AbortSignal);
		expect(sleeps).toEqual([]);
	});

	it('red, 429 y 5xx (incluido 500 internal_error) se reintentan con 1 s y 3 s', async () => {
		const { deps, calls, sleeps } = fakeDeps([
			new TypeError('fetch failed'),
			json(429, { error: 'rate_limited', message: '...' }),
			json(200, ok)
		]);
		expect((await sendPayload(deps, URL_, 't', {})).kind).toBe('ok');
		expect(calls).toHaveLength(3);
		expect(sleeps).toEqual([1000, 3000]);

		const failing = fakeDeps([
			json(500, { error: 'internal_error', message: 'x' }),
			json(503, {}),
			json(500, { error: 'internal_error', message: 'x' })
		]);
		expect(await sendPayload(failing.deps, URL_, 't', {})).toEqual({
			kind: 'failed',
			cause: 'HTTP 500 internal_error'
		});
		expect(failing.calls).toHaveLength(3);
	});

	it('otros 4xx no se reintentan y traen error, message y detail', async () => {
		const { deps, calls } = fakeDeps([
			json(400, { error: 'unknown_spec', message: 'Hay specs...', detail: { specs: ['x'] } })
		]);
		expect(await sendPayload(deps, URL_, 't', {})).toEqual({
			kind: 'rejected',
			status: 400,
			error: 'unknown_spec',
			message: 'Hay specs...',
			detail: { specs: ['x'] }
		});
		expect(calls).toHaveLength(1);
	});

	it('un 4xx sin JSON da un error genérico', async () => {
		const { deps } = fakeDeps([new Response('Forbidden', { status: 403 })]);
		expect(await sendPayload(deps, URL_, 't', {})).toEqual({
			kind: 'rejected',
			status: 403,
			error: 'http_403',
			message: 'El portal respondió HTTP 403.'
		});
	});

	it('timeout real: sin respuesta en el tiempo límite cuenta como falla reintentable', async () => {
		const deps: HttpDeps = {
			timeoutMs: 20,
			sleep: () => Promise.resolve(),
			fetch: ((_url: string, init: RequestInit) =>
				new Promise((_resolve, reject) => {
					init.signal!.addEventListener('abort', () => reject(init.signal!.reason as Error));
				})) as typeof fetch
		};
		expect(await sendPayload(deps, URL_, 't', {})).toEqual({
			kind: 'failed',
			cause: 'sin respuesta en 0.02 s'
		});
	});
});
