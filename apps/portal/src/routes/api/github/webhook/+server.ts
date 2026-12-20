// POST /api/github/webhook (spec 009, contracts/webhook.md). Ruta delgada: las dependencias salen de
// `getGithubDeps()` y la lógica vive en #lib/server/github/webhook.ts. Se autentica por la firma del
// aviso, no por sesión (`isTokenRoute`).
import { getGithubDeps } from '#lib/server/platform.js';
import {
	handleGithubWebhook,
	webhookError,
	webhookMethodNotAllowed
} from '#lib/server/github/webhook.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	try {
		return await handleGithubWebhook({ ...getGithubDeps(), request });
	} catch (error) {
		console.error(
			'github: aviso con error inesperado',
			error instanceof Error ? error.name : typeof error
		);
		return webhookError('internal_error');
	}
};

// Cualquier otro método: 405 en JSON con `Allow: POST`.
export const fallback: RequestHandler = () => webhookMethodNotAllowed();
