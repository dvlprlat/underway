// Límites de frecuencia del login (research R1, decisiones T23, T30, T34 y T37; data-model.md ·
// Claves de `rate_limit` del portal).
//
// Better Auth solo aplica su limitador en el handler HTTP, que el portal no monta (T34), y su clave es
// siempre IP + ruta. Por eso el portal aplica sus propios límites desde las form actions, sobre la
// misma tabla `rate_limit` y con el mismo algoritmo atómico de la librería
// (`better-auth/dist/api/rate-limiter`): `UPDATE ... WHERE count < max AND last_request > inicio`.
// Las claves llevan el prefijo `avances:` para no chocar con las de la librería.
import { newId } from '@avances/core';
import { and, eq, gt, like, lt, lte, sql } from 'drizzle-orm';
import type { Db } from '../db/index.js';
import { rateLimit } from '../db/schema.js';
import { describeError } from './index.js';

export interface RateRule {
	/** Ventana en segundos. */
	window: number;
	max: number;
	/**
	 * La ventana empieza en la primera solicitud y no se mueve al sumar: como máximo `max` por ventana.
	 * Sin esto, cuenta desde la última permitida (el algoritmo de Better Auth, para el acceso).
	 */
	fixed?: boolean;
}

/** Solicitudes de código por IP: igual que la regla por defecto del plugin `emailOTP`. */
export const SEND_OTP_IP: RateRule = { window: 60, max: 3 };
/** Códigos por correo, invitado o no (T30). */
export const SEND_OTP_EMAIL: RateRule = { window: 3600, max: 3 };
/** Verificaciones por IP: los 3 intentos por código ya los cuenta la librería (R3). */
export const VERIFY_OTP_IP: RateRule = { window: 60, max: 5 };
/** Volver a invitar: un reenvío por persona y proyecto cada hora (spec 012, T175). */
export const INVITE_PERSON: RateRule = { window: 3600, max: 1 };
/** Correos de invitación por administrador, entre altas y reenvíos (spec 012, T175). */
export const INVITE_ADMIN: RateRule = { window: 3600, max: 30, fixed: true };

const PREFIX = 'avances:';
/**
 * Las filas del portal se podan pasada la ventana más larga (una hora, contada desde `last_request`,
 * que en una ventana fija es su comienzo: nunca se borra una abierta).
 */
const PRUNE_AFTER_MS = SEND_OTP_EMAIL.window * 1000;
const MAX_ATTEMPTS = 5;

export type RateAction = 'send-otp' | 'verify-otp';

/** Clave usada cuando no se conoce la IP del cliente (todas esas peticiones comparten contador). */
export const UNKNOWN_ADDRESS = 'unknown';

/**
 * Dirección con la que se cuenta el límite por IP. IPv4 tal cual; IPv6 por su prefijo /64, porque una
 * sola conexión suele tener un /64 entero y podría rotar direcciones dentro de él para saltarse el
 * límite. Sin IP, `unknown`.
 */
export function rateLimitAddress(ip: string | null | undefined): string {
	const address = (ip ?? '').trim().toLowerCase();
	if (!address) return UNKNOWN_ADDRESS;
	if (!address.includes(':')) return address;
	const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(address);
	if (mapped?.[1]) return mapped[1];
	const hextets = expandIpv6(address.replace(/%.*$/, ''));
	if (!hextets) return address;
	return `${hextets.slice(0, 4).join(':')}::/64`;
}

/** Las 8 partes de una IPv6 sin ceros a la izquierda, o `null` si no es válida. */
function expandIpv6(address: string): string[] | null {
	const halves = address.split('::');
	if (halves.length > 2) return null;
	const [head = '', tail] = halves;
	const left = head ? head.split(':') : [];
	const right = tail ? tail.split(':') : [];
	const missing = 8 - left.length - right.length;
	if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
	const parts = [...left, ...Array<string>(halves.length === 2 ? missing : 0).fill('0'), ...right];
	if (!parts.every((part) => /^[0-9a-f]{1,4}$/.test(part))) return null;
	return parts.map((part) => parseInt(part, 16).toString(16));
}

export function ipRateKey(ip: string | null | undefined, action: RateAction): string {
	return `${PREFIX}ip:${rateLimitAddress(ip)}|${action}`;
}

/**
 * Clave por correo: HMAC-SHA256 del correo normalizado con `BETTER_AUTH_SECRET` (T37). No guarda el
 * correo en claro y, a diferencia de un SHA-256 simple, no se revierte con una lista de correos.
 */
export async function emailRateKey(secret: string, email: string): Promise<string> {
	const encoder = new TextEncoder();
	const key = await crypto.subtle.importKey(
		'raw',
		encoder.encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(email)));
	const hex = Array.from(signature, (byte) => byte.toString(16).padStart(2, '0')).join('');
	return `${PREFIX}email:${hex}|send-otp`;
}

/** Las claves de invitación solo llevan identificadores internos, nunca el correo. */
export function invitePersonRateKey(projectId: string, userId: string): string {
	return `${PREFIX}invite:${projectId}:${userId}`;
}

export function inviteAdminRateKey(adminId: string): string {
	return `${PREFIX}invite-admin:${adminId}`;
}

export interface RateDecision {
	allowed: boolean;
	/** Segundos hasta que se vuelva a permitir, si se rechazó. */
	retryAfter: number | null;
	/** Ese mismo momento en milisegundos, sin redondear. Solo si se rechazó. */
	until?: number;
}

export interface ConsumeOptions {
	/** Para la poda en segundo plano (`waitUntil` de `cloudflare:workers`); sin él se espera. */
	waitUntil?: (promise: Promise<unknown>) => void;
}

/**
 * Cuenta una solicitud para `key` y dice si se permite. La ventana cuenta desde la última solicitud
 * permitida (o desde la primera, con `rule.fixed`): un rechazo no cambia `last_request`.
 */
export async function consumeRateLimit(
	db: Db,
	key: string,
	rule: RateRule,
	options: ConsumeOptions = {}
): Promise<RateDecision> {
	const windowMs = rule.window * 1000;

	for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
		const data = await readRow(db, key);
		const now = Date.now();

		if (!data) {
			try {
				await db.insert(rateLimit).values({ id: newId(), key, count: 1, lastRequest: now });
				return { allowed: true, retryAfter: null };
			} catch (error) {
				// Otra petición creó la fila al mismo tiempo (clave única): se relee y se sigue por UPDATE.
				if (!(await readRow(db, key))) throw error;
				continue;
			}
		}

		if (now - data.lastRequest >= windowMs) {
			// Ventana vencida: se reinicia, solo si nadie la reinició antes (concurrencia optimista).
			const reset = await db
				.update(rateLimit)
				.set({ count: 1, lastRequest: now })
				.where(and(eq(rateLimit.key, key), lte(rateLimit.lastRequest, data.lastRequest)))
				.returning({ id: rateLimit.id });
			if (reset.length > 0) {
				await prune(db, now, options);
				return { allowed: true, retryAfter: null };
			}
			continue;
		}

		const counted = await db
			.update(rateLimit)
			.set({
				count: sql`${rateLimit.count} + 1`,
				...(rule.fixed ? {} : { lastRequest: now })
			})
			.where(
				and(
					eq(rateLimit.key, key),
					gt(rateLimit.lastRequest, now - windowMs),
					lt(rateLimit.count, rule.max)
				)
			)
			.returning({ id: rateLimit.id });
		if (counted.length > 0) return { allowed: true, retryAfter: null };

		const fresh = await readRow(db, key);
		if (!fresh || now - fresh.lastRequest >= windowMs) continue;
		const until = fresh.lastRequest + windowMs;
		return { allowed: false, retryAfter: Math.ceil((until - now) / 1000), until };
	}
	throw new Error('rate-limit: no se pudo actualizar el contador tras varios intentos');
}

/** Olvida lo contado para `key`: lo contado no llegó a pasar (un correo que falló). */
export async function releaseRateLimit(db: Db, key: string): Promise<void> {
	await db.delete(rateLimit).where(eq(rateLimit.key, key));
}

/**
 * Devuelve una solicitud ya contada en una ventana fija (un correo que falló), sin mover la ventana.
 * Sin ninguna contada, el contador se borra: la siguiente abre ventana.
 */
export async function refundRateLimit(db: Db, key: string): Promise<void> {
	// En un solo `batch` y en este orden: borra si era la única; si no, resta una.
	await db.batch([
		db.delete(rateLimit).where(and(eq(rateLimit.key, key), lte(rateLimit.count, 1))),
		db
			.update(rateLimit)
			.set({ count: sql`${rateLimit.count} - 1` })
			.where(eq(rateLimit.key, key))
	]);
}

async function readRow(db: Db, key: string) {
	const [row] = await db
		.select({ count: rateLimit.count, lastRequest: rateLimit.lastRequest })
		.from(rateLimit)
		.where(eq(rateLimit.key, key))
		.limit(1);
	return row;
}

/** Borra las filas `avances:*` de más de una hora; nunca toca las de Better Auth. */
function prune(db: Db, now: number, { waitUntil }: ConsumeOptions): Promise<void> {
	const task = db
		.delete(rateLimit)
		.where(and(like(rateLimit.key, `${PREFIX}%`), lt(rateLimit.lastRequest, now - PRUNE_AFTER_MS)))
		.then(() => undefined)
		.catch((error: unknown) => {
			console.error('rate-limit: no se pudieron borrar contadores vencidos', describeError(error));
		});
	if (!waitUntil) return task;
	waitUntil(task);
	return Promise.resolve();
}
