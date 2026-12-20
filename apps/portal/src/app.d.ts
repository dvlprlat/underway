// See https://svelte.dev/docs/kit/types#app.d.ts
//
// Bindings del Worker (DB, EMAIL, INGEST_RATE_LIMITER, vars y secretos): con
// @sveltejs/adapter-cloudflare 9 no hay `event.platform`. Se leen desde el módulo de workerd, que el
// adapter también provee en `pnpm dev` y `pnpm preview`:
//
//   import { env, waitUntil } from 'cloudflare:workers';
//   const db = getDb(env.DB);
//
// Los tipos de `env` (Cloudflare.Env) salen de worker-configuration.d.ts (`wrangler types`).
// Solo dentro de un request: en rutas prerenderizadas el módulo lanza un error.
import type { AuthSession, AuthUser } from '#lib/server/auth/types.js';

declare global {
	namespace App {
		// interface Error {}
		/** Los llena `handleAuth` (src/lib/server/auth/hook.ts) en cada petición. */
		interface Locals {
			/** Persona con sesión, o `null`. En /api/ingest y /api/admin siempre es `null` (A4). */
			user: AuthUser | null;
			session: AuthSession | null;
			/** `true` si leer la sesión falló (D1 caída, secreto ausente): los guards responden 503 (R6). */
			authUnavailable: boolean;
		}
		// interface PageData {}
		// interface PageState {}
	}
}

export {};
