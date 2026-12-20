import { describe, expect, it } from 'vitest';
import { escapeHtml, inviteEmail, otpEmail } from './templates.js';

describe('otpEmail', () => {
	const email = otpEmail({ code: '048213' });

	it('tiene el asunto con el código', () => {
		expect(email.subject).toBe('Tu código de acceso: 048213');
	});

	it('lleva el código, la vigencia de 10 minutos, el nombre del portal y la línea de "no lo pediste" en texto y en HTML', () => {
		for (const body of [email.text, email.html]) {
			expect(body).toContain('048213');
			expect(body).toContain('10 minutos');
			expect(body).toContain('Underway');
			expect(body).toContain('Si no pediste este código');
		}
	});

	it('usa tablas sin imágenes y pone el código en un solo elemento de texto limpio (research R11)', () => {
		expect(email.html.startsWith('<!doctype html>')).toBe(true);
		expect(email.html).toContain('<meta name="color-scheme" content="light">');
		expect(email.html).toContain('<table role="presentation"');
		expect(email.html).toContain('bgcolor="#F3F1F5"');
		expect(email.html).toContain('bgcolor="#FFFEFB"');
		expect(email.html).not.toMatch(/<(img|svg)\b/i);
		expect(email.html).toMatch(/font-size:\s*36px[^>]*>048213<\/p>/);
	});

	it('usa el nombre de marca configurado y escapa código y marca en HTML', () => {
		const custom = otpEmail({ code: '<b>123456</b>', brandName: 'Estudio <Uno> & Dos' });
		expect(custom.text).toContain('Estudio <Uno> & Dos');
		expect(custom.html).toContain('Estudio &lt;Uno&gt; &amp; Dos');
		expect(custom.html).not.toContain('Estudio <Uno>');
		expect(custom.html).toContain('&lt;b&gt;123456&lt;/b&gt;');
		expect(custom.html).not.toContain('<b>123456</b>');
	});
});

describe('inviteEmail', () => {
	const email = inviteEmail({
		project: 'Tienda en línea',
		client: 'Cliente X',
		loginUrl: 'https://avances.astel.mx/login'
	});

	it('tiene el asunto con el nombre del proyecto', () => {
		expect(email.subject).toBe('Te invitaron a ver el avance de Tienda en línea');
	});

	it('lleva proyecto, cliente, enlace a /login y la explicación del código, en texto y en HTML', () => {
		for (const body of [email.text, email.html]) {
			expect(body).toContain('Tienda en línea');
			expect(body).toContain('Cliente X');
			expect(body).toContain('https://avances.astel.mx/login');
			expect(body).toContain('código de un solo uso');
			expect(body).toContain('Underway');
		}
		expect(email.html).toContain('href="https://avances.astel.mx/login"');
	});

	it('usa tablas, botón en celda con bgcolor y cero imágenes (research R11)', () => {
		expect(email.html).toContain('<table role="presentation"');
		expect(email.html).toContain('bgcolor="#5B2FD1"');
		expect(email.html).not.toMatch(/<(img|svg)\b/i);
	});

	it('no lleva ningún código de 6 dígitos ni otro enlace', () => {
		expect(email.text).not.toMatch(/\b\d{6}\b/);
		expect(email.html.replace(/<[^>]+>/g, ' ')).not.toMatch(/\b\d{6}\b/);
		const links = [...email.html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
		expect(new Set(links)).toEqual(new Set(['https://avances.astel.mx/login']));
	});

	it('escapa HTML en proyecto, cliente, marca y loginUrl', () => {
		const hostile = inviteEmail({
			project: '<script>alert(1)</script>',
			client: '"><img src=x onerror=alert(1)>',
			loginUrl: 'https://avances.astel.mx/login?next="><script>x</script>',
			brandName: 'Marca & <Co>'
		});
		expect(hostile.html).not.toContain('<script>');
		expect(hostile.html).not.toContain('<img');
		expect(hostile.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
		expect(hostile.html).toContain('&quot;&gt;&lt;img src=x onerror=alert(1)&gt;');
		expect(hostile.html).toContain('Marca &amp; &lt;Co&gt;');
		expect(hostile.html).toContain(
			'href="https://avances.astel.mx/login?next=&quot;&gt;&lt;script&gt;x&lt;/script&gt;"'
		);
		// El texto plano no se escapa: lo muestra el cliente de correo tal cual.
		expect(hostile.text).toContain('<script>alert(1)</script>');
	});
});

describe('escapeHtml', () => {
	it('escapa los cinco caracteres especiales', () => {
		expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe(
			'&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;'
		);
	});
});
