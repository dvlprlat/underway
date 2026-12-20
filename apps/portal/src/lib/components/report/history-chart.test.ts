import { addDays } from '@avances/core';
import { describe, expect, it } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import type { HistoryDropView, HistoryWeekPoint } from '#lib/server/report.js';
import DropList from './DropList.svelte';
import WeekChart from './WeekChart.svelte';
import WeekTable from './WeekTable.svelte';

const NOW = new Date('2026-12-19T18:00:00Z');

function makeWeeks(percents: Array<number | null>, startMonday = '2026-09-21'): HistoryWeekPoint[] {
	let dropCounter = 0;
	return percents.map((percent, i) => {
		const prev = i > 0 ? percents[i - 1] : null;
		const dropped = percent !== null && prev !== null && percent < prev;
		const dropNumber = dropped ? ++dropCounter : null;
		return {
			week: addDays(startMonday, i * 7),
			percent,
			done: percent ?? 0,
			total: percent !== null ? 100 : 0,
			dropNumber
		};
	});
}

describe('WeekChart, DropList y WeekTable (T032)', () => {
	it('WeekChart renderiza dos tamaños (1024 y 324), marcas numeradas y resumen aria para 2, 13 y 60 semanas', () => {
		// 2 semanas
		const two = makeWeeks([40, 55], '2026-12-07');
		const html2 = renderHtml(WeekChart, { weeks: two, now: NOW }).html;
		expect(html2).toContain('viewBox="0 0 1024 220"');
		expect(html2).toContain('viewBox="0 0 324 210"');
		expect(html2).toContain(
			'aria-label="Avance por semana, del 7 de diciembre al 14 de diciembre: de 40% a 55%"'
		);
		expect(html2).not.toContain('style=');

		// 13 semanas con 3 bajadas
		const thirteen = makeWeeks([96, 100, 71, 74, 77, 80, 83, 86, 78, 82, 84, 86, 84]);
		const html13 = renderHtml(WeekChart, { weeks: thirteen, now: NOW }).html;
		expect(html13).toContain('21 sep');
		expect(html13).toContain('14 dic');
		// 3 círculos de bajada en cada SVG (6 en total)
		expect(html13.match(/<circle /g)).toHaveLength(6);
		expect(html13).toContain('>1</text>');
		expect(html13).toContain('>2</text>');
		expect(html13).toContain('>3</text>');

		// 60 semanas: sin empalmar etiquetas (a lo más 7 en escritorio + 4 en móvil)
		const sixty = makeWeeks(
			Array.from({ length: 60 }, (_, i) => Math.min(100, i * 2)),
			'2025-10-27'
		);
		const html60 = renderHtml(WeekChart, { weeks: sixty, now: NOW }).html;
		expect(html60).toContain('viewBox="0 0 1024 220"');
		expect(html60).toContain('viewBox="0 0 324 210"');
		// 3 etiquetas del eje Y (0%, 50%, 100%) + 7 del eje X = 10 en escritorio; 3 + 4 = 7 en móvil -> 17 <text>
		expect(html60.match(/<text /g)).toHaveLength(17);
	});

	it('WeekChart etiqueta una de cada N semanas desde la última', () => {
		const five = makeWeeks([0, 14, 25, 37, 55], '2026-11-16');
		const { html } = renderHtml(WeekChart, { weeks: five, now: NOW });
		const mobile = html.slice(html.indexOf('viewBox="0 0 324 210"'));
		const labels = [...mobile.matchAll(/>\s*(\d+ [a-z]{3})\s*<\/text>/g)].map((match) => match[1]);
		expect(labels).toEqual(['16 nov', '30 nov', '14 dic']);
	});

	it('WeekChart maneja semanas sin porcentaje (percent: null) partiendo segmentos y punto aislado', () => {
		const withNulls = makeWeeks([null, 30, null, 45, 60], '2026-11-16');
		const { html } = renderHtml(WeekChart, { weeks: withNulls, now: NOW });
		// Un segmento de 2 puntos (45, 60) en cada SVG = 2 polylines
		expect(html.match(/<polyline /g)).toHaveLength(2);
		// Un punto aislado (30) en cada SVG = 2 circles
		expect(html.match(/<circle /g)).toHaveLength(2);
		expect(html).toContain(
			'aria-label="Avance por semana, del 16 de noviembre al 14 de diciembre"'
		);
	});

	it('DropList cubre los tres tipos de origen de tareas más, terminadas menos y oculta sección sin bajadas', () => {
		expect(renderHtml(DropList, { drops: [], now: NOW }).html.trim()).toBe('');

		const drops: HistoryDropView[] = [
			{
				number: 1,
				week: '2026-10-05',
				fromPercent: 100,
				toPercent: 71,
				causes: {
					more: { kind: 'stage_started', stageName: 'Expediente clínico', tasks: 66 },
					unfinished: 0
				}
			},
			{
				number: 2,
				week: '2026-12-14',
				fromPercent: 86,
				toPercent: 84,
				causes: {
					more: { kind: 'stage_more', stageName: 'Cobros y facturas', tasks: 1 },
					unfinished: 2
				}
			},
			{
				number: 3,
				week: '2026-12-07',
				fromPercent: 80,
				toPercent: 70,
				causes: {
					more: { kind: 'multiple_more', tasks: 12, parts: 3 },
					unfinished: 0
				}
			}
		];
		const { text } = renderHtml(DropList, { drops, now: NOW });
		expect(text).toContain('Por qué bajó');
		expect(text).toContain(
			'Semana del 5 de octubre: bajó de 100% a 71%. Empezó Expediente clínico, con 66 tareas.'
		);
		expect(text).toContain(
			'Semana del 14 de diciembre: bajó de 86% a 84%. Cobros y facturas: 1 tarea más. 2 tareas terminadas menos.'
		);
		expect(text).toContain(
			'Semana del 7 de diciembre: bajó de 80% a 70%. 12 tareas más en 3 partes.'
		);
	});

	it('WeekTable se pliega en details por defecto, se abre en printMode y muestra Sin tareas cuando percent es null', () => {
		const weeks = makeWeeks([null, 55], '2026-12-07');
		const normal = renderHtml(WeekTable, { weeks, now: NOW }).html;
		expect(normal).toContain('<details');
		expect(normal).toContain('Ver los datos en una tabla');
		expect(normal).toContain('Sin tareas');
		expect(normal).toContain('55%');

		const printed = renderHtml(WeekTable, { weeks, now: NOW, printMode: true }).html;
		expect(printed).not.toContain('<details');
		expect(printed).toContain('<table');
		expect(printed).toContain('55%');
	});
});
