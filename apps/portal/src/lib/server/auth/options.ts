// Opciones base de Better Auth (research R4 de 001; R1, R3 y R5 de 002). No dependen de la petición:
// `createAuth()` (index.ts) crea la instancia por petición con `betterAuth({ ...authOptions(...) })`,
// donde `db = getDb(env.DB)` y `env` viene de `cloudflare:workers` (adapter-cloudflare 9 no llena
// event.platform). Este archivo no importa nada de `$app` ni `$env`: lo carga también el CLI de
// Better Auth (`pnpm --filter @avances/portal auth:schema`) a través de `cli-config.ts`.
import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import type { BetterAuthOptions } from 'better-auth';
import { emailOTP } from 'better-auth/plugins/email-otp';

type SendVerificationOTP = Parameters<typeof emailOTP>[0]['sendVerificationOTP'];

export interface AuthOptionsInput {
	/** Instancia de Drizzle con el esquema completo: `getDb(env.DB)`, con `env` de `cloudflare:workers`. */
	db: Parameters<typeof drizzleAdapter>[0];
	/** Envío del código con el binding EMAIL (`createAuth`, index.ts). */
	sendVerificationOTP?: SendVerificationOTP;
}

/** Vigencia del código de un solo uso: 10 minutos (§7). */
export const OTP_EXPIRES_IN_SECONDS = 600;
/** Sesión de 30 días (§7, FR-012). */
export const SESSION_EXPIRES_IN_SECONDS = 60 * 60 * 24 * 30;
/** La sesión se renueva como máximo una vez al día mientras se use (FR-012). */
export const SESSION_UPDATE_AGE_SECONDS = 60 * 60 * 24;

const sendNotConfigured: SendVerificationOTP = () => {
	throw new Error('Falta sendVerificationOTP: la instancia se crea con createAuth().');
};

export function authOptions({ db, sendVerificationOTP }: AuthOptionsInput) {
	return {
		database: drizzleAdapter(db, { provider: 'sqlite' }),
		user: {
			additionalFields: {
				// columna `is_admin` (data-model.md); no la puede fijar quien se registra
				isAdmin: {
					type: 'boolean',
					required: true,
					defaultValue: false,
					input: false
				}
			}
		},
		session: {
			expiresIn: SESSION_EXPIRES_IN_SECONDS,
			updateAge: SESSION_UPDATE_AGE_SECONDS
		},
		// En Workers la memoria no se comparte entre isolates: el límite se guarda en D1 (§7).
		// Inerte en la v1: el limitador de Better Auth solo corre en su handler HTTP, que el portal no
		// monta (decisión T34). Los límites del login los aplica el portal (rate-limit.ts) con claves
		// `avances:*` en la misma tabla. Si algún día se monta una ruta HTTP de la librería, su poda
		// borraría filas `avances:email:*` antes de una hora (usa la ventana más larga que conoce):
		// entonces agregar a `customRules` una regla de 3600 s.
		rateLimit: { enabled: true, storage: 'database' },
		plugins: [
			emailOTP({
				otpLength: 6,
				expiresIn: OTP_EXPIRES_IN_SECONDS,
				disableSignUp: true,
				// 3 intentos por código (`allowedAttempts`, valor por defecto). El código se guarda como
				// hash en `verification` (research R3).
				storeOTP: 'hashed',
				sendVerificationOTP: sendVerificationOTP ?? sendNotConfigured
			})
		]
	} satisfies BetterAuthOptions;
}
