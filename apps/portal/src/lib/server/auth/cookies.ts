// Copia los `Set-Cookie` que devuelve Better Auth (`returnHeaders: true`) a las cookies de SvelteKit
// (research R5). Así la cookie de sesión llega al navegador en cualquier respuesta: redirect de una
// action, página o error.
import type { Cookies } from '@sveltejs/kit';

type CookieOptions = NonNullable<Parameters<Cookies['set']>[2]>;

/** Interpreta una línea de `Set-Cookie`. Devuelve `null` si no tiene `nombre=valor`. */
export function parseSetCookie(
	line: string
): { name: string; value: string; options: CookieOptions } | null {
	const [pair = '', ...attributes] = line.split(';');
	const eq = pair.indexOf('=');
	if (eq <= 0) return null;
	const name = pair.slice(0, eq).trim();
	const value = pair.slice(eq + 1).trim();

	// El valor ya viene codificado por la librería: se escribe tal cual (sin volver a codificarlo).
	const options: CookieOptions = { path: '/', encode: (v: string) => v };
	for (const attribute of attributes) {
		const sep = attribute.indexOf('=');
		const key = (sep === -1 ? attribute : attribute.slice(0, sep)).trim().toLowerCase();
		const raw = sep === -1 ? '' : attribute.slice(sep + 1).trim();
		switch (key) {
			case 'path':
				options.path = raw || '/';
				break;
			case 'domain':
				if (raw) options.domain = raw;
				break;
			case 'max-age': {
				const seconds = Number(raw);
				if (Number.isFinite(seconds)) options.maxAge = seconds;
				break;
			}
			case 'expires': {
				const date = new Date(raw);
				if (!Number.isNaN(date.getTime())) options.expires = date;
				break;
			}
			case 'httponly':
				options.httpOnly = true;
				break;
			case 'secure':
				options.secure = true;
				break;
			case 'samesite': {
				const mode = raw.toLowerCase();
				if (mode === 'lax' || mode === 'strict' || mode === 'none') options.sameSite = mode;
				break;
			}
			case 'partitioned':
				options.partitioned = true;
				break;
		}
	}
	// SvelteKit marca `secure` por defecto salvo en localhost; aquí manda lo que dijo la librería.
	options.secure ??= false;
	options.httpOnly ??= false;
	return { name, value, options };
}

/** Aplica cada `Set-Cookie` de `headers` a `cookies`. Una cookie con `Max-Age=0` la borra. */
export function applySetCookies(headers: Headers | null | undefined, cookies: Cookies): void {
	if (!headers) return;
	for (const line of headers.getSetCookie()) {
		const parsed = parseSetCookie(line);
		if (parsed) cookies.set(parsed.name, parsed.value, parsed.options);
	}
}
