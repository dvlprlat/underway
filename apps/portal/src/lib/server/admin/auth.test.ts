import { describe, expect, it } from 'vitest';
import { isAdminAuthorized } from './auth.js';

const TOKEN = 'secreto-admin-de-prueba-32-caracteres-xyz';

function req(authorization?: string): Request {
	const headers = authorization === undefined ? undefined : { authorization };
	return new Request('http://portal.test/api/admin/clients', { headers });
}

describe('isAdminAuthorized', () => {
	it('acepta la llave correcta con Bearer sin importar mayúsculas', async () => {
		expect(await isAdminAuthorized(req(`Bearer ${TOKEN}`), TOKEN)).toBe(true);
		expect(await isAdminAuthorized(req(`bearer ${TOKEN}`), TOKEN)).toBe(true);
		expect(await isAdminAuthorized(req(`BEARER ${TOKEN}`), TOKEN)).toBe(true);
	});

	it('rechaza llave incorrecta del mismo largo o de distinto largo', async () => {
		const sameLength = TOKEN.slice(0, -1) + '0';
		expect(sameLength.length).toBe(TOKEN.length);
		expect(await isAdminAuthorized(req(`Bearer ${sameLength}`), TOKEN)).toBe(false);
		expect(await isAdminAuthorized(req('Bearer corta'), TOKEN)).toBe(false);
		expect(await isAdminAuthorized(req(`Bearer ${TOKEN}-extra`), TOKEN)).toBe(false);
	});

	it('rechaza peticiones sin cabecera o con otro esquema (Basic)', async () => {
		expect(await isAdminAuthorized(req(), TOKEN)).toBe(false);
		expect(await isAdminAuthorized(req(`Basic ${TOKEN}`), TOKEN)).toBe(false);
		expect(await isAdminAuthorized(req(TOKEN), TOKEN)).toBe(false);
	});

	it('rechaza siempre cuando la llave configurada está ausente, vacía o solo espacios', async () => {
		expect(await isAdminAuthorized(req('Bearer '), '')).toBe(false);
		expect(await isAdminAuthorized(req('Bearer '), '   ')).toBe(false);
		expect(await isAdminAuthorized(req('Bearer algo'), undefined)).toBe(false);
		expect(await isAdminAuthorized(req('Bearer   '), '   ')).toBe(false);
	});
});
