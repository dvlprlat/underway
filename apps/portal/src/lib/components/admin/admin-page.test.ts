// Marco y piezas base de las pantallas de administración (spec 012, T002 y T014).
import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import { m } from '#lib/paraglide/messages.js';
import ActionMessage from './ActionMessage.svelte';
import AdminPage from './AdminPage.svelte';
import ConfirmPanel from './ConfirmPanel.svelte';
import Disclosure from './Disclosure.svelte';
import FieldError from './FieldError.svelte';
import FieldHelp from './FieldHelp.svelte';
import NoticeBanner from './NoticeBanner.svelte';
import ProjectPage from './ProjectPage.svelte';
import TokenReveal from './TokenReveal.svelte';

const brand = { name: 'Underway', hasLogo: false };
const project = { slug: 'tienda', name: 'Tienda en línea', clientName: 'Café Tres Ríos' };
const snippet = (html: string) => createRawSnippet(() => ({ render: () => html }));

describe('AdminPage', () => {
	it('pinta la barra de administración, el título y el contenido', () => {
		const { html, text } = renderHtml(AdminPage, {
			brand,
			section: 'projects',
			title: 'Proyectos',
			eyebrow: snippet('<p>Regreso</p>'),
			actions: snippet('<a href="/admin/nuevo">Nuevo proyecto</a>'),
			children: snippet('<p>Contenido</p>')
		});
		expect(html).toContain('<h1');
		expect(html.match(/<h1/g)).toHaveLength(1);
		expect(html.match(/<main/g)).toHaveLength(1);
		expect(text).toContain(`${m.logout()} Regreso Proyectos Nuevo proyecto Contenido`);
		expect(html).not.toContain('style=');
	});

	it('el título de la pestaña lleva la marca y empieza con Error: tras una falla (R9)', () => {
		const { head } = render(AdminPage, {
			props: { brand, section: 'admins', title: 'Administradores', children: snippet('<p></p>') }
		});
		expect(head).toContain(
			`<title>${m.page_title({ page: 'Administradores', portal: 'Underway' })}</title>`
		);

		const failed = render(AdminPage, {
			props: {
				brand,
				section: 'projects',
				title: 'Nuevo proyecto',
				hasError: true,
				children: snippet('<p></p>')
			}
		});
		expect(failed.head).toContain(
			`<title>Error: ${m.page_title({ page: 'Nuevo proyecto', portal: 'Underway' })}</title>`
		);
	});
});

describe('ProjectPage', () => {
	it('pinta la ruta, «Ver como cliente», las cuatro pestañas y marca la actual', () => {
		const { html, text } = renderHtml(ProjectPage, {
			brand,
			project,
			tab: 'people',
			children: snippet('<p>Contenido de personas</p>')
		});
		expect(text).toContain('Proyectos / Café Tres Ríos');
		expect(text).toContain('Tienda en línea');
		expect(text).toContain(m.admin_view_as_client());
		expect(html).toContain('href="/p/tienda"');
		expect(html).toContain('href="/admin/proyectos/tienda"');
		expect(html).toContain('href="/admin/proyectos/tienda/personas" aria-current="page"');
		expect(html).toContain('href="/admin/proyectos/tienda/repositorio"');
		expect(html).toContain('href="/admin/proyectos/tienda/ajustes"');
		expect(text).toContain('Contenido de personas');
		expect(html).not.toContain('style=');

		const { head } = render(ProjectPage, {
			props: { brand, project, tab: 'people', children: snippet('<p></p>') }
		});
		expect(head).toContain('<title>Tienda en línea, Personas · Underway</title>');

		const failed = render(ProjectPage, {
			props: { brand, project, tab: 'people', hasError: true, children: snippet('<p></p>') }
		});
		expect(failed.head).toContain('<title>Error: Tienda en línea, Personas · Underway</title>');
	});

	it('con confirmación pendiente oculta las pestañas y «Ver como cliente» y pinta ConfirmPanel', () => {
		const confirmation = {
			kind: 'removeMember' as const,
			fields: { email: 'cliente@example.com' },
			title: 'Quitar a cliente@example.com',
			consequence: 'Dejará de ver Tienda en línea desde su siguiente visita.',
			confirmLabel: 'Sí, quitar'
		};
		const { html, text } = renderHtml(ProjectPage, {
			brand,
			project,
			tab: 'people',
			confirm: {
				confirmation,
				action: 'quitarMiembro',
				cancelHref: '/admin/proyectos/tienda/personas'
			},
			children: snippet('<p>No debe verse</p>')
		});
		expect(text).toContain('Quitar a cliente@example.com');
		expect(text).toContain('Sí, quitar');
		expect(text).not.toContain('No debe verse');
		expect(text).not.toContain(m.admin_view_as_client());
		expect(html).not.toContain(m.admin_project_tabs_label());
		expect(html).toContain('href="/admin/proyectos/tienda/personas"');
		expect(html).not.toContain('style=');

		const { head } = render(ProjectPage, {
			props: {
				brand,
				project,
				tab: 'people',
				confirm: {
					confirmation,
					action: 'quitarMiembro',
					cancelHref: '/admin/proyectos/tienda/personas'
				},
				children: snippet('<p></p>')
			}
		});
		expect(head).toContain('<title>Quitar a cliente@example.com · Underway</title>');
	});
});

describe('NoticeBanner', () => {
	it('pinta el aviso con enlace o con acción personalizada, en bg-notice sin style=', () => {
		const withLink = renderHtml(NoticeBanner, {
			title: 'Falta conectar el repo',
			detail: 'Sin él no llega el avance.',
			href: '/admin/proyectos/tienda/repositorio',
			actionLabel: 'Conectar el repo'
		});
		expect(withLink.text).toBe(
			'Falta conectar el repo. Sin él no llega el avance. Conectar el repo'
		);
		expect(withLink.html).toContain('bg-notice');
		expect(withLink.html).toContain('href="/admin/proyectos/tienda/repositorio"');
		expect(withLink.html).not.toContain('style=');

		const withAction = renderHtml(NoticeBanner, {
			title: 'El cliente aún no ha entrado.',
			detail: 'Su invitación es de hace 6 días.',
			action: snippet('<button type="submit" class="button-secondary">Volver a invitar</button>')
		});
		expect(withAction.text).toBe(
			'El cliente aún no ha entrado. Su invitación es de hace 6 días. Volver a invitar'
		);
		expect(withAction.html).not.toContain('..');
		expect(withAction.html).not.toContain('style=');
	});
});

describe('colores de marca en piezas reutilizadas (T014)', () => {
	it('ActionMessage, ConfirmPanel, FieldError, FieldHelp y TokenReveal no usan zinc/red/amber/emerald', () => {
		const oldPalette = /\b(zinc|red|amber|emerald|blue)-\d{2,3}\b/;
		const samples = [
			renderHtml(ActionMessage, {
				result: { action: 'a', ok: true, message: 'Listo' },
				action: 'a'
			}),
			renderHtml(ActionMessage, {
				result: { action: 'a', ok: true, alert: true, message: 'Aviso' },
				action: 'a'
			}),
			renderHtml(ActionMessage, {
				result: { action: 'a', ok: false, message: 'Error' },
				action: 'a'
			}),
			renderHtml(ConfirmPanel, {
				confirmation: {
					kind: 'disconnectRepo',
					fields: {},
					title: 'Desconectar org/repo',
					consequence: 'Dejará de llegar avance nuevo.',
					confirmLabel: 'Sí, desconectar'
				},
				action: 'desconectarRepo',
				cancelHref: '/admin/proyectos/tienda/repositorio'
			}),
			renderHtml(FieldError, { id: 'e', message: 'Falta valor' }),
			renderHtml(FieldHelp, { id: 'h', text: 'Ayuda breve' }),
			renderHtml(TokenReveal, {
				reveal: { token: 'avn_secreto_1234567890', prefix: 'avn_se', otherActive: 1 },
				projectName: 'Tienda en línea'
			})
		];

		for (const sample of samples) {
			expect(sample.html).not.toMatch(oldPalette);
			expect(sample.html).not.toContain('style=');
		}
		expect(samples[0].html).toContain('bg-done-soft');
		expect(samples[1].html).toContain('bg-notice');
		expect(samples[2].html).toContain('bg-danger-soft');
		expect(samples[3].html).toContain('border-danger');
		expect(samples[5].html).toContain('text-muted');
		expect(samples[6].html).toContain('bg-notice');
		expect(samples[6].text).toContain('avn_secreto_1234567890');
		// Inventario fila 20: con cuántas otras llaves vigentes convive
		expect(samples[6].text).toContain(
			m.admin_token_reveal_other_active({ count: 1, countText: '1' })
		);
	});
});

describe('Disclosure', () => {
	it('es un <details> cerrado con su texto, o abierto si se pide', () => {
		const closed = renderHtml(Disclosure, { summary: 'Ver más', children: snippet('<p>a</p>') });
		expect(closed.html).toContain('<details class="disclosure">');
		expect(closed.html).toContain('<summary>Ver más</summary>');
		expect(closed.text).toBe('Ver más a');

		const open = renderHtml(Disclosure, {
			summary: 'Ver más',
			open: true,
			children: snippet('<p>a</p>')
		});
		expect(open.html).toMatch(/<details class="disclosure" open[^>]*>/);
	});
});
