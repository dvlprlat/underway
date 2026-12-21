// Idioma en el navegador (spec 014, research R3): el servidor ya decidió el idioma de la instancia y lo
// escribió en `<html lang>`; al hidratar, las páginas con JavaScript (`/login`, `/` y las de error) usan ese
// mismo idioma. Sin cookie ni almacenamiento: `setLocale` no hace nada porque el idioma no se cambia desde
// el navegador.
import { defineCustomClientStrategy, isLocale } from '#lib/paraglide/runtime.js';

defineCustomClientStrategy('custom-instance', {
	getLocale: () => {
		const lang = document.documentElement.lang;
		return isLocale(lang) ? lang : undefined;
	},
	setLocale: () => undefined
});
