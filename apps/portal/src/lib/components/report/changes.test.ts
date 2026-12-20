import { describe, expect, it } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import type { HistoryChangeGroup } from '#lib/server/report.js';
import ChangeList from './ChangeList.svelte';

const NOW = new Date('2026-12-19T18:00:00Z');

describe('ChangeList (T033)', () => {
	it('pinta todos los tipos de cambio de contracts/historial.md en singular y plural', () => {
		const groups: HistoryChangeGroup[] = [
			{
				week: '2026-12-14',
				items: [
					{ kind: 'added', title: 'Nueva A', tasks: null },
					{ kind: 'added', title: 'Nueva B', tasks: 1 },
					{ kind: 'added', title: 'Nueva C', tasks: 5 },
					{ kind: 'removed', title: 'Vieja A', tasks: null },
					{ kind: 'removed', title: 'Vieja B', tasks: 1 },
					{ kind: 'removed', title: 'Vieja C', tasks: 4 },
					{ kind: 'started', title: 'Inicio 1', tasks: 1 },
					{ kind: 'started', title: 'Inicio 2', tasks: 17 },
					{ kind: 'finished', title: 'Fin A', tasks: null },
					{ kind: 'finished', title: 'Fin B', tasks: 1 },
					{ kind: 'finished', title: 'Fin C', tasks: 6 },
					{ kind: 'reopened', title: 'Reabierta' },
					{ kind: 'stopped', title: 'Reiniciada' },
					{ kind: 'more', title: 'Más 1', count: 1 },
					{ kind: 'more', title: 'Más 3', count: 3 },
					{ kind: 'fewer', title: 'Menos 1', count: 1 },
					{ kind: 'fewer', title: 'Menos 2', count: 2 },
					{ kind: 'undone', title: 'Deshecha 1', count: 1 },
					{ kind: 'undone', title: 'Deshecha 4', count: 4 },
					{ kind: 'date', stageName: 'Expediente clínico', from: '2026-12-18', to: '2027-01-15' },
					{ kind: 'date', stageName: 'Reportes', from: '2026-12-20', to: null }
				]
			}
		];

		const { text } = renderHtml(ChangeList, { groups, remainingChanges: 0, now: NOW });
		expect(text).toContain('Semana del 14 de diciembre');
		expect(text).toContain('Nueva A: se agregó al plan');
		expect(text).toContain('Nueva B: se agregó al plan, con 1 tarea');
		expect(text).toContain('Nueva C: se agregó al plan, con 5 tareas');
		expect(text).toContain('Vieja A: se quitó del plan');
		expect(text).toContain('Vieja B: se quitó del plan, tenía 1 tarea');
		expect(text).toContain('Vieja C: se quitó del plan, tenía 4 tareas');
		expect(text).toContain('Inicio 1: empezó, con 1 tarea');
		expect(text).toContain('Inicio 2: empezó, con 17 tareas');
		expect(text).toContain('Fin A: se terminó');
		expect(text).toContain('Fin B: se terminó, con 1 tarea');
		expect(text).toContain('Fin C: se terminó, con 6 tareas');
		expect(text).toContain('Reabierta: volvió a desarrollo');
		expect(text).toContain('Reiniciada: volvió a quedar por empezar');
		expect(text).toContain('Más 1: 1 tarea más');
		expect(text).toContain('Más 3: 3 tareas más');
		expect(text).toContain('Menos 1: 1 tarea menos');
		expect(text).toContain('Menos 2: 2 tareas menos');
		expect(text).toContain('Deshecha 1: 1 tarea terminada menos');
		expect(text).toContain('Deshecha 4: 4 tareas terminadas menos');
		expect(text).toContain('Expediente clínico: la fecha pasó del 18 de diciembre al 15 de enero');
		expect(text).toContain('Reportes: ya no tiene fecha (antes, 20 de diciembre)');
	});

	it('muestra enlace de cambios anteriores en singular y plural y mensaje vacío sin cambios', () => {
		const group: HistoryChangeGroup = {
			week: '2026-12-14',
			items: [{ kind: 'finished', title: 'Cobro', tasks: null }]
		};
		const oneMore = renderHtml(ChangeList, {
			groups: [group],
			remainingChanges: 1,
			allHref: '/p/demo/historial?todo=1',
			now: NOW
		}).html;
		expect(oneMore).toContain('Ver el 1 cambio anterior');
		expect(oneMore).toContain('href="/p/demo/historial?todo=1"');

		const manyMore = renderHtml(ChangeList, {
			groups: [group],
			remainingChanges: 46,
			allHref: '/p/demo-largo/historial?todo=1',
			now: NOW
		}).html;
		expect(manyMore).toContain('Ver los 46 cambios anteriores');

		const empty = renderHtml(ChangeList, { groups: [], remainingChanges: 0, now: NOW }).text;
		expect(empty).toContain('Sin cambios registrados todavía.');
	});
});
