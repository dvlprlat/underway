// Rutas públicas de marca (spec 011, contracts/marca.md, T153).
// Sirven `/marca/logo.svg` y `/marca/icono.svg` con caché pública y CSP restrictiva;
// el hook de sesión las salta para no emitir `Set-Cookie`.
import { getBrand } from '#lib/server/platform.js';
import type { RequestHandler } from './$types';

const SVG_HEADERS = {
	'Content-Type': 'image/svg+xml; charset=utf-8',
	'Cache-Control': 'public, max-age=3600',
	'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'"
} as const;

export const GET: RequestHandler = ({ params }) => {
	const brand = getBrand();
	if (params.archivo === 'icono.svg') {
		return new Response(brand.iconSvg, { status: 200, headers: SVG_HEADERS });
	}
	if (params.archivo === 'logo.svg' && brand.logoSvg !== null) {
		return new Response(brand.logoSvg, { status: 200, headers: SVG_HEADERS });
	}
	return new Response('Not found', { status: 404 });
};
