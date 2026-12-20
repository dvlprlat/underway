import type { RequestEvent } from '@sveltejs/kit';
import { describe, expect, it } from 'vitest';
import { handleSecurityHeaders, SECURITY_HEADERS } from './security-headers';

const EXPECTED = {
	'x-robots-tag': 'noindex',
	'referrer-policy': 'same-origin',
	'x-content-type-options': 'nosniff'
};

function run(response: Response) {
	const event = { url: new URL('http://localhost/') } as RequestEvent;
	return handleSecurityHeaders({ event, resolve: () => Promise.resolve(response) });
}

describe('handleSecurityHeaders', () => {
	it('declara exactamente las tres cabeceras de §11', () => {
		expect(
			Object.fromEntries(Object.entries(SECURITY_HEADERS).map(([k, v]) => [k.toLowerCase(), v]))
		).toEqual(EXPECTED);
	});

	it.each([200, 404, 500])('agrega las cabeceras a una respuesta %i', async (status) => {
		const response = await run(new Response('x', { status }));
		expect(response.status).toBe(status);
		for (const [name, value] of Object.entries(EXPECTED)) {
			expect(response.headers.get(name)).toBe(value);
		}
	});

	it('funciona con respuestas de cabeceras inmutables (por ejemplo, Response.redirect)', async () => {
		const response = await run(Response.redirect('http://localhost/otra', 303));
		expect(response.headers.get('x-robots-tag')).toBe('noindex');
		expect(response.headers.get('location')).toBe('http://localhost/otra');
	});
});
