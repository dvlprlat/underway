// Idioma de la instancia en la frontera (spec 014, T006, contracts/idioma.md, "Pruebas obligatorias"):
// lo decide PORTAL_LANG, no la petición. Prueba el hook de idioma (`handleParaglide`) tal como entra en hooks.server.ts.
import type { RequestEvent } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it } from 'vitest';
import { getLocale } from '#lib/paraglide/runtime.js';
import { handleParaglide } from './locale-hook.js';

const bag = env as unknown as Record<string, unknown>;

interface Seen {
	lang: string;
	locale: string;
	response: Response;
}

async function request(headers: Record<string, string> = {}, path = '/login'): Promise<Seen> {
	const req = new Request(`http://localhost${path}`, { headers });
	const event = {
		request: req,
		url: new URL(req.url),
		locals: {}
	} as unknown as RequestEvent;
	let locale = '';
	const response = await handleParaglide({
		event,
		resolve: async (_event, options) => {
			locale = getLocale();
			const html = await Promise.resolve(
				'<html lang="%paraglide.lang%" dir="%paraglide.dir%"></html>'
			);
			const out = options?.transformPageChunk
				? await options.transformPageChunk({ html, done: true })
				: html;
			return new Response(out ?? html, { headers: { 'content-type': 'text/html' } });
		}
	});
	const body = await response.clone().text();
	return { lang: /<html lang="([^"]*)"/.exec(body)?.[1] ?? '', locale, response };
}

describe('el idioma lo decide la instancia (research R3)', () => {
	afterEach(() => {
		delete bag.PORTAL_LANG;
	});

	it('con PORTAL_LANG=en, <html lang="en"> aunque la petición traiga la cookie PARAGLIDE_LOCALE=es o Accept-Language: es', async () => {
		bag.PORTAL_LANG = 'en';
		const variants: Record<string, string>[] = [
			{ cookie: 'PARAGLIDE_LOCALE=es' },
			{ 'accept-language': 'es-MX,es;q=0.9' },
			{ cookie: 'PARAGLIDE_LOCALE=es', 'accept-language': 'es' }
		];
		for (const headers of variants) {
			const seen = await request(headers);
			expect(seen.lang).toBe('en');
			expect(seen.locale).toBe('en');
		}
	});

	it('sin valor, lang="es" aunque la petición traiga la cookie PARAGLIDE_LOCALE=en o Accept-Language: en', async () => {
		const variants: Record<string, string>[] = [
			{},
			{ cookie: 'PARAGLIDE_LOCALE=en' },
			{ 'accept-language': 'en-US,en;q=0.9' }
		];
		for (const headers of variants) {
			const seen = await request(headers);
			expect(seen.lang).toBe('es');
			expect(seen.locale).toBe('es');
		}
	});

	it('con PORTAL_LANG=es o un valor inválido, español', async () => {
		for (const value of ['es', 'english', '']) {
			bag.PORTAL_LANG = value;
			expect((await request({ cookie: 'PARAGLIDE_LOCALE=en' })).lang).toBe('es');
		}
	});

	it('ninguna respuesta pone la cookie PARAGLIDE_LOCALE', async () => {
		for (const value of [undefined, 'en']) {
			if (value) bag.PORTAL_LANG = value;
			const { response } = await request({ cookie: 'PARAGLIDE_LOCALE=en' });
			expect(response.headers.getSetCookie().join('\n')).not.toContain('PARAGLIDE_LOCALE');
		}
	});
});
