import { afterEach, describe, expect, it } from 'vitest';
import Logo from '#lib/components/Logo.svelte';
import TopBar from '#lib/components/TopBar.svelte';
import { renderHtml } from '#lib/components/render-html.js';
import { m } from '#lib/paraglide/messages.js';
import { env, resetTestEnv } from '#lib/server/testing/cloudflare-workers.js';
import { load as layoutLoad } from '../../routes/+layout.server.js';

const testEnv = env as unknown as Record<string, unknown>;

afterEach(() => {
	resetTestEnv();
});

describe('+layout.server.ts', () => {
	it('devuelve solo brand: { name, hasLogo } sin exponer sesión ni SVGs crudos', () => {
		const res = layoutLoad({} as Parameters<typeof layoutLoad>[0]);
		expect(res).toEqual({ brand: { name: 'Underway', hasLogo: false } });

		testEnv.BRAND_NAME = 'Avances · Ejemplo';
		testEnv.BRAND_LOGO_SVG = '<svg viewBox="0 0 10 10"></svg>';
		const custom = layoutLoad({} as Parameters<typeof layoutLoad>[0]);
		expect(custom).toEqual({ brand: { name: 'Avances · Ejemplo', hasLogo: true } });
	});
});

describe('Logo', () => {
	it('con logo configurado pinta <img src="/marca/logo.svg" alt={name}>', () => {
		const { html, text } = renderHtml(Logo, {
			brand: { name: 'Avances · Ejemplo', hasLogo: true }
		});
		expect(html).toContain('src="/marca/logo.svg"');
		expect(html).toContain('alt="Avances · Ejemplo"');
		expect(html).not.toContain('/marca/icono.svg');
		expect(text).toBe('');
		expect(html).not.toContain('style=');
	});

	it('sin logo pinta el ícono con alt vacío y el nombre en texto', () => {
		const { html, text } = renderHtml(Logo, {
			brand: { name: 'Underway', hasLogo: false }
		});
		expect(html).toContain('src="/marca/icono.svg"');
		expect(html).toContain('alt=""');
		expect(html).not.toContain('/marca/logo.svg');
		expect(text).toBe('Underway');
		expect(html).not.toContain('style=');
	});
});

describe('TopBar', () => {
	const brand = { name: 'Underway', hasLogo: false };

	it('sin sesión (entrada o error) muestra solo el logo sin barra de navegación', () => {
		const { html, text } = renderHtml(TopBar, { brand });
		expect(html).toContain('href="/"');
		expect(html).not.toContain('<nav');
		expect(html).not.toContain('/logout');
		expect(html).not.toContain('/admin');
		expect(text).toBe('Underway');
		expect(html).not.toContain('style=');
	});

	const fullPrintText = `${m.report_print_short()} ${m.report_print_full_suffix()}`;

	it('para viewer con un proyecto muestra Correos, imprimir y cerrar sesión, sin Tus proyectos ni Administración', () => {
		const { html, text } = renderHtml(TopBar, {
			brand,
			showSessionNav: true,
			printHref: '/p/demo/imprimir'
		});
		expect(html).toContain('href="/correos"');
		expect(html).toContain('href="/p/demo/imprimir"');
		expect(html).toContain('action="/logout"');
		expect(html).toContain('method="POST"');
		expect(text).toContain(m.nav_emails());
		expect(text).toContain(fullPrintText);
		expect(text).toContain(m.logout());
		expect(text).not.toContain(m.report_projects_link());
		expect(text).not.toContain(m.admin_title());
		expect(html).not.toContain('/admin');
	});

	it('marca Correos con aria-current="page" cuando emailsCurrent está activo', () => {
		const { html } = renderHtml(TopBar, {
			brand,
			showSessionNav: true,
			showProjectsLink: true,
			emailsCurrent: true
		});
		expect(html).toContain('href="/correos" aria-current="page"');
	});

	it('para viewer con varios proyectos muestra Tus proyectos pero no Administración', () => {
		const { html, text } = renderHtml(TopBar, {
			brand,
			showSessionNav: true,
			showProjectsLink: true,
			printHref: '/p/demo/imprimir'
		});
		expect(text).toContain(m.report_projects_link());
		expect(text).toContain(fullPrintText);
		expect(text).toContain(m.logout());
		expect(text).not.toContain(m.admin_title());
		expect(html).not.toContain('/admin');
	});

	it('para admin muestra Administración junto al resto de enlaces', () => {
		const { html, text } = renderHtml(TopBar, {
			brand: { name: 'Mi Marca', hasLogo: true },
			showSessionNav: true,
			showProjectsLink: true,
			isAdmin: true,
			printHref: '/p/demo/imprimir'
		});
		expect(html).toContain('src="/marca/logo.svg"');
		expect(html).toContain('href="/admin"');
		expect(html).toContain('href="/p/demo/imprimir"');
		expect(text).toContain(m.report_projects_link());
		expect(text).toContain(m.admin_title());
		expect(text).toContain(fullPrintText);
		expect(text).toContain(m.logout());
	});

	it('en la portada con sesión muestra cerrar sesión (y admin si lo es) sin Imprimir completo', () => {
		const { html, text } = renderHtml(TopBar, {
			brand,
			showSessionNav: true,
			isAdmin: false
		});
		expect(text).toContain(m.logout());
		expect(text).not.toContain(m.report_print_short());
		expect(text).not.toContain(m.report_projects_link());
		expect(html).not.toContain('/imprimir');
	});
});

describe('TopBar de la administración (spec 012)', () => {
	const brand = { name: 'Underway', hasLogo: false };
	const full = {
		brand,
		showSessionNav: true,
		showProjectsLink: true,
		isAdmin: true,
		printHref: '/p/demo/imprimir'
	};

	it('sin adminSection incluye el enlace Correos en la barra de sesión y deja sin cambios la barra sin sesión', () => {
		expect(renderHtml(TopBar, full).html).toMatchInlineSnapshot(
			`"<header class="border-b border-ink bg-ground print:hidden"><div class="mx-auto flex min-h-17 max-w-[1080px] flex-wrap items-center gap-x-4 gap-y-0.5 px-4.5 py-2 sm:gap-x-7 sm:px-7"><a href="/" class="inline-flex min-h-11 items-center text-ink no-underline"><span class="inline-flex items-center gap-2.5"><img src="/marca/icono.svg" alt="" width="32" height="32" class="block h-8 w-8 shrink-0"/> <span class="text-xl font-semibold tracking-tight text-ink">Underway</span></span></a> <nav aria-label="Navegación principal" class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm sm:ml-auto sm:gap-x-6 sm:text-base"><a href="/" class="inline-flex min-h-11 items-center whitespace-nowrap text-ink no-underline hover:underline">Tus proyectos</a> <a href="/admin" class="inline-flex min-h-11 items-center whitespace-nowrap text-ink no-underline hover:underline">Administración</a> <a href="/p/demo/imprimir" class="inline-flex min-h-11 items-center whitespace-nowrap text-ink no-underline hover:underline"><span>Imprimir <span class="hidden sm:inline">completo</span></span></a> <a href="/correos" class="inline-flex min-h-11 items-center whitespace-nowrap text-ink no-underline hover:underline">Correos</a> <form method="POST" action="/logout" class="inline-flex"><button type="submit" class="inline-flex min-h-11 cursor-pointer items-center whitespace-nowrap text-ink hover:underline">Cerrar sesión</button></form></nav></div></header>"`
		);
		expect(renderHtml(TopBar, { brand }).html).toMatchInlineSnapshot(
			`"<header class="border-b border-ink bg-ground print:hidden"><div class="mx-auto flex min-h-17 max-w-[1080px] flex-wrap items-center gap-x-4 gap-y-0.5 px-4.5 py-2 sm:gap-x-7 sm:px-7"><a href="/" class="inline-flex min-h-11 items-center text-ink no-underline"><span class="inline-flex items-center gap-2.5"><img src="/marca/icono.svg" alt="" width="32" height="32" class="block h-8 w-8 shrink-0"/> <span class="text-xl font-semibold tracking-tight text-ink">Underway</span></span></a> </div></header>"`
		);
	});
});

describe('TopBar con adminSection (spec 012)', () => {
	const brand = { name: 'Underway', hasLogo: false };
	const admins = '/admin/administradores';

	it.each([
		['projects', '/admin'],
		['admins', admins]
	] as const)(
		'en %s marca su enlace y muestra Proyectos, Administradores, Correos y Cerrar sesión',
		(section, current) => {
			const { html, text } = renderHtml(TopBar, { brand, adminSection: section });
			expect(text).toBe(
				`Underway ${m.admin_nav_projects()} ${m.admin_nav_admins()} ${m.nav_emails()} ${m.logout()}`
			);
			// Inventario fila 28: el logo lleva a "tus proyectos"
			expect(html).toContain('href="/" class=');
			expect(html).toContain('href="/admin"');
			expect(html).toContain(`href="${admins}"`);
			expect(html).toContain('href="/correos"');
			expect(html.match(/aria-current="page"/g)).toHaveLength(1);
			expect(html).toContain(`href="${current}" aria-current="page"`);
			expect(html).toContain('action="/logout"');
			expect(html).not.toContain('style=');
		}
	);

	it('no mezcla los enlaces del reporte aunque lleguen', () => {
		const { html, text } = renderHtml(TopBar, {
			brand,
			adminSection: 'projects',
			showSessionNav: true,
			showProjectsLink: true,
			isAdmin: true,
			printHref: '/p/demo/imprimir'
		});
		expect(text).not.toContain(m.report_projects_link());
		expect(text).not.toContain(m.admin_title());
		expect(html).not.toContain('/imprimir');
	});
});
