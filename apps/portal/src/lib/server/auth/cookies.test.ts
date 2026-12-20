import type { Cookies } from '@sveltejs/kit';
import { describe, expect, it } from 'vitest';
import { applySetCookies, parseSetCookie } from './cookies.js';

function fakeCookies() {
	const calls: {
		name: string;
		value: string;
		options: NonNullable<Parameters<Cookies['set']>[2]>;
	}[] = [];
	const cookies = {
		set: (name: string, value: string, options: NonNullable<Parameters<Cookies['set']>[2]>) => {
			calls.push({ name, value, options });
		}
	} as unknown as Cookies;
	return { cookies, calls };
}

describe('parseSetCookie', () => {
	it('lee nombre, valor y atributos de la cookie de sesión', () => {
		const parsed = parseSetCookie(
			'__Secure-better-auth.session_token=abc.def%2Bg%3D; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Lax'
		);
		expect(parsed?.name).toBe('__Secure-better-auth.session_token');
		expect(parsed?.value).toBe('abc.def%2Bg%3D');
		expect(parsed?.options).toMatchObject({
			path: '/',
			maxAge: 2592000,
			httpOnly: true,
			secure: true,
			sameSite: 'lax'
		});
		// El valor ya viene codificado: no se vuelve a codificar.
		expect(parsed?.options.encode?.('a%2Bb')).toBe('a%2Bb');
	});

	it('sin Secure ni HttpOnly los deja en false (no usa los valores por defecto de SvelteKit)', () => {
		const parsed = parseSetCookie('better-auth.session_token=x; Path=/; SameSite=Strict');
		expect(parsed?.options).toMatchObject({ secure: false, httpOnly: false, sameSite: 'strict' });
	});

	it('lee Expires, Domain y Path propios', () => {
		const parsed = parseSetCookie(
			'a=b; Expires=Wed, 06 Jan 2027 12:00:00 GMT; Domain=avances.astel.mx; Path=/p'
		);
		expect(parsed?.options.expires?.toISOString()).toBe('2027-01-06T12:00:00.000Z');
		expect(parsed?.options.domain).toBe('avances.astel.mx');
		expect(parsed?.options.path).toBe('/p');
	});

	it('ignora líneas sin nombre=valor', () => {
		expect(parseSetCookie('')).toBeNull();
		expect(parseSetCookie('=x; Path=/')).toBeNull();
		expect(parseSetCookie('solo-nombre')).toBeNull();
	});
});

describe('applySetCookies', () => {
	it('aplica varias cookies, incluido el borrado con Max-Age=0', () => {
		const headers = new Headers();
		headers.append(
			'set-cookie',
			'better-auth.session_token=tok; Max-Age=2592000; Path=/; HttpOnly; SameSite=Lax'
		);
		headers.append(
			'set-cookie',
			'better-auth.session_data=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax'
		);
		const { cookies, calls } = fakeCookies();
		applySetCookies(headers, cookies);
		expect(calls.map((c) => [c.name, c.value, c.options.maxAge])).toEqual([
			['better-auth.session_token', 'tok', 2592000],
			['better-auth.session_data', '', 0]
		]);
	});

	it('no hace nada sin cabeceras o sin Set-Cookie', () => {
		const { cookies, calls } = fakeCookies();
		applySetCookies(null, cookies);
		applySetCookies(new Headers({ 'content-type': 'text/html' }), cookies);
		expect(calls).toEqual([]);
	});
});
