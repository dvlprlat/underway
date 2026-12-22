// Plural de «{done} de {total} tareas» según el total (pendiente M19 del handoff de 014): con total 1 dice
// «tarea» / «task»; con otro total, «tareas» / «tasks». Cubre el reporte (con y sin partes por empezar) y
// las dos claves del admin.
import { describe, expect, it } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import ReportShell from '#lib/components/report/ReportShell.svelte';
import { withLocale } from '#lib/i18n/locale.js';
import { m } from '#lib/paraglide/messages.js';
import type { ReportHeader } from '#lib/server/report.js';

const NOW = new Date('2026-12-19T22:20:00Z');

function header(total: number, pendingSpecs: number): ReportHeader {
	return {
		kind: 'ready',
		project: {
			slug: 'demo',
			name: 'Shop',
			clientName: 'Cafe',
			status: 'active',
			closedAt: null,
			projectCount: 1
		},
		progress: { total, done: 0, percent: 0, pendingSpecs },
		lastUpdatedAt: NOW
	};
}

function reportText(locale: 'es' | 'en', total: number, pendingSpecs: number): string {
	return withLocale(locale, () =>
		renderHtml(ReportShell, {
			brand: { name: 'Underway', hasLogo: false },
			header: header(total, pendingSpecs),
			activeTab: 'summary',
			now: NOW
		}).text.replace(/\s+/g, ' ')
	);
}

describe('plural de «tareas» según el total', () => {
	it('reporte sin partes por empezar', () => {
		expect(reportText('es', 1, 0)).toContain('0 de 1 tarea');
		expect(reportText('es', 1, 0)).not.toContain('0 de 1 tareas');
		expect(reportText('es', 2, 0)).toContain('0 de 2 tareas');
		expect(reportText('en', 1, 0)).toContain('0 of 1 task');
		expect(reportText('en', 1, 0)).not.toContain('0 of 1 tasks');
		expect(reportText('en', 2, 0)).toContain('0 of 2 tasks');
	});

	it('reporte con partes por empezar: plural del total y del pendiente por separado', () => {
		expect(reportText('es', 1, 1)).toContain('0 de 1 tarea, sin contar 1 parte por empezar');
		expect(reportText('es', 2, 3)).toContain('0 de 2 tareas, sin contar 3 partes por empezar');
		expect(reportText('en', 1, 3)).toContain('0 of 1 task, not counting 3 parts not started');
		expect(reportText('en', 2, 1)).toContain('0 of 2 tasks, not counting 1 part not started');
	});

	it('claves del admin y de la lista de proyectos', () => {
		const args = (total: number) => ({
			done: '0',
			total: String(total),
			totalCount: total
		});
		withLocale('es', () => {
			expect(m.admin_spec_tasks(args(1))).toBe('0 de 1 tarea');
			expect(m.admin_spec_tasks(args(2))).toBe('0 de 2 tareas');
			expect(m.report_tasks_count(args(1))).toBe('0 de 1 tarea');
			expect(m.admin_summary_progress_heading({ ...args(1), percent: '0' })).toBe(
				'Avance: 0%, 0 de 1 tarea'
			);
			expect(m.admin_summary_progress_heading({ ...args(2), percent: '0' })).toBe(
				'Avance: 0%, 0 de 2 tareas'
			);
		});
		withLocale('en', () => {
			expect(m.admin_spec_tasks(args(1))).toBe('0 of 1 task');
			expect(m.admin_spec_tasks(args(2))).toBe('0 of 2 tasks');
			expect(m.report_tasks_count(args(2))).toBe('0 of 2 tasks');
			expect(m.admin_summary_progress_heading({ ...args(1), percent: '0' })).toBe(
				'Progress: 0%, 0 of 1 task'
			);
			expect(m.admin_summary_progress_heading({ ...args(2), percent: '0' })).toBe(
				'Progress: 0%, 0 of 2 tasks'
			);
		});
	});
});
