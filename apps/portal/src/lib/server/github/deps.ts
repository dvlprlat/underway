// Dependencias de todo lo de GitHub (spec 009). Las arma `getGithubDeps()` en `platform.ts` con los
// bindings del Worker; las pruebas pasan las suyas (D1 del arnés, falso de GitHub, reloj fijo). Ningún
// módulo de `lib/server/github/` importa `cloudflare:workers`.
import type { Db } from '#lib/server/db/index.js';
import type { GithubAppConfig } from './config.js';

export interface GithubDeps {
	db: Db;
	/** `null` si la App no está configurada en esta instancia (FR-008). */
	config: GithubAppConfig | null;
	fetch: typeof fetch;
	/** Trabajo que sigue después de responder (la lectura de un push, T104). */
	waitUntil: (promise: Promise<unknown>) => void;
	/** Hora actual en epoch ms. */
	now: () => number;
}
