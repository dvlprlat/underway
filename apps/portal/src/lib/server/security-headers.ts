import type { Handle } from '@sveltejs/kit/hooks';

/**
 * Cabeceras de §11 para toda respuesta que pasa por el Worker (páginas, endpoints y errores).
 * Los archivos estáticos no pasan por aquí: los cubre `_headers` en la raíz del portal.
 * La CSP no va aquí: la genera SvelteKit con `csp` en vite.config.ts.
 */
export const SECURITY_HEADERS = {
	'X-Robots-Tag': 'noindex',
	'Referrer-Policy': 'same-origin',
	'X-Content-Type-Options': 'nosniff'
} as const;

export const handleSecurityHeaders: Handle = async ({ event, resolve }) => {
	let response = await resolve(event);
	try {
		for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
			response.headers.set(name, value);
		}
	} catch {
		// Algunas respuestas (Response.redirect, fetch) tienen cabeceras inmutables: se copian.
		response = new Response(response.body, response);
		for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
			response.headers.set(name, value);
		}
	}
	return response;
};
