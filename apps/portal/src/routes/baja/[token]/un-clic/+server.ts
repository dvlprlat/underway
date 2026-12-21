// Baja en un solo paso según RFC 8058: `POST /baja/[token]/un-clic` (spec 013, R8, contracts/rutas.md).
// Acepta `POST` de formulario (`multipart/form-data` o `application/x-www-form-urlencoded`) con el
// único campo `List-Unsubscribe=One-Click`. No usa sesión; la autorización es el token firmado.
// El envoltorio `wrapWorker` fija el `Origin` solo en esta ruta.
import { optOutProject, resolveUnsubscribeTarget } from '#lib/server/notifications/optout.js';
import { getPlatformDb, getUnsubscribeSecret } from '#lib/server/platform.js';
import type { RequestHandler } from './$types';

const NO_STORE = { 'Cache-Control': 'private, no-store' } as const;

export const POST: RequestHandler = async ({ params, request }) => {
	let form: FormData;
	try {
		form = await request.formData();
	} catch {
		return new Response(null, { status: 400, headers: NO_STORE });
	}

	const entries = [...form.entries()];
	if (
		entries.length !== 1 ||
		entries[0]?.[0] !== 'List-Unsubscribe' ||
		entries[0]?.[1] !== 'One-Click'
	) {
		return new Response(null, { status: 400, headers: NO_STORE });
	}

	const db = getPlatformDb();
	const target = await resolveUnsubscribeTarget(db, getUnsubscribeSecret(), params.token);
	if (!target) {
		return new Response(null, { status: 404, headers: NO_STORE });
	}

	await optOutProject(db, {
		userId: target.userId,
		projectId: target.projectId,
		source: 'one_click'
	});

	return new Response(null, { status: 200, headers: NO_STORE });
};

export const fallback: RequestHandler = () =>
	new Response(null, { status: 405, headers: { Allow: 'POST', ...NO_STORE } });
