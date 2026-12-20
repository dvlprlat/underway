// POST /api/ingest (§5.1). Ruta delgada: los bindings salen de `cloudflare:workers` (handoff 001) y
// toda la lógica vive en #lib/server/ingest/. Se autentica por token, no por sesión (acuerdo A4).
import { env } from 'cloudflare:workers';
import { getDb } from '#lib/server/db/index.js';
import { methodNotAllowed } from '#lib/server/ingest/errors.js';
import { handleIngest } from '#lib/server/ingest/service.js';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = ({ request }) =>
	handleIngest({
		db: getDb(env.DB),
		rateLimiter: env.INGEST_RATE_LIMITER,
		request,
		now: Date.now()
	});

// Cualquier otro método: 405 en JSON con `Allow: POST` (FR-026). Sin esto SvelteKit respondería en
// texto plano.
export const fallback: RequestHandler = () => methodNotAllowed();
