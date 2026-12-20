import { describe, expect, it } from 'vitest';
import { projectSlugSchema } from '@avances/core';
import { isValidProjectSlug, normalizeCode, safeRedirect } from './normalize.js';

describe('normalizeCode', () => {
	it.each([
		['123456', '123456'],
		[' 123456 ', '123456'],
		['123 456', '123456'],
		['123-456', '123456'],
		['12 34 56', '123456']
	])('acepta %j como %j', (raw, expected) => {
		expect(normalizeCode(raw)).toBe(expected);
	});

	it.each(['', '12345', '1234567', 'abcdef', '12345a', '١٢٣٤٥٦'])('rechaza %j', (raw) => {
		expect(normalizeCode(raw)).toBeNull();
	});
});

describe('safeRedirect', () => {
	it.each(['/', '/p/demo', '/p/demo?x=1', '/p/demo?x=1#y', '/p/mi-proyecto/algo'])(
		'acepta la ruta propia %j',
		(path) => {
			expect(safeRedirect(path)).toBe(path);
		}
	);

	it.each([
		'//evil.com',
		'/\\evil.com',
		'/\t/evil.com',
		'/\n/evil.com',
		'/\r/evil.com',
		'/%5Cevil.com',
		'/%5cevil.com',
		'https://evil.com',
		'http://evil.com/p/demo',
		'javascript:alert(1)',
		'evil.com',
		'p/demo',
		'',
		' /p/demo',
		'/p/demo\u0000',
		'/p/demo\u007f'
	])('rechaza %j y devuelve /', (path) => {
		expect(safeRedirect(path)).toBe('/');
	});

	it.each([
		'/login',
		'/login?redirectTo=%2Fp%2Fdemo',
		'/login/',
		'/logout',
		'/LOGOUT',
		'/logout/x'
	])('no vuelve a %j: devuelve /', (path) => {
		expect(safeRedirect(path)).toBe('/');
	});

	it('acepta rutas que solo empiezan parecido', () => {
		expect(safeRedirect('/logins')).toBe('/logins');
		expect(safeRedirect('/p/login')).toBe('/p/login');
	});

	it('acepta null o undefined y devuelve /', () => {
		expect(safeRedirect(null)).toBe('/');
		expect(safeRedirect(undefined)).toBe('/');
	});

	it('rechaza rutas demasiado largas', () => {
		expect(safeRedirect(`/${'a'.repeat(3000)}`)).toBe('/');
	});
});

describe('isValidProjectSlug', () => {
	it.each(['demo', 'tienda-cliente-x', 'a', 'p2', '2026-portal', 'a'.repeat(64)])(
		'acepta %j',
		(slug) => {
			expect(isValidProjectSlug(slug)).toBe(true);
		}
	);

	it.each([
		'',
		'Demo',
		'-demo',
		'demo-',
		'de--mo',
		'de_mo',
		'de mo',
		'demo/x',
		'../demo',
		'demó',
		'demo\n',
		'a'.repeat(65)
	])('rechaza %j', (slug) => {
		expect(isValidProjectSlug(slug)).toBe(false);
	});

	it('usa la misma regla que `proyecto` en .avances.yml (`projectSlugSchema` de @avances/core)', () => {
		for (const slug of ['demo', 'de--mo', 'a'.repeat(64), 'a'.repeat(65), 'Demo']) {
			expect(isValidProjectSlug(slug)).toBe(projectSlugSchema.safeParse(slug).success);
		}
	});
});
