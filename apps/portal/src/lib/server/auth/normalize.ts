// Normalización y validación de entradas de /login y de las rutas de proyecto (data-model.md ·
// Reglas de validación). La validación de correo no está aquí: viene de `@avances/core` (A3).
import { projectSlugSchema } from '@avances/core';

/** Largo del código de un solo uso (`otpLength` de options.ts). */
export const CODE_LENGTH = 6;

/**
 * Deja solo los dígitos ASCII del código (acepta "123 456" o "123-456" al pegarlo). Devuelve `null`
 * si no quedan exactamente 6: entonces no se llama a la librería ni se consume un intento.
 */
export function normalizeCode(raw: string): string | null {
	const digits = raw.replace(/[^0-9]/g, '');
	return digits.length === CODE_LENGTH ? digits : null;
}

const MAX_REDIRECT_LENGTH = 2048;
// eslint-disable-next-line no-control-regex -- se buscan caracteres de control a propósito
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const INTERNAL_BASE = 'https://portal.invalid';
const NO_RETURN = ['/login', '/logout'];

/**
 * Destino después de entrar (FR-015): solo rutas del propio portal. Cualquier otra cosa (otra
 * dirección, esquema, `//`, `/\`, caracteres de control que el navegador descarta, `\` crudo o
 * codificado) lleva a `/`, para que no haya redirecciones abiertas. `/login` y `/logout` también.
 */
export function safeRedirect(raw: string | null | undefined): string {
	if (!raw || raw.length > MAX_REDIRECT_LENGTH) return '/';
	if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/';
	if (CONTROL_CHARS.test(raw) || raw.includes('\\') || /%5c/i.test(raw)) return '/';
	try {
		// Segunda barrera: el navegador debe resolverla dentro del mismo origen.
		const url = new URL(raw, INTERNAL_BASE);
		if (url.origin !== INTERNAL_BASE) return '/';
		// Volver a /login o a /logout después de entrar no tiene sentido (y /logout solo acepta POST).
		const path = url.pathname.replace(/\/+$/, '').toLowerCase();
		if (NO_RETURN.some((route) => path === route || path.startsWith(`${route}/`))) return '/';
	} catch {
		return '/';
	}
	return raw;
}

/**
 * Formato de slug de proyecto (§2). Si no lo cumple, la ruta responde 404 sin consultar la base.
 * La regla vive en `@avances/core` (`projectSlugSchema`: `PROJECT_SLUG_PATTERN` y 64 caracteres
 * como máximo), la misma que valida `proyecto` en `.avances.yml`; aquí no se duplica.
 */
export function isValidProjectSlug(slug: string): boolean {
	return projectSlugSchema.safeParse(slug).success;
}
