import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { env } from 'cloudflare:workers';
import { getLocale } from '#lib/paraglide/runtime.js';
import {
	instanceLocale,
	localeForRecipient,
	resetPortalLangWarning,
	resolvePortalLocale,
	withLocale
} from './locale.js';

describe('resolvePortalLocale (contracts/idioma.md, "Interpretación")', () => {
	it.each([undefined, null, '', '  ', '\t\n'])('sin valor (%j) → es, sin aviso', (raw) => {
		expect(resolvePortalLocale(raw)).toEqual({ locale: 'es', invalid: null });
	});

	it.each(['es', 'ES', 'es-MX', 'es_MX', ' es '])('%j → es, sin aviso', (raw) => {
		expect(resolvePortalLocale(raw)).toEqual({ locale: 'es', invalid: null });
	});

	it.each(['en', 'EN', 'en-US', 'en-GB', 'en_US', ' EN-us '])('%j → en, sin aviso', (raw) => {
		expect(resolvePortalLocale(raw)).toEqual({ locale: 'en', invalid: null });
	});

	it.each(['english', 'ingles', 'fr', 'pt-BR', 'e', '1'])('%j → es, con aviso', (raw) => {
		expect(resolvePortalLocale(raw)).toEqual({ locale: 'es', invalid: raw });
	});

	it('un valor que no es texto → es, con aviso', () => {
		expect(resolvePortalLocale(1)).toEqual({ locale: 'es', invalid: '<number>' });
	});

	it('recorta a 40 caracteres el valor que se anota en el aviso', () => {
		const result = resolvePortalLocale(`x${'y'.repeat(100)}`);
		expect(result.invalid).toHaveLength(40);
	});
});

describe('instanceLocale', () => {
	const bag = env as unknown as Record<string, unknown>;
	let warn: MockInstance<typeof console.warn>;

	beforeEach(() => {
		delete bag.PORTAL_LANG;
		resetPortalLangWarning();
		warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
	});

	afterEach(() => {
		delete bag.PORTAL_LANG;
		warn.mockRestore();
	});

	it('lee PORTAL_LANG del env en cada llamada, sin caché', () => {
		expect(instanceLocale()).toBe('es');
		bag.PORTAL_LANG = 'en';
		expect(instanceLocale()).toBe('en');
		bag.PORTAL_LANG = 'ES';
		expect(instanceLocale()).toBe('es');
		expect(warn).not.toHaveBeenCalled();
	});

	it('un valor inválido da es y avisa portal_lang_invalid una sola vez aunque haya muchas llamadas', () => {
		bag.PORTAL_LANG = 'english';
		for (let i = 0; i < 25; i++) expect(instanceLocale()).toBe('es');
		expect(warn).toHaveBeenCalledTimes(1);
		const message = warn.mock.calls[0]?.[0] as string;
		expect(message).toContain('portal_lang_invalid');
		expect(message).toContain('english');
		expect(message).toContain('es, en');
	});

	it('un valor válido o vacío nunca avisa', () => {
		for (const value of ['en', 'en-US', '', undefined]) {
			bag.PORTAL_LANG = value;
			instanceLocale();
		}
		expect(warn).not.toHaveBeenCalled();
	});
});

describe('withLocale y localeForRecipient', () => {
	const bag = env as unknown as Record<string, unknown>;

	afterEach(() => {
		delete bag.PORTAL_LANG;
	});

	it('getLocale() es el base fuera de withLocale y el pedido dentro', () => {
		expect(getLocale()).toBe('es');
		expect(withLocale('en', () => getLocale())).toBe('en');
		expect(getLocale()).toBe('es');
	});

	it('devuelve lo que devuelve fn', () => {
		expect(withLocale('en', () => 42)).toBe(42);
	});

	it('anidado: el interior gana y al salir vuelve el exterior', () => {
		const seen: string[] = [];
		withLocale('en', () => {
			seen.push(getLocale());
			withLocale('es', () => seen.push(getLocale()));
			seen.push(getLocale());
		});
		expect(seen).toEqual(['en', 'es', 'en']);
	});

	it('se mantiene después de un await dentro de fn y no se mezcla entre llamadas concurrentes', async () => {
		const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
		const run = (locale: 'es' | 'en', ms: number) =>
			withLocale(locale, async () => {
				const before = getLocale();
				await wait(ms);
				return [before, getLocale()];
			});
		const [a, b] = await Promise.all([run('en', 10), run('es', 1)]);
		expect(a).toEqual(['en', 'en']);
		expect(b).toEqual(['es', 'es']);
		expect(getLocale()).toBe('es');
	});

	it('localeForRecipient hoy es el idioma de la instancia', () => {
		expect(localeForRecipient({ email: 'a@b.mx' })).toBe('es');
		bag.PORTAL_LANG = 'en';
		expect(localeForRecipient({ email: 'a@b.mx' })).toBe('en');
		expect(localeForRecipient()).toBe('en');
	});
});
