// Enlaces firmados de baja sin sesión (research R7) y clave interna de la tarea diaria (R1).
// Solo Web Crypto y APIs web (sin `node:*`), con comparación en tiempo constante.

const encoder = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

const UNSUBSCRIBE_KEY_CONTEXT = 'avances:baja:v1';
export const TASK_KEY_CONTEXT = 'avances:tarea:correos:v1';
export const MAX_UNSUBSCRIBE_TOKEN_LENGTH = 300;

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const HEX_64_RE = /^[0-9a-f]{64}$/;

export interface UnsubscribePayload {
	userId: string;
	projectId: string;
}

function toBase64Url(bytes: Uint8Array): string {
	let binary = '';
	for (const byte of bytes) {
		binary += String.fromCharCode(byte);
	}
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value: string): Uint8Array | null {
	if (value.length === 0 || !BASE64URL_RE.test(value)) return null;
	// Base64 sin relleno nunca puede tener resto 1 al dividir entre 4.
	if (value.length % 4 === 1) return null;
	const padded =
		value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
	try {
		const binary = atob(padded);
		const bytes = new Uint8Array(binary.length);
		for (let i = 0; i < binary.length; i += 1) {
			bytes[i] = binary.charCodeAt(i);
		}
		// Rechaza representaciones no canónicas (bits de relleno distintos de cero).
		if (toBase64Url(bytes) !== value) return null;
		return bytes;
	} catch {
		return null;
	}
}

function bytesToHex(bytes: Uint8Array): string {
	let hex = '';
	for (const byte of bytes) {
		hex += byte.toString(16).padStart(2, '0');
	}
	return hex;
}

function hexToBytes(hex: string): Uint8Array | null {
	if (!HEX_64_RE.test(hex)) return null;
	const bytes = new Uint8Array(32);
	for (let i = 0; i < 32; i += 1) {
		bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
	}
	return bytes;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i += 1) {
		diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
	}
	return diff === 0;
}

async function hmacSha256(
	keyBytes: Uint8Array<ArrayBuffer>,
	message: string
): Promise<Uint8Array<ArrayBuffer>> {
	const key = await crypto.subtle.importKey(
		'raw',
		keyBytes,
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
	return new Uint8Array(signature);
}

async function deriveUnsubscribeKey(secret: string): Promise<Uint8Array<ArrayBuffer>> {
	return hmacSha256(encoder.encode(secret), UNSUBSCRIBE_KEY_CONTEXT);
}

/**
 * Firma el token del enlace `/baja/<token>` (R7, P1-7a):
 * `base64url(userId) "." base64url(projectId) "." base64url(HMAC-SHA256(k, base64url(userId) "." base64url(projectId)))`
 * donde `k = HMAC-SHA256(secret, "avances:baja:v1")`.
 */
export async function signUnsubscribeToken(
	secret: string,
	userId: string,
	projectId: string
): Promise<string> {
	if (!secret || secret.trim().length === 0) {
		throw new Error('signUnsubscribeToken: secreto vacío');
	}
	if (userId.length === 0 || projectId.length === 0) {
		throw new Error('signUnsubscribeToken: userId y projectId son obligatorios');
	}
	const rawUser = toBase64Url(encoder.encode(userId));
	const rawProject = toBase64Url(encoder.encode(projectId));
	const key = await deriveUnsubscribeKey(secret);
	const mac = await hmacSha256(key, `${rawUser}.${rawProject}`);
	const token = `${rawUser}.${rawProject}.${toBase64Url(mac)}`;
	if (token.length > MAX_UNSUBSCRIBE_TOKEN_LENGTH) {
		throw new Error('signUnsubscribeToken: el token supera el límite permitido');
	}
	return token;
}

/**
 * Verifica el token de `/baja/<token>` en tiempo constante. Devuelve `null` ante cualquier
 * token vacío, mal formado, mayor de 300 caracteres, con firma inválida o con otro secreto.
 */
export async function verifyUnsubscribeToken(
	secret: string | undefined,
	token: string | undefined
): Promise<UnsubscribePayload | null> {
	if (!secret || secret.trim().length === 0) return null;
	if (!token || token.length === 0 || token.length > MAX_UNSUBSCRIBE_TOKEN_LENGTH) return null;

	const parts = token.split('.');
	if (parts.length !== 3) return null;
	const [rawUser, rawProject, rawMac] = parts;
	if (!rawUser || !rawProject || !rawMac) return null;

	const userBytes = fromBase64Url(rawUser);
	const projectBytes = fromBase64Url(rawProject);
	const providedMac = fromBase64Url(rawMac);
	if (!userBytes || !projectBytes || !providedMac || providedMac.length !== 32) return null;

	let userId: string;
	let projectId: string;
	try {
		userId = utf8Decoder.decode(userBytes);
		projectId = utf8Decoder.decode(projectBytes);
	} catch {
		return null;
	}
	if (userId.length === 0 || projectId.length === 0) return null;

	const key = await deriveUnsubscribeKey(secret);
	const expectedMac = await hmacSha256(key, `${rawUser}.${rawProject}`);
	if (!timingSafeEqualBytes(providedMac, expectedMac)) return null;

	return { userId, projectId };
}

/** Clave en hex para la cabecera `x-avances-tarea` de `POST /_tareas/correos` (R1). */
export async function taskKey(secret: string): Promise<string> {
	if (!secret || secret.trim().length === 0) {
		throw new Error('taskKey: secreto vacío');
	}
	const bytes = await hmacSha256(encoder.encode(secret), TASK_KEY_CONTEXT);
	return bytesToHex(bytes);
}

/** Comprueba la cabecera `x-avances-tarea` en tiempo constante. */
export async function verifyTaskKey(
	secret: string | undefined,
	provided: string | null | undefined
): Promise<boolean> {
	if (!secret || secret.trim().length === 0 || !provided) return false;
	const providedBytes = hexToBytes(provided);
	if (!providedBytes) return false;
	const expectedBytes = await hmacSha256(encoder.encode(secret), TASK_KEY_CONTEXT);
	return timingSafeEqualBytes(providedBytes, expectedBytes);
}
