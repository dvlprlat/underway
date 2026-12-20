// Configuración de la App de GitHub de esta instancia (spec 009, R6, T111). Cuatro piezas: el client
// ID y el nombre corto (variables de `wrangler.jsonc`) y la llave privada y el secreto del webhook
// (secretos). La App está configurada solo si las cuatro existen y no están vacías; si no, la sección
// de GitHub no aparece y el webhook responde 404 (FR-008).
//
// El tipo de entrada es propio: las dos secretas no salen en `worker-configuration.d.ts`, porque no
// están en `secrets.required` (una instancia sin App tiene que poder desplegar, T129).

export interface GithubAppEnv {
	GITHUB_APP_CLIENT_ID?: unknown;
	GITHUB_APP_SLUG?: unknown;
	GITHUB_APP_PRIVATE_KEY?: unknown;
	GITHUB_WEBHOOK_SECRET?: unknown;
}

export interface GithubAppConfig {
	/** `iss` del JWT de la App (V6). */
	readonly clientId: string;
	/** Nombre corto: arma `https://github.com/apps/<slug>/installations/new`. */
	readonly slug: string;
	/** PEM (PKCS#1 o PKCS#8). Secreto: nunca en registros, errores, respuestas ni D1. */
	readonly privateKey: string;
	/** Secreto del webhook. Secreto: nunca en registros, errores, respuestas ni D1. */
	readonly webhookSecret: string;
}

const REDACTED = '[configuración de la App de GitHub]';

function text(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : null;
}

/** `null` si falta o está vacía cualquiera de las cuatro piezas. */
export function readGithubAppConfig(env: GithubAppEnv): GithubAppConfig | null {
	const clientId = text(env.GITHUB_APP_CLIENT_ID);
	const slug = text(env.GITHUB_APP_SLUG);
	const privateKey = text(env.GITHUB_APP_PRIVATE_KEY);
	const webhookSecret = text(env.GITHUB_WEBHOOK_SECRET);
	if (!clientId || !slug || !privateKey || !webhookSecret) return null;
	const config = { clientId, slug, privateKey, webhookSecret };
	// Si por error alguien registra o serializa el objeto, no salen las secretas.
	Object.defineProperties(config, {
		toJSON: { value: () => REDACTED, enumerable: false },
		[Symbol.for('nodejs.util.inspect.custom')]: { value: () => REDACTED, enumerable: false }
	});
	return Object.freeze(config);
}

/** Enlace de instalación de la App en GitHub; con `state`, al volver regresa al paso 2 (R8). */
export function installUrl(config: Pick<GithubAppConfig, 'slug'>, state?: string): string {
	const base = `https://github.com/apps/${encodeURIComponent(config.slug)}/installations/new`;
	return state ? `${base}?state=${encodeURIComponent(state)}` : base;
}
