// Llaves generadas en la prueba (nunca una real), en PKCS#1 como las da GitHub y en PKCS#8.
import { createPublicKey, generateKeyPairSync, verify, type KeyObject } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createAppJwt, GithubKeyError, importAppKey } from './jwt.js';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const PKCS1 = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
const PKCS8 = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const NOW = Date.parse('2026-12-14T12:00:00Z');

function decode(jwt: string) {
	const [header, payload, signature] = jwt.split('.');
	const json = (part: string) =>
		JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
	return {
		header: json(header),
		payload: json(payload),
		signature,
		signed: `${header}.${payload}`
	};
}

function verifies(jwt: string, key: KeyObject = publicKey) {
	const { signed, signature } = decode(jwt);
	return verify('sha256', Buffer.from(signed), key, Buffer.from(signature, 'base64url'));
}

describe('importAppKey y createAppJwt', () => {
	it.each([
		['PKCS#1 (como la descarga GitHub)', PKCS1],
		['PKCS#8', PKCS8],
		['PKCS#1 en una línea con \\n escritos', PKCS1.trim().replaceAll('\n', '\\n')],
		['PKCS#1 con fines de línea CRLF', PKCS1.replaceAll('\n', '\r\n')]
	])('%s: la firma se verifica con la llave pública', async (_name, pem) => {
		const jwt = await createAppJwt(await importAppKey(pem), 'Iv23prueba', NOW);
		expect(verifies(jwt)).toBe(true);
	});

	it('claims: RS256, iat 60 s antes, exp 9 min después, iss = client ID', async () => {
		const jwt = await createAppJwt(await importAppKey(PKCS1), 'Iv23prueba', NOW + 999);
		const { header, payload } = decode(jwt);
		const seconds = NOW / 1000;
		expect(header).toEqual({ alg: 'RS256', typ: 'JWT' });
		expect(payload).toEqual({ iat: seconds - 60, exp: seconds + 540, iss: 'Iv23prueba' });
	});

	it('otra llave pública no verifica la firma', async () => {
		const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey;
		const jwt = await createAppJwt(await importAppKey(PKCS1), 'Iv23prueba', NOW);
		expect(verifies(jwt, createPublicKey(other.export({ type: 'spki', format: 'pem' })))).toBe(
			false
		);
	});

	it.each([
		['texto cualquiera', 'no es una llave'],
		['PEM con base64 roto', '-----BEGIN RSA PRIVATE KEY-----\n@@@\n-----END RSA PRIVATE KEY-----'],
		[
			'PEM con DER que no es una llave',
			`-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----`
		],
		['llave pública', publicKey.export({ type: 'spki', format: 'pem' }).toString()],
		['cabeceras que no coinciden', PKCS1.replace('END RSA PRIVATE KEY', 'END PRIVATE KEY')]
	])('%s → GithubKeyError sin el contenido de la llave', async (_name, pem) => {
		const error: unknown = await importAppKey(pem).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(GithubKeyError);
		expect((error as GithubKeyError).kind).toBe('invalid_key');
		expect((error as GithubKeyError).message).toBe(
			'La llave privada de la App de GitHub no es una llave RSA válida en PEM.'
		);
		expect((error as GithubKeyError).cause).toBeUndefined();
	});
});
