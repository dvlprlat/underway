import { describe, expect, it } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import type { PendingItemView, WorkingPartView } from '#lib/server/report.js';
import PendingList from './PendingList.svelte';
import SummaryFacts from './SummaryFacts.svelte';
import WorkingList from './WorkingList.svelte';

const NOW = new Date('2026-12-19T18:00:00Z');

describe('SummaryFacts', () => {
	it('pinta próxima fecha, últimos 7 días y alcance con cambios en ambos sentidos', () => {
		const { html, text } = renderHtml(SummaryFacts, {
			nextDate: { kind: 'date', stageName: 'Base del sitio', date: '2026-12-20', overdue: false },
			recent: {
				kind: 'ready',
				since: '2026-12-12',
				partial: false,
				finished: 6,
				unfinished: 0,
				tasksMore: 4,
				tasksFewer: 2
			},
			now: NOW
		});
		expect(text).toContain('Próxima fecha Base del sitio, 20 de diciembre');
		expect(text).toContain('Últimos 7 días 6 tareas terminadas');
		expect(text).toContain('Alcance, últimos 7 días 4 tareas más y 2 menos');
		expect(html).not.toContain('style=');
	});

	it('cubre fecha pasada sin color de alarma, historia corta, terminadas menos y sin cambios', () => {
		const { html, text } = renderHtml(SummaryFacts, {
			nextDate: { kind: 'date', stageName: 'Base del sitio', date: '2026-12-05', overdue: true },
			recent: {
				kind: 'ready',
				since: '2026-12-17',
				partial: true,
				finished: 0,
				unfinished: 1,
				tasksMore: 0,
				tasksFewer: 0
			},
			now: NOW
		});
		expect(text).toContain('Base del sitio, 5 de diciembre (ya pasó)');
		expect(html).not.toContain('text-danger');
		expect(text).toContain('Desde el 17 de diciembre Ninguna tarea terminada y 1 terminada menos');
		expect(text).toContain('Alcance, desde el 17 de diciembre Sin cambios');
	});

	it('cubre sin fechas, todas terminadas y sin registro', () => {
		const a = renderHtml(SummaryFacts, {
			nextDate: { kind: 'unscheduled' },
			recent: { kind: 'none' },
			now: NOW
		});
		expect(a.text).toContain('Por definir');
		expect(a.text).toContain('Sin registro todavía');

		const b = renderHtml(SummaryFacts, {
			nextDate: { kind: 'all_done' },
			recent: {
				kind: 'ready',
				since: '2026-12-12',
				partial: false,
				finished: 1,
				unfinished: 0,
				tasksMore: 17,
				tasksFewer: 0
			},
			now: NOW
		});
		expect(b.text).toContain('Todas las etapas están terminadas');
		expect(b.text).toContain('1 tarea terminada');
		expect(b.text).toContain('17 tareas más');
	});
});

function makePending(n: number): PendingItemView[] {
	return Array.from({ length: n }, (_, i) => ({
		what: `Pendiente ${i + 1}`,
		since: '2026-11-28'
	}));
}

function makeWorking(n: number): WorkingPartView[] {
	return Array.from({ length: n }, (_, i) => ({
		title: `Parte ${i + 1}`,
		stageName: 'Etapa A',
		done: 3,
		total: 10,
		percent: 30
	}));
}

describe('PendingList (0, 5 y 8 elementos)', () => {
	it('con 0 elementos no pinta la sección', () => {
		const { html, text } = renderHtml(PendingList, { items: [], now: NOW });
		expect(text).toBe('');
		expect(html).not.toContain('<section');
	});

	it('con 5 elementos muestra todos sin desplegable', () => {
		const { html, text } = renderHtml(PendingList, { items: makePending(5), now: NOW });
		expect(text).toContain('Pendiente de tu parte');
		expect(text).toContain('Pendiente 5');
		expect(text).toContain('desde el 28 de noviembre');
		expect(html).not.toContain('<details');
	});

	it('con 8 elementos muestra 5 y un <details> con los 3 restantes; con showAll muestra los 8 sin <details>', () => {
		const capped = renderHtml(PendingList, { items: makePending(8), now: NOW });
		expect(capped.html).toContain('<details');
		expect(capped.text).toContain('Ver los 3 restantes');
		expect(capped.text).toContain('Pendiente 8');
		expect(capped.html).not.toContain('style=');

		const all = renderHtml(PendingList, { items: makePending(8), now: NOW, showAll: true });
		expect(all.html).not.toContain('<details');
		expect(all.text).toContain('Pendiente 8');
	});
});

describe('WorkingList (0, 5 y 8 elementos)', () => {
	it('con 0 elementos muestra la frase vacía', () => {
		const { text } = renderHtml(WorkingList, { items: [] });
		expect(text).toContain('En qué estamos trabajando');
		expect(text).toContain('Ninguna parte está en desarrollo por ahora.');
	});

	it('con 5 elementos muestra todos sin enlace "Ver las…"', () => {
		const { html, text } = renderHtml(WorkingList, {
			items: makeWorking(5),
			stagesHref: '/p/demo/etapas'
		});
		expect(text).toContain('Parte 5');
		expect(text).toContain('3 de 10');
		expect(html).not.toContain('href="/p/demo/etapas"');
		expect(html).not.toContain('style=');
	});

	it('con 8 elementos muestra 5 y enlaza a Etapas; con showAll muestra los 8', () => {
		const capped = renderHtml(WorkingList, {
			items: makeWorking(8),
			stagesHref: '/p/demo/etapas'
		});
		expect(capped.text).toContain('Parte 5');
		expect(capped.text).not.toContain('Parte 6');
		expect(capped.text).toContain('Ver las 8 partes en desarrollo');
		expect(capped.html).toContain('href="/p/demo/etapas"');

		const all = renderHtml(WorkingList, {
			items: makeWorking(8),
			stagesHref: '/p/demo/etapas',
			showAll: true
		});
		expect(all.text).toContain('Parte 8');
		expect(all.html).not.toContain('href="/p/demo/etapas"');
	});
});
