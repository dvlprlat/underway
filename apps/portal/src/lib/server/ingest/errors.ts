// Códigos y mensajes de error de `/api/ingest` (§5, contracts/ingest-api.md). No pasan por
// Paraglide: los lee el CLI en un log de GitHub Actions, no una persona en el portal.

export const INGEST_ERRORS = {
	payload_too_large: { status: 413, message: 'El envío pesa más de 1 MB.' },
	unauthorized: { status: 401, message: 'Token de ingesta ausente, inválido o revocado.' },
	rate_limited: {
		status: 429,
		message: 'Demasiados envíos en el último minuto. Intenta de nuevo en un momento.'
	},
	invalid_payload: { status: 400, message: 'El envío no tiene el formato esperado.' },
	project_mismatch: { status: 403, message: 'El token pertenece a otro proyecto.' },
	missing_config: {
		status: 400,
		message:
			'El portal todavía no tiene la configuración de este proyecto. Haz un envío completo con push --all.'
	},
	unknown_spec: { status: 400, message: 'Hay specs que no están en .avances.yml.' },
	method_not_allowed: { status: 405, message: 'Solo se acepta POST en /api/ingest.' },
	internal_error: { status: 500, message: 'Error interno del portal. Vuelve a intentar el envío.' }
} as const satisfies Record<string, { status: number; message: string }>;

export type IngestErrorCode = keyof typeof INGEST_ERRORS;

export interface IngestErrorBody {
	error: IngestErrorCode;
	message: string;
	detail?: unknown;
}

export function jsonResponse(body: unknown, status: number, headers: HeadersInit = {}): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json; charset=utf-8', ...headers }
	});
}

/** Respuesta de error con la forma de §5: `{ error, message, detail? }`. */
export function errorResponse(
	code: IngestErrorCode,
	options: { detail?: unknown; message?: string; headers?: HeadersInit } = {}
): Response {
	const { status, message } = INGEST_ERRORS[code];
	const body: IngestErrorBody = { error: code, message: options.message ?? message };
	if (options.detail !== undefined) body.detail = options.detail;
	return jsonResponse(body, status, options.headers);
}

export const methodNotAllowed = (): Response =>
	errorResponse('method_not_allowed', { headers: { Allow: 'POST' } });
