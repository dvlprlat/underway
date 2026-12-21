import { describe, expect, it, vi } from 'vitest';
import TopBar from '#lib/components/TopBar.svelte';
import { renderHtml } from '#lib/components/render-html.js';
import { m } from '#lib/paraglide/messages.js';
import defaultIconSvg from '../brand/icon.svg?raw';
import { inviteEmail, otpEmail } from './email/templates.js';
import { makeTestPng, toBase64 } from './testing/png.js';
import {
	DEFAULT_BRAND_NAME,
	EMAIL_LOGO_WIDTH,
	MAX_BRAND_NAME_LENGTH,
	MAX_BRAND_SVG_BYTES,
	MAX_EMAIL_LOGO_BYTES,
	emailLogoFor,
	readBrand,
	toBrandView
} from './brand.js';

const VALID_LOGO =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 32"><text>X</text></svg>';
const VALID_ICON =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32"/></svg>';

describe('readBrand', () => {
	it('devuelve Underway y el ícono neutro sin configuración ni avisos', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			const brand = readBrand({});
			expect(brand.name).toBe(DEFAULT_BRAND_NAME);
			expect(brand.logoSvg).toBeNull();
			expect(brand.iconSvg).toBe(defaultIconSvg.trim());
			expect(toBrandView(brand)).toEqual({ name: 'Underway', hasLogo: false });
			expect(warn).not.toHaveBeenCalled();
		} finally {
			warn.mockRestore();
		}
	});

	it('trata cadenas vacías como sin configurar, sin aviso', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			const brand = readBrand({ BRAND_NAME: '', BRAND_LOGO_SVG: '', BRAND_ICON_SVG: '' });
			expect(brand.name).toBe('Underway');
			expect(brand.logoSvg).toBeNull();
			expect(brand.iconSvg).toBe(defaultIconSvg.trim());
			expect(warn).not.toHaveBeenCalled();
		} finally {
			warn.mockRestore();
		}
	});

	it('acepta valores válidos y recorta espacios al borde', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			const brand = readBrand({
				BRAND_NAME: '  Avances · Ejemplo \n',
				BRAND_LOGO_SVG: `  ${VALID_LOGO}\n`,
				BRAND_ICON_SVG: `  ${VALID_ICON}  `
			});
			expect(brand.name).toBe('Avances · Ejemplo');
			expect(brand.logoSvg).toBe(VALID_LOGO);
			expect(brand.iconSvg).toBe(VALID_ICON);
			expect(toBrandView(brand)).toEqual({ name: 'Avances · Ejemplo', hasLogo: true });
			expect(warn).not.toHaveBeenCalled();
		} finally {
			warn.mockRestore();
		}
	});

	it('acepta BRAND_NAME justo de 60 caracteres y SVG justo de 5 KB', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			const name60 = 'A'.repeat(MAX_BRAND_NAME_LENGTH);
			const prefix = '<svg>';
			const suffix = '</svg>';
			const exactSvg =
				prefix + 'a'.repeat(MAX_BRAND_SVG_BYTES - prefix.length - suffix.length) + suffix;
			const brand = readBrand({
				BRAND_NAME: name60,
				BRAND_LOGO_SVG: exactSvg,
				BRAND_ICON_SVG: exactSvg
			});
			expect(brand.name).toBe(name60);
			expect(brand.logoSvg).toBe(exactSvg);
			expect(brand.iconSvg).toBe(exactSvg);
			expect(warn).not.toHaveBeenCalled();
		} finally {
			warn.mockRestore();
		}
	});

	it('ignora BRAND_NAME inválido (muy largo, varias líneas, solo espacios) y avisa sin imprimir el valor', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			const badValues = [
				'A'.repeat(MAX_BRAND_NAME_LENGTH + 1),
				'Primera línea\nSegunda línea',
				'   ',
				123
			];
			for (const value of badValues) {
				warn.mockClear();
				const brand = readBrand({ BRAND_NAME: value });
				expect(brand.name).toBe('Underway');
				expect(warn).toHaveBeenCalledTimes(1);
				const logged = warn.mock.calls.flat().join(' ');
				if (typeof value === 'string' && value.trim().length > 0) {
					expect(logged).not.toContain(value.trim());
				}
			}
		} finally {
			warn.mockRestore();
		}
	});

	it('ignora SVG que no empieza con <svg o excede 5 KB y avisa sin imprimir el valor', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			const notSvg = '<script>alert("secreto-marca")</script>';
			const xmlHeader = '<?xml version="1.0"?><svg></svg>';
			const tooLarge = `<svg>${'x'.repeat(MAX_BRAND_SVG_BYTES)}</svg>`;

			for (const value of [notSvg, xmlHeader, tooLarge, '<svgx></svgx>']) {
				warn.mockClear();
				const brand = readBrand({ BRAND_LOGO_SVG: value, BRAND_ICON_SVG: value });
				expect(brand.logoSvg).toBeNull();
				expect(brand.iconSvg).toBe(defaultIconSvg.trim());
				expect(warn).toHaveBeenCalledTimes(2);
				const logged = warn.mock.calls.flat().join(' ');
				expect(logged).not.toContain('secreto-marca');
				expect(logged).not.toContain('<svg');
			}
		} finally {
			warn.mockRestore();
		}
	});

	it('una marca de ejemplo se refleja en barra de página, título del documento y correos (T043)', () => {
		const brand = readBrand({
			BRAND_NAME: 'Taller Sol',
			BRAND_LOGO_SVG: VALID_LOGO,
			BRAND_ICON_SVG: VALID_ICON
		});
		const view = toBrandView(brand);

		// Página: barra superior usa el logo configurado y el nombre como texto alternativo.
		const topBar = renderHtml(TopBar, { brand: view, showSessionNav: true });
		expect(topBar.html).toContain('src="/marca/logo.svg"');
		expect(topBar.html).toContain('alt="Taller Sol"');
		expect(topBar.html).not.toContain('Underway');

		// Título del documento.
		const title = m.page_title({ page: 'Proyecto demo', portal: brand.name });
		expect(title).toBe('Proyecto demo · Taller Sol');

		// Correos (código e invitación) en HTML y texto plano.
		const otp = otpEmail({ code: '482913', brandName: brand.name });
		const invite = inviteEmail({
			project: 'Sitio web',
			client: 'Cliente Sol',
			loginUrl: 'https://avance.tallersol.example/login',
			brandName: brand.name
		});
		for (const content of [otp.text, otp.html, invite.text, invite.html]) {
			expect(content).toContain('Taller Sol');
			expect(content).not.toContain('Underway');
		}
	});
});

describe('readBrand · BRAND_EMAIL_LOGO_PNG (T184)', () => {
	const png = makeTestPng(420, 120);

	function read(value: unknown) {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			const brand = readBrand({ BRAND_EMAIL_LOGO_PNG: value });
			return { brand, warn: warn.mock.calls.flat().join(' '), warnCalls: warn.mock.calls.length };
		} finally {
			warn.mockRestore();
		}
	}

	it('sin configurar o vacío no hay logo de correo y no avisa', () => {
		for (const value of [undefined, '']) {
			const { brand, warnCalls } = read(value);
			expect(brand.emailLogo).toBeNull();
			expect(warnCalls).toBe(0);
		}
	});

	it('acepta un PNG en base64, con espacios o salto de línea al borde, y guarda los bytes exactos', () => {
		const { brand, warnCalls } = read(`  ${toBase64(png)}\n`);
		expect(brand.emailLogo).not.toBeNull();
		expect(Array.from(brand.emailLogo?.png ?? [])).toEqual(Array.from(png));
		expect(brand.emailLogo?.version).toMatch(/^[0-9a-f]{8}$/);
		expect(warnCalls).toBe(0);
	});

	it('calcula el alto con el que se muestra a 140 px de ancho según la proporción real del PNG', () => {
		expect(EMAIL_LOGO_WIDTH).toBe(140);
		expect(read(toBase64(makeTestPng(420, 120))).brand.emailLogo?.height).toBe(40);
		expect(read(toBase64(makeTestPng(280, 140))).brand.emailLogo?.height).toBe(70);
	});

	it('la versión cambia si cambian los bytes', () => {
		const a = read(toBase64(makeTestPng(420, 120))).brand.emailLogo?.version;
		const b = read(toBase64(makeTestPng(420, 118))).brand.emailLogo?.version;
		expect(a).toBeDefined();
		expect(a).not.toBe(b);
	});

	it('acepta un PNG de justo 3 KiB', () => {
		const exact = new Uint8Array(MAX_EMAIL_LOGO_BYTES);
		exact.set(png.subarray(0, 33)); // firma + IHDR; el resto no se decodifica
		expect(read(toBase64(exact)).brand.emailLogo).not.toBeNull();
	});

	it('ignora lo que no es un PNG válido y avisa sin imprimir el valor', () => {
		const secret = 'secreto-marca';
		const notPng = Buffer.from(`GIF89a${secret}`).toString('base64');
		const noIhdr = toBase64(
			Uint8Array.from([...png.subarray(0, 12), ...Buffer.from('XXXX'), ...png.subarray(16)])
		);
		const zeroWidth = toBase64(makeTestPng(0, 10));
		const tooTall = toBase64(makeTestPng(100, 100));
		const tooLarge = toBase64(new Uint8Array(MAX_EMAIL_LOGO_BYTES + 1).fill(7));
		const bigPng = new Uint8Array(MAX_EMAIL_LOGO_BYTES + 1);
		bigPng.set(png.subarray(0, 33));
		const values: unknown[] = [
			notPng,
			'esto no es base64 !!',
			`${toBase64(png)}%`,
			noIhdr,
			zeroWidth,
			tooTall,
			tooLarge,
			toBase64(bigPng),
			'A'.repeat(20_000),
			42,
			{ png: 1 }
		];
		for (const value of values) {
			const { brand, warn, warnCalls } = read(value);
			expect(brand.emailLogo).toBeNull();
			expect(warnCalls).toBe(1);
			expect(warn).toContain('BRAND_EMAIL_LOGO_PNG');
			expect(warn).not.toContain(secret);
			if (typeof value === 'string') expect(warn).not.toContain(value.slice(0, 20));
		}
	});

	it('un valor inválido no afecta al nombre, al logo SVG ni al ícono', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			const brand = readBrand({
				BRAND_NAME: 'Taller Sol',
				BRAND_LOGO_SVG: VALID_LOGO,
				BRAND_EMAIL_LOGO_PNG: 'no-es-png'
			});
			expect(brand.name).toBe('Taller Sol');
			expect(brand.logoSvg).toBe(VALID_LOGO);
			expect(brand.emailLogo).toBeNull();
		} finally {
			warn.mockRestore();
		}
	});

	it('emailLogoFor arma la URL absoluta con la versión y sin barras de más; sin logo da undefined', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			const brand = readBrand({ BRAND_EMAIL_LOGO_PNG: toBase64(png) });
			const logo = emailLogoFor(brand, 'https://avances.astel.mx/');
			expect(logo).toEqual({
				url: `https://avances.astel.mx/marca/logo-correo.png?v=${brand.emailLogo?.version}`,
				height: 40
			});
			expect(emailLogoFor(readBrand({}), 'https://avances.astel.mx')).toBeUndefined();
		} finally {
			warn.mockRestore();
		}
	});

	it('toBrandView no expone nada del logo de correo', () => {
		const brand = readBrand({ BRAND_EMAIL_LOGO_PNG: toBase64(png) });
		expect(toBrandView(brand)).toEqual({ name: 'Underway', hasLogo: false });
	});
});
