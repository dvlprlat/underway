// Lógica de /login y /logout sin SvelteKit (plan · decisión 5): las actions solo traducen estos
// resultados a `fail` o `redirect`. Llama a la API de Better Auth en el servidor; su handler HTTP no
// se monta (T34).
//
// Regla de oro (FR-003, FR-008, research R2 y R3): ningún resultado ni registro distingue si el correo
// está invitado. Pedir código responde `ok` para cualquier correo con formato válido; verificar
// responde `invalid_code` para todo error (incorrecto, vencido, usado, agotado o correo no invitado).
import { emailSchema, normalizeEmail } from '@avances/core';
import { isAPIError } from 'better-auth/api';
import type { Db } from '../db/index.js';
import { describeError, type Auth } from './index.js';
import { normalizeCode } from './normalize.js';
import {
	SEND_OTP_EMAIL,
	SEND_OTP_IP,
	VERIFY_OTP_IP,
	consumeRateLimit,
	emailRateKey,
	ipRateKey
} from './rate-limit.js';

interface LoginDeps {
	auth: Auth;
	db: Db;
	/** `BETTER_AUTH_SECRET`: llave del HMAC del límite por correo (T37). */
	secret: string;
	/** Trabajo en segundo plano: la solicitud del código a la librería y la poda de contadores. */
	waitUntil: (promise: Promise<unknown>) => void;
	/** Tiempo mínimo de una verificación fallida, en ms (por defecto `VERIFY_FAILURE_MIN_MS`). */
	minFailureMs?: number;
	/** IP del cliente (`event.getClientAddress()`, `cf-connecting-ip` en Cloudflare). */
	ip: string;
	/** Cabeceras de la petición original (cookies, user-agent, IP). */
	headers: Headers;
}

/**
 * Una verificación fallida tarda al menos esto desde que empieza (research R3): así no se distingue
 * por tiempo un invitado con código erróneo (la librería suma el intento) de un correo no invitado.
 */
export const VERIFY_FAILURE_MIN_MS = 300;

export type RequestCodeResult =
	| { status: 'ok'; email: string }
	| { status: 'invalid_email' }
	| { status: 'rate_limited'; email: string };

export type VerifyCodeResult =
	{ status: 'ok'; headers: Headers } | { status: 'invalid_code' } | { status: 'rate_limited' };

/** Correo normalizado y válido, o `null`. */
export function parseEmail(raw: string): string | null {
	const email = normalizeEmail(raw);
	return emailSchema.safeParse(email).success ? email : null;
}

/**
 * Pide un código para `email`. La librería lo genera y lo envía en segundo plano solo si el correo
 * existe (registro cerrado); la respuesta es la misma en los dos casos.
 *
 * Límites (data-model.md): primero por IP (3 por minuto), luego por correo (3 por hora, invitado o
 * no, T30). Si la IP ya está rechazada no se consume el contador del correo.
 */
export async function requestCode(deps: LoginDeps & { email: string }): Promise<RequestCodeResult> {
	const email = parseEmail(deps.email);
	if (!email) return { status: 'invalid_email' };

	const options = { waitUntil: deps.waitUntil };
	const byIp = await consumeRateLimit(
		deps.db,
		ipRateKey(deps.ip, 'send-otp'),
		SEND_OTP_IP,
		options
	);
	if (!byIp.allowed) return { status: 'rate_limited', email };
	const emailKey = await emailRateKey(deps.secret, email);
	const byEmail = await consumeRateLimit(deps.db, emailKey, SEND_OTP_EMAIL, options);
	if (!byEmail.allowed) return { status: 'rate_limited', email };

	// En segundo plano (research R2): la respuesta no espera a la librería, que para un correo
	// invitado guarda el código y prepara el envío, y para uno no invitado lo borra. Así el tiempo de
	// respuesta no delata si el correo está invitado.
	deps.waitUntil(
		deps.auth.api
			.sendVerificationOTP({ body: { email, type: 'sign-in' }, headers: deps.headers })
			.catch((error: unknown) => {
				console.error('auth: falló la solicitud del código', describeError(error));
			})
	);
	return { status: 'ok', email };
}

/**
 * Verifica el código y, si es correcto, devuelve las cabeceras con la cookie de sesión. Límite por
 * IP: 5 verificaciones por minuto; una verificación rechazada por límite no consume intentos.
 */
export async function verifyCode(
	deps: LoginDeps & { email: string; code: string }
): Promise<VerifyCodeResult> {
	const started = performance.now();
	const result = await attemptVerify(deps);
	if (result.status !== 'ok') {
		const wait = (deps.minFailureMs ?? VERIFY_FAILURE_MIN_MS) - (performance.now() - started);
		if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
	}
	return result;
}

async function attemptVerify(
	deps: LoginDeps & { email: string; code: string }
): Promise<VerifyCodeResult> {
	const byIp = await consumeRateLimit(deps.db, ipRateKey(deps.ip, 'verify-otp'), VERIFY_OTP_IP, {
		waitUntil: deps.waitUntil
	});
	if (!byIp.allowed) return { status: 'rate_limited' };

	const email = parseEmail(deps.email);
	const otp = normalizeCode(deps.code);
	// Sin correo o código bien formados no se llama a la librería ni se consume un intento.
	if (!email || !otp) return { status: 'invalid_code' };

	try {
		const { headers } = await deps.auth.api.signInEmailOTP({
			body: { email, otp },
			headers: deps.headers,
			returnHeaders: true
		});
		return { status: 'ok', headers };
	} catch (error) {
		// INVALID_OTP, OTP_EXPIRED, TOO_MANY_ATTEMPTS o correo no invitado: el mismo resultado (T35).
		if (isAPIError(error)) return { status: 'invalid_code' };
		throw error;
	}
}

/** Cierra la sesión en el servidor; devuelve las cabeceras que borran las cookies. */
export async function signOut({
	auth,
	headers
}: {
	auth: Auth;
	headers: Headers;
}): Promise<Headers> {
	const result = await auth.api.signOut({ headers, returnHeaders: true });
	return result.headers;
}
