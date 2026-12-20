import { describe, expect, it } from 'vitest';
import { deriveSpecStatus, SPEC_STATUSES } from './status.ts';

const files = (spec: boolean, plan: boolean, tasks: boolean) => ({ spec, plan, tasks });

describe('deriveSpecStatus (§3.3)', () => {
	it('al menos una tarea y alguna pendiente → in_progress', () => {
		expect(deriveSpecStatus(files(true, true, true), 20, 12)).toBe('in_progress');
		expect(deriveSpecStatus(files(true, true, true), 1, 0)).toBe('in_progress');
	});

	it('al menos una tarea y todas hechas → done', () => {
		expect(deriveSpecStatus(files(true, true, true), 20, 20)).toBe('done');
	});

	it('0 tareas con plan.md o tasks.md → planned', () => {
		expect(deriveSpecStatus(files(true, true, false), 0, 0)).toBe('planned');
		expect(deriveSpecStatus(files(true, true, true), 0, 0)).toBe('planned');
	});

	it('tasks.md sin plan.md cuenta como planned con 0 tareas', () => {
		expect(deriveSpecStatus(files(true, false, true), 0, 0)).toBe('planned');
		expect(deriveSpecStatus(files(false, false, true), 3, 1)).toBe('in_progress');
	});

	it('0 tareas sin plan.md ni tasks.md → defining', () => {
		expect(deriveSpecStatus(files(true, false, false), 0, 0)).toBe('defining');
		// Carpeta sin archivos reconocidos (por ejemplo, solo notas).
		expect(deriveSpecStatus(files(false, false, false), 0, 0)).toBe('defining');
	});

	it('nunca deriva not_started, que es "sin fila guardada"', () => {
		expect(SPEC_STATUSES[0]).toBe('not_started');
		expect(SPEC_STATUSES).toEqual(['not_started', 'defining', 'planned', 'in_progress', 'done']);
	});
});
