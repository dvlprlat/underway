// Dirección a partir del nombre (spec 012, contracts/direccion.md).
import { describe, expect, it } from 'vitest';
import { projectSlugSchema } from './config.ts';
import { slugCandidates, slugFromName } from './slug.ts';

describe('slugFromName', () => {
	it.each([
		['Tienda en línea', 'tienda-en-linea'],
		['Peña & Hijos, S.A. de C.V.', 'pena-y-hijos-s-a-de-c-v'],
		["D'Angelo 2.0", 'dangelo-2-0'],
		['D’Angelo`s', 'dangelos'],
		['ÜBER  Straße', 'uber-strasse'],
		['🚀 Lanzamiento', 'lanzamiento'],
		['2027', '2027'],
		['ÆØÅ œuvre Łódź þing Đorđe Ðì ẞ ı', 'aeoa-oeuvre-lodz-thing-dorde-di-ss-i'],
		['½ kilo', '1-2-kilo'],
		['  --  Con   guiones  --  ', 'con-guiones'],
		['İstanbul', 'istanbul'],
		['A&B', 'a-y-b']
	])('%s → %s', (name, slug) => {
		expect(slugFromName(name)).toBe(slug);
	});

	it.each(['日本語', '!!!', '—', '', '   ', "'’`"])('de %j no sale nada', (name) => {
		expect(slugFromName(name)).toBeNull();
	});

	it('un nombre largo se corta en una palabra completa', () => {
		// 10 palabras de 6 letras y 9 guiones: 69 caracteres. Caben 8 palabras (55).
		const name = Array.from({ length: 10 }, () => 'palabr').join(' ');
		expect(slugFromName(name)).toBe(Array.from({ length: 8 }, () => 'palabr').join('-'));
	});

	it('si el guion cae justo después del carácter 60, se queda con los 60', () => {
		const name = `${'a'.repeat(30)} ${'b'.repeat(29)} cola`;
		expect(slugFromName(name)).toBe(`${'a'.repeat(30)}-${'b'.repeat(29)}`);
	});

	it('una sola palabra enorme se corta a 60', () => {
		expect(slugFromName('a'.repeat(120))).toBe('a'.repeat(60));
	});

	it('todo resultado cumple projectSlugSchema, sea cual sea el nombre', () => {
		const pieces = ['a', 'ñ', 'Z', '9', ' ', '-', '&', "'", '.', 'ß', '½', '日', '🚀', '_', '/'];
		let seed = 7;
		const next = () => (seed = (seed * 48271) % 2147483647);
		for (let round = 0; round < 500; round += 1) {
			const name = Array.from({ length: next() % 140 }, () => pieces[next() % pieces.length]).join(
				''
			);
			const slug = slugFromName(name);
			if (slug === null) continue;
			expect(projectSlugSchema.safeParse(slug).success, name).toBe(true);
			expect(slug.length, name).toBeLessThanOrEqual(60);
		}
	});
});

describe('slugCandidates', () => {
	it('prueba la base, con el cliente y luego de -2 a -20', () => {
		const candidates = slugCandidates('sitio-web', 'cafe-tres-rios');
		expect(candidates.slice(0, 4)).toEqual([
			'sitio-web',
			'sitio-web-cafe-tres-rios',
			'sitio-web-2',
			'sitio-web-3'
		]);
		expect(candidates.at(-1)).toBe('sitio-web-20');
		expect(candidates).toHaveLength(21);
	});

	it('sin cliente no lo agrega', () => {
		expect(slugCandidates('demo').slice(0, 2)).toEqual(['demo', 'demo-2']);
		expect(slugCandidates('demo')).toHaveLength(20);
	});

	it('el cliente solo va si cabe en 64', () => {
		const base = 'a'.repeat(50);
		expect(slugCandidates(base, 'b'.repeat(13))).toContain(`${base}-${'b'.repeat(13)}`);
		expect(slugCandidates(base, 'b'.repeat(14))).not.toContain(`${base}-${'b'.repeat(14)}`);
	});

	it('con una base de 64 (escrita a mano) los numerados se acortan y siguen siendo válidos', () => {
		const base = `${'a'.repeat(40)}-${'b'.repeat(23)}`;
		const candidates = slugCandidates(base, 'cliente');
		expect(candidates[0]).toBe(base);
		expect(candidates[1]).toBe(`${'a'.repeat(40)}-2`);
		expect(candidates).toHaveLength(20);
		for (const slug of candidates) expect(projectSlugSchema.safeParse(slug).success).toBe(true);
	});

	it('no repite ni devuelve nada inválido', () => {
		const candidates = slugCandidates('demo', '2');
		expect(new Set(candidates).size).toBe(candidates.length);
		expect(slugCandidates('demo', 'No Válido')).not.toContain('demo-No Válido');
	});
});
