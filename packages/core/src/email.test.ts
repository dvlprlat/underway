import { describe, expect, it } from 'vitest';
import { emailSchema, normalizeEmail } from './email.ts';

describe('normalizeEmail', () => {
	it('recorta espacios y pasa a minúsculas', () => {
		expect(normalizeEmail('  Ana.Perez@Example.COM \t')).toBe('ana.perez@example.com');
	});

	it('no cambia un correo ya normalizado', () => {
		expect(normalizeEmail('ana@example.com')).toBe('ana@example.com');
	});
});

describe('emailSchema', () => {
	it('acepta un correo válido', () => {
		expect(emailSchema.safeParse('ana@example.com').success).toBe(true);
		expect(emailSchema.safeParse('ana.perez+avances@cliente.com.mx').success).toBe(true);
	});

	it.each(['', 'ana', 'ana@', '@example.com', 'ana@example', 'ana perez@example.com', 'a@@b.com'])(
		'rechaza el formato inválido %j',
		(value) => {
			expect(emailSchema.safeParse(value).success).toBe(false);
		}
	);

	it('acepta hasta 254 caracteres y rechaza más', () => {
		const domain = '@example.com';
		const local = (n: number) => 'a'.repeat(n);
		// La parte local admite hasta 64 caracteres: el largo total se completa con subdominios.
		const build = (total: number) => {
			let address = local(64) + domain;
			while (address.length < total) {
				const missing = total - address.length;
				const label = 'b'.repeat(Math.min(62, missing - 1));
				address = `${local(64)}@${label}.${address.slice(65)}`;
			}
			return address;
		};
		const ok = build(254);
		const tooLong = build(255);
		expect(ok).toHaveLength(254);
		expect(tooLong).toHaveLength(255);
		expect(emailSchema.safeParse(ok).success).toBe(true);
		expect(emailSchema.safeParse(tooLong).success).toBe(false);
	});

	it('no normaliza por su cuenta: primero va normalizeEmail', () => {
		expect(emailSchema.safeParse(' ana@example.com').success).toBe(false);
		expect(emailSchema.safeParse(normalizeEmail(' ANA@example.com '))).toEqual({
			success: true,
			data: 'ana@example.com'
		});
	});
});
