import { describe, expect, it } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import type { PartView, StageView } from '#lib/server/report.js';
import PartRow from './PartRow.svelte';
import PartTasks from './PartTasks.svelte';
import StageRow from './StageRow.svelte';

const NOW = new Date('2026-12-19T18:00:00Z');

function makePart(overrides: Partial<PartView> = {}): PartView {
	return {
		title: 'Parte de ejemplo',
		technical: false,
		status: 'in_progress',
		total: 10,
		done: 5,
		percent: 50,
		tasks: null,
		...overrides
	};
}

describe('PartRow, PartTasks y StageRow (T027)', () => {
	it('pinta los cinco estados de parte siempre con texto y cuadro decorativo', () => {
		const cases: Array<{ status: PartView['status']; label: string; hasPercent: boolean }> = [
			{ status: 'not_started', label: 'Por iniciar', hasPercent: false },
			{ status: 'defining', label: 'En definición', hasPercent: false },
			{ status: 'planned', label: 'Planeado', hasPercent: false },
			{ status: 'in_progress', label: 'En desarrollo', hasPercent: true },
			{ status: 'done', label: 'Terminado', hasPercent: true }
		];
		for (const c of cases) {
			const { html } = renderHtml(PartRow, {
				part: makePart({
					status: c.status,
					done: c.hasPercent ? 4 : 0,
					total: c.hasPercent ? 5 : 0,
					percent: c.hasPercent ? 80 : null
				})
			});
			expect(html).toContain(c.label);
			expect(html).toContain('aria-hidden="true"');
			expect(html).not.toContain('style=');
			if (c.hasPercent) {
				expect(html).toContain('4 de 5');
				expect(html).toContain('80%');
			} else {
				expect(html).not.toContain('%');
			}
		}
	});

	it('muestra la etiqueta Técnico solo cuando technical es true', () => {
		const tech = renderHtml(PartRow, { part: makePart({ technical: true }) }).html;
		expect(tech).toContain('Técnico');
		const normal = renderHtml(PartRow, { part: makePart({ technical: false }) }).html;
		expect(normal).not.toContain('Técnico');
	});

	it('envuelve nombres de 200 caracteres sin cortar ni desbordar', () => {
		const longTitle = 'A'.repeat(200);
		const { html } = renderHtml(PartRow, { part: makePart({ title: longTitle }) });
		expect(html).toContain(longTitle);
		expect(html).toContain('wrap-anywhere');
	});

	it('PartTasks muestra desplegable cerrado con título oculto para lectores de pantalla y estados en texto', () => {
		const { html } = renderHtml(PartTasks, {
			partTitle: 'Carrito de compras',
			tasks: [
				{ text: 'Agregar productos', done: true },
				{ text: 'Calcular envío', done: false }
			]
		});
		expect(html).toContain('<details');
		expect(html).not.toContain(' open');
		expect(html).toContain('Ver las 2 tareas');
		expect(html).toContain('de Carrito de compras');
		expect(html).toContain('Hecha');
		expect(html).toContain('Pendiente');
		expect(html).toContain('Agregar productos');
		expect(html).toContain('Calcular envío');

		const single = renderHtml(PartTasks, {
			partTitle: 'Única',
			tasks: [{ text: 'Una sola tarea', done: true }]
		}).html;
		expect(single).toContain('Ver la tarea');
	});

	it('StageRow cubre etapa abierta/cerrada, Terminada en mes, Terminada sin registro, fecha ajustada, sin fecha y modo impresión', () => {
		const inProgressStage: StageView = {
			name: 'Expediente clínico',
			status: 'in_progress',
			open: true,
			estimatedDate: '2027-01-15',
			dateNotice: { kind: 'adjusted', before: '2026-12-18' },
			finishedAt: null,
			progress: { done: 48, total: 66, percent: 72, pendingSpecs: 0 },
			parts: [
				makePart({
					title: 'Recetas',
					tasks: [{ text: 'Firmar receta', done: false }]
				})
			]
		};
		const openHtml = renderHtml(StageRow, { stage: inProgressStage, now: NOW }).html;
		expect(openHtml).toContain('<details');
		expect(openHtml).toContain('open');
		expect(openHtml).toContain('15 de enero de 2027, antes 18 de diciembre · 1 parte');
		expect(openHtml).toContain('En desarrollo');
		expect(openHtml).toContain('48 de 66');
		expect(openHtml).toContain('72%');
		expect(openHtml).toContain('Firmar receta');

		// Modo impresión: sin <details> y sin lista de tareas
		const printHtml = renderHtml(StageRow, {
			stage: inProgressStage,
			now: NOW,
			printMode: true
		}).html;
		expect(printHtml).not.toContain('<details');
		expect(printHtml).not.toContain('Firmar receta');
		expect(printHtml).toContain('Recetas');

		// Terminada con fecha de cierre (R6) y cerrada por defecto
		const doneWithMonth: StageView = {
			name: 'Arranque',
			status: 'done',
			open: false,
			estimatedDate: null,
			dateNotice: null,
			finishedAt: new Date('2026-06-20T18:00:00Z'),
			progress: { done: 35, total: 35, percent: 100, pendingSpecs: 0 },
			parts: [makePart({ status: 'done', done: 35, total: 35, percent: 100 })]
		};
		const doneHtml = renderHtml(StageRow, { stage: doneWithMonth, now: NOW }).html;
		expect(doneHtml).toContain('Terminada en junio de 2026 · 1 parte');
		expect(doneHtml).toContain('Terminado');
		expect(doneHtml).toContain('100%');
		expect(doneHtml).not.toContain(' open');

		// Terminada sin fecha de cierre
		const doneNoMonth: StageView = { ...doneWithMonth, finishedAt: null };
		expect(renderHtml(StageRow, { stage: doneNoMonth, now: NOW }).html).toContain(
			'Terminada · 1 parte'
		);

		// Sin fecha, antes X
		const removedDate: StageView = {
			name: 'Futura',
			status: 'not_started',
			open: false,
			estimatedDate: null,
			dateNotice: { kind: 'removed', before: '2026-12-05' },
			finishedAt: null,
			progress: { done: 0, total: 0, percent: null, pendingSpecs: 2 },
			parts: [
				makePart({ status: 'not_started', done: 0, total: 0, percent: null }),
				makePart({ status: 'defining', done: 0, total: 0, percent: null })
			]
		};
		const removedHtml = renderHtml(StageRow, { stage: removedDate, now: NOW }).html;
		expect(removedHtml).toContain('Sin fecha, antes 5 de diciembre · 2 partes');
		expect(removedHtml).toContain('Por empezar');
	});
});
