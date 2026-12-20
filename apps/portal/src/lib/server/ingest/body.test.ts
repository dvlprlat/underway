import { describe, expect, it } from 'vitest';
import { declaredLengthTooLarge, MAX_BODY_BYTES, readBodyLimited } from './body.js';
import { errorResponse, methodNotAllowed } from './errors.js';

/** Petición con un cuerpo en stream (sin `Content-Length` calculado) y cabeceras a mano. */
function streamed(size: number, headers: Record<string, string> = {}, chunk = 64 * 1024) {
	let sent = 0;
	const body = new ReadableStream<Uint8Array>({
		pull(controller) {
			if (sent >= size) return controller.close();
			const n = Math.min(chunk, size - sent);
			controller.enqueue(new Uint8Array(n).fill(0x61));
			sent += n;
		}
	});
	return new Request('http://x/api/ingest', {
		method: 'POST',
		body,
		headers,
		duplex: 'half'
	} as RequestInit);
}

describe('declaredLengthTooLarge', () => {
	const req = (h?: string) =>
		new Request('http://x', {
			method: 'POST',
			headers: h === undefined ? {} : { 'content-length': h }
		});

	it('solo mira la cabecera', () => {
		expect(declaredLengthTooLarge(req())).toBe(false);
		expect(declaredLengthTooLarge(req(String(MAX_BODY_BYTES)))).toBe(false);
		expect(declaredLengthTooLarge(req(String(MAX_BODY_BYTES + 1)))).toBe(true);
		expect(declaredLengthTooLarge(req('2000000'))).toBe(true);
		expect(declaredLengthTooLarge(req('abc'))).toBe(false);
	});
});

describe('readBodyLimited', () => {
	it('sin content-length lee hasta el tope', async () => {
		const result = await readBodyLimited(streamed(1000));
		expect(result).toEqual({ ok: true, text: 'a'.repeat(1000) });
	});

	it('exactamente 1 MB pasa', async () => {
		const result = await readBodyLimited(streamed(MAX_BODY_BYTES));
		expect(result.ok).toBe(true);
		if (result.ok) expect(result.text).toHaveLength(MAX_BODY_BYTES);
	});

	it('1 MB + 1 no pasa', async () => {
		expect(await readBodyLimited(streamed(MAX_BODY_BYTES + 1))).toEqual({ ok: false });
	});

	it('un content-length falso menor que el cuerpo no salta el tope', async () => {
		const request = streamed(2 * MAX_BODY_BYTES, { 'content-length': '10' });
		expect(declaredLengthTooLarge(request)).toBe(false);
		expect(await readBodyLimited(request)).toEqual({ ok: false });
	});

	it('sin cuerpo: texto vacío', async () => {
		expect(await readBodyLimited(new Request('http://x', { method: 'POST' }))).toEqual({
			ok: true,
			text: ''
		});
	});
});

describe('errorResponse', () => {
	it('JSON con la forma de §5', async () => {
		const response = errorResponse('unknown_spec', { detail: { specs: ['x'] } });
		expect(response.status).toBe(400);
		expect(response.headers.get('content-type')).toContain('application/json');
		expect(await response.json()).toEqual({
			error: 'unknown_spec',
			message: 'Hay specs que no están en .avances.yml.',
			detail: { specs: ['x'] }
		});
	});

	it('405 con Allow: POST', async () => {
		const response = methodNotAllowed();
		expect(response.status).toBe(405);
		expect(response.headers.get('allow')).toBe('POST');
		expect(await response.json()).toEqual({
			error: 'method_not_allowed',
			message: 'Solo se acepta POST en /api/ingest.'
		});
	});
});
