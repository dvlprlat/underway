import { describe, expect, it } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import type { ReportHeader } from '#lib/server/report.js';
import ReportShell from './ReportShell.svelte';

const BRAND = { name: 'Underway', hasLogo: false };
const NOW = new Date('2026-12-19T22:20:00Z'); // 16:20 hora de México

function readyHeader(
	overrides: Partial<Extract<ReportHeader, { kind: 'ready' }>> = {}
): ReportHeader {
	return {
		kind: 'ready',
		project: {
			slug: 'demo',
			name: 'Tienda en línea',
			clientName: 'Café Tres Ríos',
			status: 'active',
			closedAt: null,
			projectCount: 1
		},
		progress: { total: 29, done: 16, percent: 55, pendingSpecs: 3 },
		lastUpdatedAt: NOW,
		...overrides
	};
}

describe('ReportShell', () => {
	it('pinta porcentaje, conteo con partes por empezar en plural, fecha y tres pestañas sin role="tab"', () => {
		const { html, text } = renderHtml(ReportShell, {
			brand: BRAND,
			header: readyHeader(),
			activeTab: 'summary',
			now: NOW
		});

		expect(text).toContain('Tienda en línea');
		expect(text).toContain('Café Tres Ríos. Actualizado el 19 de diciembre, 16:20');
		expect(text).toContain('55%');
		expect(text).toContain('16 de 29 tareas, sin contar 3 partes por empezar');
		expect(text).toContain('Resumen');
		expect(text).toContain('Etapas');
		expect(text).toContain('Historial');
		expect(text).toContain(
			'El porcentaje cuenta las tareas terminadas de las partes en desarrollo o terminadas.'
		);
		expect(html).toContain('report-header-sticky');
		expect(html).toContain('aria-current="page"');
		expect(html).toContain('href="/p/demo/imprimir"');
		expect(html).not.toContain('role="tab"');
		expect(html).not.toContain('style=');
	});

	it('usa singular para 1 parte por empezar y omite la frase cuando no hay partes por empezar', () => {
		const one = renderHtml(ReportShell, {
			brand: BRAND,
			header: readyHeader({ progress: { total: 10, done: 4, percent: 40, pendingSpecs: 1 } }),
			now: NOW
		});
		expect(one.text).toContain('4 de 10 tareas, sin contar 1 parte por empezar');

		const none = renderHtml(ReportShell, {
			brand: BRAND,
			header: readyHeader({ progress: { total: 10, done: 10, percent: 100, pendingSpecs: 0 } }),
			now: NOW
		});
		expect(none.text).toContain('10 de 10 tareas');
		expect(none.text).not.toContain('sin contar');
	});

	it('sin tareas que cuenten muestra "Sin tareas planeadas todavía" sin porcentaje ni barra', () => {
		const { html, text } = renderHtml(ReportShell, {
			brand: BRAND,
			header: readyHeader({ progress: { total: 0, done: 0, percent: null, pendingSpecs: 4 } }),
			now: NOW
		});
		expect(text).toContain('Sin tareas planeadas todavía');
		expect(text).not.toContain('%');
		expect(html).not.toContain('viewBox="0 0 100 10"');
	});

	it('en un proyecto terminado muestra "Terminado el {fecha}" y en uno sin avance oculta pestañas', () => {
		const finished = renderHtml(ReportShell, {
			brand: BRAND,
			header: readyHeader({
				project: {
					slug: 'cerrado',
					name: 'Cerrado',
					clientName: 'Cliente X',
					status: 'finished',
					closedAt: new Date('2026-11-30T18:00:00Z'),
					projectCount: 2
				}
			}),
			now: NOW
		});
		expect(finished.text).toContain('Cliente X. Terminado el 30 de noviembre de 2026');
		expect(finished.text).toContain('Tus proyectos');

		const empty = renderHtml(ReportShell, {
			brand: BRAND,
			header: {
				kind: 'empty',
				project: {
					slug: 'vacio',
					name: 'Sin avance',
					clientName: 'Cliente Y',
					status: 'active',
					closedAt: null,
					projectCount: 1
				}
			},
			now: NOW
		});
		expect(empty.text).toContain('Todavía no hay avance publicado');
		expect(empty.text).not.toContain('Resumen');
		expect(empty.html).not.toContain('/imprimir');
	});
});
