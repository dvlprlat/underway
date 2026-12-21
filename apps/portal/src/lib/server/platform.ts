// Único módulo de `lib/server` (además de las rutas y de hooks.server.ts) que importa
// `cloudflare:workers` (research R8). Arma las dependencias reales a partir de los bindings del Worker;
// la lógica las recibe como parámetros, así las pruebas pasan las suyas.
import { env, waitUntil } from 'cloudflare:workers';
import {
	emailLogoFor,
	readBrand,
	type BrandConfig,
	type BrandEnv,
	type EmailLogo
} from './brand.js';
import { getDb, type Db } from './db/index.js';
import { createSendEmail, type SendEmailFn } from './email/send.js';
import { readGithubAppConfig } from './github/config.js';
import type { GithubDeps } from './github/deps.js';

export interface AuthDeps {
	db: Db;
	sendEmail: SendEmailFn;
	/** Trabajo en segundo plano que no bloquea la respuesta (envío de correo, poda de contadores). */
	waitUntil: (promise: Promise<unknown>) => void;
	/** `BETTER_AUTH_SECRET`: firma de cookies y llave del HMAC de los límites por correo (T37). */
	secret: string;
	/** `PUBLIC_ORIGIN`: origen público del portal (en local, el de `.dev.vars`). */
	baseURL: string;
	/** Nombre visible de la instancia (`BRAND_NAME`, por defecto "Underway"). */
	brandName?: string;
	/** Logo de la marca para los correos (`BRAND_EMAIL_LOGO_PNG`, T184); sin él, solo el nombre. */
	logo?: EmailLogo;
}

/** Base de datos del Worker; solo dentro de una petición. */
export function getPlatformDb(): Db {
	return getDb(env.DB);
}

/** Marca configurada en el Worker (o "Underway" por defecto); solo dentro de una petición. */
export function getBrand(): BrandConfig {
	// BRAND_* son secretos opcionales fuera de `secrets.required` (T129, T153), por eso no salen en `Env`.
	return readBrand(env as unknown as BrandEnv);
}

/** Dependencias reales; solo dentro de una petición (fuera de ella `env` no tiene bindings). */
export function getAuthDeps(): AuthDeps {
	const brand = getBrand();
	return {
		db: getDb(env.DB),
		sendEmail: createSendEmail(env.EMAIL, env.MAIL_FROM, brand.name),
		waitUntil,
		secret: env.BETTER_AUTH_SECRET,
		baseURL: env.PUBLIC_ORIGIN,
		brandName: brand.name,
		logo: emailLogoFor(brand, env.PUBLIC_ORIGIN)
	};
}

/**
 * Dependencias de la App de GitHub (spec 009); solo dentro de una petición. `config` es `null` si falta
 * alguna de las cuatro piezas. Las dos secretas no están en el tipo `Env` (no van en
 * `secrets.required`, T129), por eso se leen con el tipo propio de `config.ts`.
 */
export function getGithubDeps(): GithubDeps {
	return {
		db: getDb(env.DB),
		config: readGithubAppConfig(env),
		fetch: (input, init) => fetch(input, init),
		waitUntil,
		now: () => Date.now()
	};
}

/** Secreto del Worker para firmar y verificar enlaces de baja (spec 013, R7); solo en petición. */
export function getUnsubscribeSecret(): string {
	return env.BETTER_AUTH_SECRET;
}

/** Dependencias de la ruta interna `/_tareas/correos` (spec 013, T013); solo dentro de una petición. */
export function getNotificationTaskDeps(): {
	db: Db;
	secret: string;
	origin: string;
	brand: BrandConfig;
	send: SendEmailFn;
} {
	const brand = getBrand();
	return {
		db: getDb(env.DB),
		secret: env.BETTER_AUTH_SECRET,
		origin: env.PUBLIC_ORIGIN,
		brand,
		send: createSendEmail(env.EMAIL, env.MAIL_FROM, brand.name)
	};
}
