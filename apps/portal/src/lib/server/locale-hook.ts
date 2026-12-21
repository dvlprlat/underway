// Hook de idioma (spec 014, research R3). El idioma lo decide la instancia (PORTAL_LANG), no la petición:
// la estrategia de Paraglide es `custom-instance` (vite.config.ts y el script `paraglide`), sin cookie, URL
// ni `Accept-Language`. Un idioma por persona, si algún día existe, se resuelve en `getLocale` leyendo la
// sesión que trae `request`. hooks.server.ts importa este módulo, así que la estrategia queda definida al
// cargarlo.
import type { Handle } from '@sveltejs/kit/hooks';
import { instanceLocale } from '#lib/i18n/locale.js';
import { defineCustomServerStrategy, getTextDirection } from '#lib/paraglide/runtime.js';
import { paraglideMiddleware } from '#lib/paraglide/server.js';

defineCustomServerStrategy('custom-instance', { getLocale: () => instanceLocale() });

export const handleParaglide: Handle = ({ event, resolve }) =>
	paraglideMiddleware(event.request, ({ request, locale }) => {
		return resolve(
			{ ...event, request },
			{
				transformPageChunk: ({ html }) =>
					html
						.replace('%paraglide.lang%', locale)
						.replace('%paraglide.dir%', getTextDirection(locale))
			}
		);
	});
