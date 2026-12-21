// Ruta interna de la tarea diaria de correos de avance (spec 013, contracts/rutas.md, R1, P1-3).
// Alineada con las rutas de token (como `/api/github/webhook`): responde siempre en JSON con
// `Cache-Control: private, no-store` (nunca la página HTML de reserva de SvelteKit).
// Solo acepta `POST` con `Content-Type: application/json` y la cabecera `x-avances-tarea` válida.
import { json } from '@sveltejs/kit';
import { createProgressEmailRenderer, runProgressEmails } from '#lib/server/notifications/run.js';
import { verifyTaskKey } from '#lib/server/notifications/token.js';
import { getNotificationTaskDeps } from '#lib/server/platform.js';
import type { RequestHandler } from './$types';

const NO_STORE_HEADERS = {
	'Cache-Control': 'private, no-store'
} as const;

function notFoundJson(): Response {
	return json(
		{ error: 'not_found', message: 'No encontrado.' },
		{ status: 404, headers: NO_STORE_HEADERS }
	);
}

function isJsonContentType(request: Request): boolean {
	const raw = request.headers.get('content-type') ?? '';
	const mime = raw.split(';', 1)[0]?.trim().toLowerCase() ?? '';
	return mime === 'application/json';
}

export const POST: RequestHandler = async ({ request }) => {
	if (!isJsonContentType(request)) {
		return notFoundJson();
	}

	const { db, secret, origin, brand, send } = getNotificationTaskDeps();
	const providedKey = request.headers.get('x-avances-tarea');
	if (!(await verifyTaskKey(secret, providedKey))) {
		return notFoundJson();
	}

	const render = createProgressEmailRenderer({ origin, secret, brand });
	const result = await runProgressEmails({ db, render, send });
	return json(result, {
		status: 200,
		headers: NO_STORE_HEADERS
	});
};

// Cualquier otro método (GET, PUT, DELETE, etc.) responde el mismo 404 en JSON.
export const fallback: RequestHandler = () => notFoundJson();
