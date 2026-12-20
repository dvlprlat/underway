import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readSpec } from './spec-reading.ts';

const fixture = readFileSync(new URL('./fixtures/spec-kit-tasks.md', import.meta.url), 'utf8');

describe('readSpec', () => {
	it('combina parser, limpieza y estado sobre el fixture real', () => {
		const reading = readSpec({
			id: '001-base',
			specMd: '# Spec',
			planMd: '# Plan',
			tasksMd: fixture
		});
		expect(reading.id).toBe('001-base');
		expect(reading.files).toEqual({ spec: true, plan: true, tasks: true });
		expect(reading.tasks).toEqual({ total: 25, done: 17 });
		expect(reading.items).toHaveLength(25);
		expect(reading.status).toBe('in_progress');
		expect(reading.items[0]!.phase).toBe('Phase 1: Setup (Shared Infrastructure)');
	});

	it('recorta la línea real de 1050 caracteres a 500', () => {
		const reading = readSpec({ id: 'x', specMd: '', tasksMd: fixture });
		const long = reading.items.filter((i) => i.text.length === 500);
		expect(long).toHaveLength(2); // T020 (1050) y T024 (676)
		expect(long.every((i) => i.text.endsWith('…'))).toBe(true);
		expect(reading.items.every((i) => i.text.length <= 500)).toBe(true);
	});

	it('recorta una fase de más de 300 caracteres', () => {
		const reading = readSpec({ id: 'x', tasksMd: `## ${'f'.repeat(350)}\n- [x] T001 Hecha` });
		expect(reading.items[0]!.phase).toHaveLength(300);
		expect(reading.status).toBe('done');
	});

	it('quickstart §4: 2 tareas, 1 hecha, textos limpios', () => {
		const reading = readSpec({
			id: '001-setup',
			specMd: '# Spec\n',
			tasksMd: '## Phase 1\n- [x] T001 Crear base en src/db.ts\n- [ ] T002 [P] Configurar CI\n'
		});
		expect(reading.items).toEqual([
			{ text: 'Crear base', done: true, phase: 'Phase 1' },
			{ text: 'Configurar CI', done: false, phase: 'Phase 1' }
		]);
		expect(reading.tasks).toEqual({ total: 2, done: 1 });
	});

	it('solo spec.md → defining; tasks.md vacío → planned; nada → defining', () => {
		expect(readSpec({ id: 'a', specMd: '# Spec' }).status).toBe('defining');
		expect(readSpec({ id: 'a', specMd: '# Spec', tasksMd: '' }).status).toBe('planned');
		expect(readSpec({ id: 'a', specMd: null, planMd: null, tasksMd: null })).toEqual({
			id: 'a',
			files: { spec: false, plan: false, tasks: false },
			tasks: { total: 0, done: 0 },
			items: [],
			status: 'defining'
		});
	});
});
