// `/api/admin/*` (§5.2, research R3, R8). Ruta delgada: los bindings salen de `cloudflare:workers`
// y toda la lógica vive en `#lib/server/admin/api.ts`. Se autentica solo con `ADMIN_TOKEN` (T60).
import { env } from 'cloudflare:workers';
import { withLocale } from '#lib/i18n/locale.js';
import { handleAdminRequest } from '#lib/server/admin/api.js';
import { getDb } from '#lib/server/db/index.js';
import { createSendEmail } from '#lib/server/email/send.js';
import { emailLogoFor } from '#lib/server/brand.js';
import { getBrand } from '#lib/server/platform.js';
import type { RequestHandler } from './$types';

// La API es para máquinas y para el CLI: su `message` va siempre en español, sea cual sea el idioma de la
// instancia (spec 014, research R5). Los correos que mande (una invitación) se arman con el idioma de su
// destinatario, no con este.
export const fallback: RequestHandler = ({ request }) => {
	const brand = getBrand();
	return withLocale('es', () =>
		handleAdminRequest(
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
		)
	);
};
