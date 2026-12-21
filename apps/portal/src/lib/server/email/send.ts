// Envío de correo con el binding `EMAIL` de Cloudflare Email Sending (§8, research R7), en la forma de
// objeto de `SendEmail.send()`. En local, el binding lo simula wrangler/miniflare (no sale nada).
import { DEFAULT_BRAND_NAME } from '../brand.js';

export interface OutgoingEmail {
	to: string;
	subject: string;
	text: string;
	html: string;
	/** Cabeceras opcionales permitidas por Cloudflare Email Sending (spec 013, R8). */
	headers?: Record<string, string>;
}

export type SendEmailFn = (message: OutgoingEmail) => Promise<void>;

/**
 * `from` es la dirección (`MAIL_FROM`); el nombre visible sale de `BRAND_NAME` (T153, por defecto
 * "Underway"). Los errores del servicio se propagan: cada llamador decide cómo registrarlos sin
 * imprimir el contenido del correo (FR-011).
 */
export function createSendEmail(
	binding: SendEmail,
	from: string,
	brandName = DEFAULT_BRAND_NAME
): SendEmailFn {
	return async ({ to, subject, text, html, headers }) => {
		const hasHeaders = headers !== undefined && Object.keys(headers).length > 0;
		await binding.send({
			from: { name: brandName, email: from },
			to,
			subject,
			text,
			html,
			...(hasHeaders ? { headers } : {})
		});
	};
}
