// Rutas públicas de marca (spec 011, contracts/marca.md, T153).
// Sirven `/marca/logo.svg` y `/marca/icono.svg` con caché pública y CSP restrictiva, y
// `/marca/logo-correo.png` (T184), el logo de los correos, con ETag y caché larga si la URL lleva la
// versión vigente; el hook de sesión las salta para no emitir `Set-Cookie`.
import { getBrand } from '#lib/server/platform.js';
import type { RequestHandler } from './$types';

const SVG_HEADERS = {
	'Content-Type': 'image/svg+xml; charset=utf-8',
	'Cache-Control': 'public, max-age=3600',
	'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'"
} as const;

function emailLogoResponse(
	logo: { png: Uint8Array; version: string },
	request: Request,
	url: URL
): Response {
	const etag = `"${logo.version}"`;
	const headers = {
		'Content-Type': 'image/png',
		'Cache-Control':
			url.searchParams.get('v') === logo.version
				? 'public, max-age=31536000, immutable'
				: 'public, max-age=3600',
		'Content-Security-Policy': "default-src 'none'",
		'X-Content-Type-Options': 'nosniff',
		ETag: etag
	};
	const sent = request.headers.get('if-none-match');
	if (sent !== null && sent.split(',').some((tag) => tag.trim().replace(/^W\//, '') === etag)) {
		return new Response(null, { status: 304, headers });
	}
	return new Response(logo.png.slice().buffer, {
		status: 200,
		headers: { ...headers, 'Content-Length': String(logo.png.length) }
	});
}

export const GET: RequestHandler = ({ params, request, url }) => {
	const brand = getBrand();
	if (params.archivo === 'logo-correo.png' && brand.emailLogo !== null) {
		return emailLogoResponse(brand.emailLogo, request, url);
	}
	if (params.archivo === 'icono.svg') {
		return new Response(brand.iconSvg, { status: 200, headers: SVG_HEADERS });
	}
	if (params.archivo === 'logo.svg' && brand.logoSvg !== null) {
		return new Response(brand.logoSvg, { status: 200, headers: SVG_HEADERS });
	}
	return new Response('Not found', { status: 404 });
};
