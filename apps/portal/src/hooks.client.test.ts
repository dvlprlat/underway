// Hidratación en el idioma de la instancia (spec 014, T006, research R3): en el navegador, la estrategia
// `custom-instance` lee el `lang` que escribió el servidor y no cambia nada al llamar a `setLocale`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { customClientStrategies } from '#lib/paraglide/runtime.js';

describe('hooks.client: estrategia custom-instance', () => {
	beforeEach(async () => {
		await import('./hooks.client.js');
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	function handler() {
		const found = customClientStrategies.get('custom-instance');
		if (!found) throw new Error('custom-instance no está definida');
		return found;
	}

	it.each(['en', 'es'])('devuelve el lang del documento (%s)', (lang) => {
		vi.stubGlobal('document', { documentElement: { lang } });
		expect(handler().getLocale()).toBe(lang);
	});

	it('con un lang desconocido o vacío no decide (cae en el idioma base)', () => {
		for (const lang of ['', 'fr', 'EN']) {
			vi.stubGlobal('document', { documentElement: { lang } });
			expect(handler().getLocale()).toBeUndefined();
		}
	});

	it('setLocale no hace nada: el idioma no se cambia desde el navegador', () => {
		const document = { documentElement: { lang: 'en' }, cookie: '' };
		vi.stubGlobal('document', document);
		expect(handler().setLocale('es')).toBeUndefined();
		expect(document.cookie).toBe('');
		expect(handler().getLocale()).toBe('en');
	});
});
