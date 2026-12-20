import { describe, expect, it, vi } from 'vitest';
import TopBar from '#lib/components/TopBar.svelte';
import { renderHtml } from '#lib/components/render-html.js';
import { m } from '#lib/paraglide/messages.js';
import defaultIconSvg from '../brand/icon.svg?raw';
import { inviteEmail, otpEmail } from './email/templates.js';
import {
	DEFAULT_BRAND_NAME,
	MAX_BRAND_NAME_LENGTH,
	MAX_BRAND_SVG_BYTES,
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
