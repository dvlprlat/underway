// Cliente HTTP de `underway admin` (research R2, R9; contracts/cli-admin.md).
// Un solo intento, timeout de 30 s, sin reintentos. Todo método distinto de GET manda
// `content-type: application/json` y cuerpo JSON (`{}` si no hay datos) para pasar el CSRF de SvelteKit.
import { TIMEOUT_MS } from '../http.ts';

export type AdminMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export interface AdminHttpDeps {
	fetch: typeof globalThis.fetch;
	baseUrl: string;
	token: string;
	timeoutMs?: number;
}

export type AdminHttpResult =
	| { kind: 'ok'; ok: true; status: number; body: unknown }
	| { kind: 'http-error'; ok: false; status: number; body: unknown }
	| { kind: 'network'; cause: string }
	| { kind: 'unexpected'; status: number };

/** Únicos hosts que admiten `http`: ahí la llave no sale de la máquina. */
const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]']);

const HTTPS_RULE = 'https:// (http:// solo en localhost, 127.0.0.1 o [::1])';

export type PortalUrlResult = { ok: true; url: string } | { ok: false; message: string };

/**
 * URL base del portal sin barra final, tomada de `AVANCES_URL`. No tiene valor por defecto: la llave
 * de administración solo viaja a la dirección que la persona escribió, cifrada o dentro de su máquina
 * (decisión T182). Los mensajes no repiten el valor, que puede traer credenciales o la propia llave.
 */
export function resolvePortalUrl(avancesUrl: string | undefined): PortalUrlResult {
	const fail = (message: string): PortalUrlResult => ({ ok: false, message });
	const raw = avancesUrl?.trim();
	if (!raw) {
		return fail(
			'Falta AVANCES_URL en el entorno. Exporta la dirección de tu portal (por ejemplo, https://tu-portal.example.com) antes de correr este comando.'
		);
	}
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		return fail(`AVANCES_URL no es una dirección válida. Debe empezar con ${HTTPS_RULE}.`);
	}
	if (url.username || url.password) {
		return fail('AVANCES_URL no debe llevar usuario ni contraseña.');
	}
	const local = url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname);
	if (url.protocol !== 'https:' && !local) {
		return fail(`AVANCES_URL debe empezar con ${HTTPS_RULE}.`);
	}
	// `search` y `hash` quedan vacíos con un «?» o «#» solos; `href` los conserva.
	if (url.href.includes('?') || url.href.includes('#')) {
		return fail('AVANCES_URL no debe llevar «?» ni «#»: solo la dirección del portal.');
	}
	return { ok: true, url: url.href.replace(/\/+$/, '') };
}

function sanitizeCause(text: string, token: string): string {
	return token ? text.split(token).join('<oculto>') : text;
}

export async function adminRequest(
	deps: AdminHttpDeps,
	method: AdminMethod,
	path: string,
	body?: unknown
): Promise<AdminHttpResult> {
	const cleanPath = path.startsWith('/') ? path : `/${path}`;
	const url = `${deps.baseUrl}/api/admin${cleanPath}`;
	const timeoutMs = deps.timeoutMs ?? TIMEOUT_MS;

	const headers: Record<string, string> = {
		authorization: `Bearer ${deps.token}`,
		accept: 'application/json'
	};
	let serializedBody: string | undefined;
	if (method !== 'GET') {
		headers['content-type'] = 'application/json';
		serializedBody = JSON.stringify(body === undefined ? {} : body);
	}

	let response: Response;
	try {
		response = await deps.fetch(url, {
			method,
			headers,
			...(serializedBody !== undefined ? { body: serializedBody } : {}),
			signal: AbortSignal.timeout(timeoutMs)
		});
	} catch (error) {
		const name = (error as { name?: string }).name;
		if (name === 'TimeoutError' || name === 'AbortError') {
			return { kind: 'network', cause: `sin respuesta en ${timeoutMs / 1000} s` };
		}
		const code = (error as { cause?: { code?: string } }).cause?.code;
		const message = error instanceof Error ? error.message : String(error);
		const raw = `error de red${code ? ` (${code})` : ''}: ${message}`;
		return { kind: 'network', cause: sanitizeCause(raw, deps.token) };
	}

	if (response.status === 204) {
		return { kind: 'ok', ok: true, status: 204, body: null };
	}

	const text = await response.text().catch(() => '');
	let json: unknown;
	try {
		json = text ? JSON.parse(text) : null;
	} catch {
		return { kind: 'unexpected', status: response.status };
	}

	if (json === null || typeof json !== 'object') {
		return { kind: 'unexpected', status: response.status };
	}

	if (response.ok) {
		return { kind: 'ok', ok: true, status: response.status, body: json };
	}
	return { kind: 'http-error', ok: false, status: response.status, body: json };
}
