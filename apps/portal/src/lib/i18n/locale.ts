// Idioma de la instancia (spec 014, contracts/idioma.md). Único lugar que decide en qué idioma habla el
// portal: pantallas, correos y formatos preguntan aquí (por `getLocale()` de Paraglide, que esta estrategia
// alimenta). Solo servidor: lee `cloudflare:workers`; el navegador lee el `lang` del documento (hooks.client.ts).
import { env } from 'cloudflare:workers';
import { AsyncLocalStorage } from 'node:async_hooks';
import {
	baseLocale,
	getServerAsyncLocalStorage,
	locales,
	overwriteServerAsyncLocalStorage,
	type Locale
} from '#lib/paraglide/runtime.js';

/** Largo máximo con el que el valor recibido se escribe en el aviso. */
const MAX_LOGGED_VALUE = 40;

export interface ResolvedPortalLocale {
	locale: Locale;
	/** Valor recibido (recortado) si no es un idioma válido; `null` si no hubo valor o era válido. */
	invalid: string | null;
}

/**
 * Interpreta `PORTAL_LANG`: recorta, pasa a minúsculas y toma lo anterior a `-` o `_` (`en-US` → `en`).
 * Sin valor o vacío → español sin aviso; un valor que no es un idioma del catálogo → español con `invalid`.
 */
export function resolvePortalLocale(raw: unknown): ResolvedPortalLocale {
	if (raw === undefined || raw === null) return { locale: baseLocale, invalid: null };
	if (typeof raw !== 'string') return { locale: baseLocale, invalid: `<${typeof raw}>` };

	const trimmed = raw.trim();
	if (trimmed === '') return { locale: baseLocale, invalid: null };

	const language = trimmed.toLowerCase().split(/[-_]/, 1)[0] ?? '';
	const match = locales.find((locale) => locale === language);
	if (match) return { locale: match, invalid: null };
	return { locale: baseLocale, invalid: trimmed.slice(0, MAX_LOGGED_VALUE) };
}

let invalidWarned = false;

/** Solo para pruebas: permite volver a ver el aviso de `portal_lang_invalid`. */
export function resetPortalLangWarning(): void {
	invalidWarned = false;
}

/** Idioma de la instancia (`PORTAL_LANG` del Worker). Nunca lanza; un valor inválido avisa una vez por isolate. */
export function instanceLocale(): Locale {
	// PORTAL_LANG es un valor opcional del Worker fuera de `Env`, como BRAND_* (brand.ts).
	const { locale, invalid } = resolvePortalLocale(
		(env as unknown as { PORTAL_LANG?: unknown }).PORTAL_LANG
	);
	if (invalid !== null && !invalidWarned) {
		invalidWarned = true;
		console.warn(
			`portal_lang_invalid: PORTAL_LANG="${invalid}" no es un idioma válido; se usa ${baseLocale}. Valores válidos: ${locales.join(', ')}.`
		);
	}
	return locale;
}

/**
 * Quién recibe un correo. Hoy el idioma es el de la instancia y no se mira a la persona; cuando exista un
 * idioma por persona (no en este spec), aquí llegará su preferencia guardada.
 */
export interface Recipient {
	email?: string;
}

/**
 * Idioma de un correo para su destinatario. Único punto que decidiría un idioma por persona
 * (data-model.md, "Preparado para el idioma por persona"). Hoy: el de la instancia.
 */
export function localeForRecipient(recipient?: Recipient): Locale {
	void recipient;
	return instanceLocale();
}

/**
 * Corre `fn` con `locale` como idioma de Paraglide (`getLocale()` y todos los `m.*()`), también dentro de
 * sus `await`. Es lo que arma cada correo y lo que fija `/api/admin` en español (research R4 y R5).
 * Usa la misma AsyncLocalStorage que `paraglideMiddleware`; si todavía no existe, la crea como él.
 */
export function withLocale<T>(locale: Locale, fn: () => T): T {
	let storage = getServerAsyncLocalStorage();
	if (!storage) {
		storage = new AsyncLocalStorage();
		overwriteServerAsyncLocalStorage(storage);
	}
	// Conserva el resto de la tienda (origen de la petición) si ya hay una.
	const current = storage.getStore();
	// `run` de la declaración de Paraglide devuelve `any`; el tipo real es el de `fn`.
	return storage.run({ ...current, locale }, fn) as T;
}
