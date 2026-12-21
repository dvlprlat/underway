// Instancia de Better Auth por petición (§7, plan · decisión 1). En Workers los bindings solo existen
// dentro del handler, así que la instancia no puede ser global. Las dependencias llegan como
// parámetro: en producción las arma `getAuthDeps()` (platform.ts); en las pruebas, cada prueba.
import { betterAuth } from 'better-auth';
import { localeForRecipient, withLocale } from '#lib/i18n/locale.js';
import { otpEmail } from '../email/templates.js';
import type { AuthDeps } from '../platform.js';
import { authOptions } from './options.js';

export function createAuth({
	db,
	sendEmail,
	waitUntil,
	secret,
	baseURL,
	brandName,
	logo
}: AuthDeps) {
	return betterAuth({
		...authOptions({
			db,
			// La librería lo llama solo para correos que existen (registro cerrado, research R2) y lo
			// pasa a `backgroundTasks`: la respuesta no espera al envío.
			sendVerificationOTP: async ({ email, otp }) => {
				try {
					// El correo se arma en el idioma de su destinatario (spec 014, research R4): este envío corre en
					// segundo plano, fuera del idioma de la petición.
					const content = withLocale(localeForRecipient({ email }), () =>
						otpEmail({ code: otp, brandName, logo })
					);
					await sendEmail({ to: email, ...content });
				} catch (error) {
					// Nunca se registra el código, el correo ni el cuerpo del mensaje (FR-011).
					console.error('auth: falló el envío del correo de código', describeError(error));
				}
			}
		}),
		secret,
		baseURL,
		telemetry: { enabled: false },
		advanced: {
			backgroundTasks: { handler: waitUntil },
			// IP confiable en Cloudflare; la usa la columna session.ip_address (research R5).
			ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] }
		}
	});
}

export type Auth = ReturnType<typeof createAuth>;

/**
 * Nombre y mensaje del error para los registros, sin datos de la persona (FR-011): cualquier
 * dirección de correo o número de 6 dígitos que traiga el mensaje (por ejemplo, de un servicio
 * externo) se reemplaza. De una consulta que falló se corta desde `params:`, que repite los valores:
 * lo que la persona escribió, correos o el token de su sesión.
 */
export function describeError(error: unknown): string {
	if (!(error instanceof Error)) return 'error desconocido';
	const message = error.message
		.replace(/\s*\bparams:[\s\S]*$/, '')
		.replace(/[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+/g, '<correo>')
		.replace(/\b\d{6}\b/g, '<código>');
	return `${error.name}: ${message}`;
}
