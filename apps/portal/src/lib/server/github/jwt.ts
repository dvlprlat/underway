// JWT de la App de GitHub (spec 009, R6, V1, V6). GitHub entrega la llave privada en PEM PKCS#1
// (`BEGIN RSA PRIVATE KEY`) y WebCrypto solo importa RSA en `pkcs8`, `spki` o `jwk`: el DER PKCS#1 se
// envuelve en la estructura PKCS#8 de RSA antes de `importKey`. También se acepta la llave ya en PKCS#8
// y escrita en una sola línea con `\n` literales (V18).
//
// Ni la llave ni el JWT se registran ni viajan en un error: `GithubKeyError` solo dice que la llave no
// sirve.
import { toBase64Url } from '@avances/core';

/** La llave de la App no se pudo leer o importar. El mensaje nunca incluye la llave. */
export class GithubKeyError extends Error {
	readonly kind = 'invalid_key';
	constructor() {
		super('La llave privada de la App de GitHub no es una llave RSA válida en PEM.');
		this.name = 'GithubKeyError';
	}
}

const ALGORITHM = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } as const;

/** `AlgorithmIdentifier` de rsaEncryption (1.2.840.113549.1.1.1) con parámetros NULL. */
const RSA_ALGORITHM_ID = [
	0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00
];
/** `INTEGER 0`: versión de `PrivateKeyInfo`. */
const VERSION_0 = [0x02, 0x01, 0x00];

function derLength(length: number): number[] {
	if (length < 0x80) return [length];
	const bytes: number[] = [];
	for (let n = length; n > 0; n = Math.floor(n / 256)) bytes.unshift(n % 256);
	return [0x80 | bytes.length, ...bytes];
}

function derTag(tag: number, content: Uint8Array): Uint8Array<ArrayBuffer> {
	const header = [tag, ...derLength(content.length)];
	const out = new Uint8Array(header.length + content.length);
	out.set(header);
	out.set(content, header.length);
	return out;
}

/** `PrivateKeyInfo` (PKCS#8) que envuelve un `RSAPrivateKey` (PKCS#1). */
export function pkcs1ToPkcs8(pkcs1: Uint8Array): Uint8Array<ArrayBuffer> {
	const octet = derTag(0x04, pkcs1);
	const body = new Uint8Array(VERSION_0.length + RSA_ALGORITHM_ID.length + octet.length);
	body.set(VERSION_0);
	body.set(RSA_ALGORITHM_ID, VERSION_0.length);
	body.set(octet, VERSION_0.length + RSA_ALGORITHM_ID.length);
	return derTag(0x30, body);
}

function decodeBase64(text: string): Uint8Array<ArrayBuffer> {
	const binary = atob(text);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes;
}

const PEM = /-----BEGIN (RSA PRIVATE KEY|PRIVATE KEY)-----([\s\S]*?)-----END \1-----/;

/** Importa la llave de la App para firmar (RS256). Lanza `GithubKeyError` si no sirve. */
export async function importAppKey(pem: string): Promise<CryptoKey> {
	try {
		const normalized = pem.replaceAll('\\r', '').replaceAll('\\n', '\n');
		const match = PEM.exec(normalized);
		if (!match) throw new GithubKeyError();
		const der = decodeBase64(match[2].replace(/\s+/g, ''));
		const pkcs8 = match[1] === 'RSA PRIVATE KEY' ? pkcs1ToPkcs8(der) : der;
		return await crypto.subtle.importKey('pkcs8', pkcs8, ALGORITHM, false, ['sign']);
	} catch {
		// Sin `cause`: el error original podría describir el contenido de la llave.
		throw new GithubKeyError();
	}
}

const encodeJson = (value: unknown) => toBase64Url(new TextEncoder().encode(JSON.stringify(value)));

/**
 * JWT de la App (V6): RS256, `iat` 60 s en el pasado (tolerancia de reloj), `exp` 9 minutos después
 * (GitHub admite hasta 10) e `iss` = client ID. `now` en epoch ms.
 */
export async function createAppJwt(key: CryptoKey, clientId: string, now: number): Promise<string> {
	const seconds = Math.floor(now / 1000);
	const unsigned = `${encodeJson({ alg: 'RS256', typ: 'JWT' })}.${encodeJson({
		iat: seconds - 60,
		exp: seconds + 9 * 60,
		iss: clientId
	})}`;
	const signature = await crypto.subtle.sign(ALGORITHM, key, new TextEncoder().encode(unsigned));
	return `${unsigned}.${toBase64Url(new Uint8Array(signature))}`;
}
