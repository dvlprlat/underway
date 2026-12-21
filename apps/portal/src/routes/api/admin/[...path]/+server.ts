// `/api/admin/*` (§5.2, research R3, R8). Ruta delgada: los bindings salen de `cloudflare:workers`
// y toda la lógica vive en `#lib/server/admin/api.ts`. Se autentica solo con `ADMIN_TOKEN` (T60).
import { env } from 'cloudflare:workers';
import { handleAdminRequest } from '#lib/server/admin/api.js';
import { getDb } from '#lib/server/db/index.js';
import { createSendEmail } from '#lib/server/email/send.js';
import { emailLogoFor } from '#lib/server/brand.js';
import { getBrand } from '#lib/server/platform.js';
import type { RequestHandler } from './$types';

export const fallback: RequestHandler = ({ request }) => {
	const brand = getBrand();
	return handleAdminRequest(
		{
			db: getDb(env.DB),
			sendEmail: createSendEmail(env.EMAIL, env.MAIL_FROM, brand.name),
			origin: env.PUBLIC_ORIGIN,
			brandName: brand.name,
			logo: emailLogoFor(brand, env.PUBLIC_ORIGIN),
			adminToken: env.ADMIN_TOKEN,
			now: () => new Date()
		},
		request
	);
};
