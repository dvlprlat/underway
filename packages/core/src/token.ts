// Tokens de ingesta (§11, research R6). Solo APIs web: este módulo corre también dentro del Worker
// del portal, que no tiene `nodejs_compat`. Formato: `avn_` + 32 bytes aleatorios en base64url.

export const INGEST_TOKEN_PATTERN = /^avn_[A-Za-z0-9_-]{43}$/;
/** Cuántos caracteres del token se guardan en `ingest_tokens.prefix` para identificarlo. */
export const INGEST_TOKEN_PREFIX_LENGTH = 6;

export interface IngestToken {
	/** Token en claro. Solo se muestra una vez; en la base queda su hash. */
	token: string;
	/** SHA-256 del token en hex. */
	hash: string;
	/** Primeros 6 caracteres del token. */
	prefix: string;
}

export function toBase64Url(bytes: Uint8Array): string {
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function toHex(bytes: Uint8Array): string {
	let hex = '';
	for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
	return hex;
}

/** SHA-256 en hex del token tal cual (con `avn_`). */
export async function hashIngestToken(token: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
	return toHex(new Uint8Array(digest));
}

export async function createIngestToken(): Promise<IngestToken> {
	const bytes = new Uint8Array(32);
	crypto.getRandomValues(bytes);
	const token = `avn_${toBase64Url(bytes)}`;
	return {
		token,
		hash: await hashIngestToken(token),
		prefix: token.slice(0, INGEST_TOKEN_PREFIX_LENGTH)
	};
}
