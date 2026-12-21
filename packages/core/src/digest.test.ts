import { describe, expect, it } from 'vitest';
import {
	parseProgressDigest,
	progressDigest,
	type DigestInput,
	type DigestSide
} from './digest.ts';
import type { DayPart, DayStage, DayState } from './history.ts';

function part(
	id: string,
	status: DayPart['status'],
	done: number,
	total: number,
	title = `Parte ${id}`
): DayPart {
	return { id, title, status, done, total };
}

function stage(name: string, parts: DayPart[], date: string | null = null): DayStage {
	return { name, date, parts };
}

function side(stages: DayStage[], status: DigestSide['status'] = 'active'): DigestSide {
	return { state: { stages }, status };
}

function run(
	baseline: DigestSide,
	current: DigestSide,
	opts: {
		closedAt?: Date | null;
		technical?: string[];
		skip?: string[];
	} = {}
) {
	const input: DigestInput = {
		baseline,
		current: { ...current, closedAt: opts.closedAt ?? null },
		technical: new Set(opts.technical ?? []),
		skip: new Set(opts.skip ?? [])
	};
	return progressDigest(input);
}

describe('progressDigest · 21 casos obligatorios (contracts/resumen.md)', () => {
	it('1. una parte in_progress 9/10 → done 10/10 produce parts_finished con 1 parte', () => {
		const base = side([
			stage('Base', [part('001', 'in_progress', 9, 10), part('002', 'in_progress', 1, 10)])
		]);
		const cur = side([
			stage('Base', [part('001', 'done', 10, 10), part('002', 'in_progress', 1, 10)])
		]);
		const digest = run(base, cur);
		expect(digest).toEqual({
			headline: 'parts_finished',
			progress: { before: 50, after: 55, done: 11, total: 20 },
			finishedStages: [],
			finishedParts: [{ id: '001', title: 'Parte 001', technical: false }],
			movedDates: [],
			reopenedParts: [],
			removedParts: [],
			tasksAdded: 0,
			tasksRemoved: 0,
			tasksDone: 1,
			tasksUndone: 0,
			closedAt: null
		});
	});

	it('2. última parte de una etapa termina → stages_finished con sus partes y finishedParts vacío', () => {
		const base = side([
			stage('Base', [part('001', 'done', 5, 5), part('002', 'in_progress', 4, 5)]),
			stage('Tienda', [part('003', 'in_progress', 0, 10)])
		]);
		const cur = side([
			stage('Base', [part('001', 'done', 5, 5), part('002', 'done', 5, 5)]),
			stage('Tienda', [part('003', 'in_progress', 0, 10)])
		]);
		const digest = run(base, cur);
		expect(digest?.headline).toBe('stages_finished');
		expect(digest?.finishedStages).toEqual([
			{
				name: 'Base',
				parts: [
					{ id: '001', title: 'Parte 001', technical: false },
					{ id: '002', title: 'Parte 002', technical: false }
				]
			}
		]);
		expect(digest?.finishedParts).toEqual([]);
	});

	it('3. etapa renombrada, ya terminada en la base → null', () => {
		const base = side([stage('Base', [part('001', 'done', 5, 5), part('002', 'done', 5, 5)])]);
		const cur = side([stage('Cimientos', [part('001', 'done', 5, 5), part('002', 'done', 5, 5)])]);
		expect(run(base, cur)).toBeNull();
	});

	it('4. parte movida a otra etapa ya terminada, sin cambio de estado → null', () => {
		const base = side([
			stage('Etapa 1', [part('001', 'done', 5, 5)]),
			stage('Etapa 2', [part('002', 'done', 5, 5)])
		]);
		const cur = side([
			stage('Etapa 1', []),
			stage('Etapa 2', [part('002', 'done', 5, 5), part('001', 'done', 5, 5)])
		]);
		expect(run(base, cur)).toBeNull();
	});

	it('5. 80 % → 74 % por una parte nueva con 30 tareas, nada termina → percent_dropped, tasksAdded 30', () => {
		// Base: 280/350 = 80 %. Actual: 280/380 = 73.68 % → 73 %; con 300/375 = 80 % → 300/405 = 74.07 % → 74 %.
		const base = side([stage('Base', [part('001', 'in_progress', 300, 375)])]);
		const cur = side([
			stage('Base', [part('001', 'in_progress', 300, 375), part('002', 'in_progress', 0, 30)])
		]);
		const digest = run(base, cur);
		expect(digest?.headline).toBe('percent_dropped');
		expect(digest?.progress).toEqual({ before: 80, after: 74, done: 300, total: 405 });
		expect(digest?.tasksAdded).toBe(30);
	});

	it('6. 62 % → 61 % → null', () => {
		const base = side([stage('Base', [part('001', 'in_progress', 62, 100)])]);
		const cur = side([stage('Base', [part('001', 'in_progress', 62, 101)])]);
		expect(run(base, cur)).toBeNull();
	});

	it('7. 62 % → 58 % (sin correo) → 57 % frente a la misma base → percent_dropped (bajada acumulada de 5)', () => {
		const base = side([stage('Base', [part('001', 'in_progress', 62, 100)])]);
		const day1 = side([stage('Base', [part('001', 'in_progress', 62, 106)])]); // 58 %
		const day2 = side([stage('Base', [part('001', 'in_progress', 62, 108)])]); // 57 %
		expect(run(base, day1)).toBeNull();
		const digest = run(base, day2);
		expect(digest?.headline).toBe('percent_dropped');
		expect(digest?.progress).toEqual({ before: 62, after: 57, done: 62, total: 108 });
		expect(digest?.tasksAdded).toBe(8);
	});

	it('8. termina una parte y el porcentaje baja de 70 % a 64 % → parts_finished, before 70, after 64', () => {
		// Base: 001 (9/10) + 002 (61/90) = 70/100 (70 %)
		// Actual: 001 (10/10, done) + 002 (61/100, in_progress) = 71/110 = 64.54 % → 64 %
		const base = side([
			stage('Base', [part('001', 'in_progress', 9, 10), part('002', 'in_progress', 61, 90)])
		]);
		const cur = side([
			stage('Base', [part('001', 'done', 10, 10), part('002', 'in_progress', 61, 100)])
		]);
		const digest = run(base, cur);
		expect(digest?.headline).toBe('parts_finished');
		expect(digest?.progress).toEqual({ before: 70, after: 64, done: 71, total: 110 });
		expect(digest?.tasksAdded).toBe(10);
	});

	it('9. fecha de etapa 2026-12-20 → 2027-01-10 → dates_moved', () => {
		const base = side([stage('Base', [part('001', 'in_progress', 2, 10)], '2026-12-20')]);
		const cur = side([stage('Base', [part('001', 'in_progress', 2, 10)], '2027-01-10')]);
		const digest = run(base, cur);
		expect(digest?.headline).toBe('dates_moved');
		expect(digest?.movedDates).toEqual([{ stage: 'Base', from: '2026-12-20', to: '2027-01-10' }]);
	});

	it('10. fecha null → 2026-12-20 (primera fecha) → null', () => {
		const base = side([stage('Base', [part('001', 'in_progress', 2, 10)], null)]);
		const cur = side([stage('Base', [part('001', 'in_progress', 2, 10)], '2026-12-20')]);
		expect(run(base, cur)).toBeNull();
	});

	it('11. fecha 2026-12-20 → null → dates_moved con to null', () => {
		const base = side([stage('Base', [part('001', 'in_progress', 2, 10)], '2026-12-20')]);
		const cur = side([stage('Base', [part('001', 'in_progress', 2, 10)], null)]);
		const digest = run(base, cur);
		expect(digest?.headline).toBe('dates_moved');
		expect(digest?.movedDates).toEqual([{ stage: 'Base', from: '2026-12-20', to: null }]);
	});

	it('12. proyecto active → finished → project_finished con closedAt en ISO', () => {
		const closedAt = new Date('2026-12-20T18:30:00.000Z');
		const base = side([stage('Base', [part('001', 'done', 10, 10)])], 'active');
		const cur = side([stage('Base', [part('001', 'done', 10, 10)])], 'finished');
		const digest = run(base, cur, { closedAt });
		expect(digest?.headline).toBe('project_finished');
		expect(digest?.closedAt).toBe('2026-12-20T18:30:00.000Z');
	});

	it('13. finished → finished con cambios → null (FR-012)', () => {
		const base = side([stage('Base', [part('001', 'done', 10, 10)], '2026-12-20')], 'finished');
		const cur = side(
			[stage('Base', [part('001', 'done', 10, 10), part('002', 'done', 5, 5)], '2027-01-10')],
			'finished'
		);
		expect(run(base, cur)).toBeNull();
	});

	it('14. finished → active → project_reopened', () => {
		const base = side([stage('Base', [part('001', 'done', 10, 10)])], 'finished');
		const cur = side([stage('Base', [part('001', 'done', 10, 10)])], 'active');
		const digest = run(base, cur);
		expect(digest?.headline).toBe('project_reopened');
		expect(digest?.closedAt).toBeNull();
	});

	it('15. parte terminada se reabre (+3 tareas), nada más (sin bajada de 5 puntos) → null', () => {
		// Base: 001 (10/10 done) + 002 (70/90) = 80/100 (80 %)
		// Actual: 001 (10/13 in_progress) + 002 (70/90) = 80/103 (77 %, bajada de 3 < 5)
		const base = side([
			stage('Base', [part('001', 'done', 10, 10), part('002', 'in_progress', 70, 90)])
		]);
		const cur = side([
			stage('Base', [part('001', 'in_progress', 10, 13), part('002', 'in_progress', 70, 90)])
		]);
		expect(run(base, cur)).toBeNull();
	});

	it('16. caso 15 junto con otra parte terminada → parts_finished y reopenedParts con added 3', () => {
		const base = side([
			stage('Base', [
				part('001', 'done', 10, 10),
				part('002', 'in_progress', 9, 10),
				part('003', 'in_progress', 61, 80)
			])
		]);
		const cur = side([
			stage('Base', [
				part('001', 'in_progress', 10, 13),
				part('002', 'done', 10, 10),
				part('003', 'in_progress', 61, 80)
			])
		]);
		const digest = run(base, cur);
		expect(digest?.headline).toBe('parts_finished');
		expect(digest?.finishedParts).toEqual([{ id: '002', title: 'Parte 002', technical: false }]);
		expect(digest?.reopenedParts).toEqual([
			{ id: '001', title: 'Parte 001', technical: false, added: 3 }
		]);
		expect(digest?.tasksAdded).toBe(3);
	});

	it('17. parte con tareas pendientes sale del plan y sube % → null; con otra parte terminada, removedParts la lista', () => {
		const base = side([
			stage('Base', [
				part('001', 'in_progress', 5, 10),
				part('002', 'in_progress', 0, 10),
				part('003', 'in_progress', 2, 10)
			])
		]);
		const onlyRemoved = side([
			stage('Base', [part('001', 'in_progress', 5, 10), part('003', 'in_progress', 2, 10)])
		]);
		expect(run(base, onlyRemoved)).toBeNull();

		const removedAndFinished = side([
			stage('Base', [part('001', 'done', 10, 10), part('003', 'in_progress', 2, 10)])
		]);
		const digest = run(base, removedAndFinished);
		expect(digest?.headline).toBe('parts_finished');
		expect(digest?.removedParts).toEqual([
			{ id: '002', title: 'Parte 002', technical: false, total: 10 }
		]);
		expect(digest?.tasksRemoved).toBe(10);
	});

	it('18. parte en skip pasa de not_started 0/0 a done 5/5 → null', () => {
		const base = side([
			stage('Base', [part('001', 'not_started', 0, 0), part('002', 'in_progress', 5, 10)])
		]);
		const cur = side([
			stage('Base', [part('001', 'done', 5, 5), part('002', 'in_progress', 5, 10)])
		]);
		expect(run(base, cur, { skip: ['001'] })).toBeNull();
	});

	it('19. parte técnica termina → parts_finished con technical: true', () => {
		const base = side([
			stage('Base', [part('001', 'in_progress', 4, 5), part('002', 'in_progress', 1, 5)])
		]);
		const cur = side([
			stage('Base', [part('001', 'done', 5, 5), part('002', 'in_progress', 1, 5)])
		]);
		const digest = run(base, cur, { technical: ['001'] });
		expect(digest?.headline).toBe('parts_finished');
		expect(digest?.finishedParts).toEqual([{ id: '001', title: 'Parte 001', technical: true }]);
	});

	it('20. base y actual con 0 tareas contables → null; parte done sin tareas no cuenta como terminada', () => {
		const emptyBase = side([stage('Base', [part('001', 'not_started', 0, 0)])]);
		const emptyCur = side([stage('Base', [part('001', 'defining', 0, 0)])]);
		expect(run(emptyBase, emptyCur)).toBeNull();

		const zeroDoneCur = side([stage('Base', [part('001', 'done', 0, 0)])]);
		expect(run(emptyBase, zeroDoneCur)).toBeNull();
	});

	it('21. 33 partes terminadas frente a una base igual → null', () => {
		const parts: DayPart[] = Array.from({ length: 33 }, (_, i) =>
			part(`0${String(i + 1).padStart(2, '0')}`, 'done', 5, 5)
		);
		const state: DayState = { stages: [stage('Todo', parts)] };
		expect(run({ state, status: 'active' }, { state, status: 'active' })).toBeNull();
	});

	it('prioridad de headline y parseProgressDigest ida y vuelta', () => {
		const base = side([stage('Base', [part('001', 'in_progress', 9, 10)], '2026-12-20')]);
		const cur = side([stage('Base', [part('001', 'done', 10, 10)], '2027-01-10')], 'finished');
		const digest = run(base, cur, { closedAt: new Date('2026-12-20T12:00:00Z') });
		expect(digest?.headline).toBe('project_finished');
		expect(digest?.finishedStages).toHaveLength(1);
		expect(digest?.movedDates).toHaveLength(1);
		expect(parseProgressDigest(JSON.stringify(digest))).toEqual(digest);
		expect(parseProgressDigest('{malo')).toBeNull();
	});

	it('T2-1: tasksUndone cuenta tareas desmarcadas por parte presente en ambos lados y omite las de skip', () => {
		const base = side([
			stage('Base', [
				part('001', 'in_progress', 5, 10),
				part('002', 'in_progress', 4, 10),
				part('003', 'in_progress', 3, 5)
			])
		]);
		const cur = side([
			stage('Base', [
				part('001', 'in_progress', 3, 12),
				part('002', 'in_progress', 5, 10),
				part('003', 'in_progress', 0, 5)
			])
		]);
		const digest = run(base, cur, { skip: ['003'] });
		expect(digest).not.toBeNull();
		expect(digest?.headline).toBe('percent_dropped');
		expect(digest?.tasksUndone).toBe(2);
		expect(digest?.tasksDone).toBe(1);
		expect(digest?.tasksAdded).toBe(2);
	});

	it('T2-5 (P1-7b): tasksAdded cuenta solo tareas de partes in_progress/done ahora y cuenta al empezar una parte pendiente', () => {
		// Escenario A: +2 en una parte en curso (baja de 80 % a 72 % -> 16/20 a 16/22) y una nueva parte
		// `not_started` con 30 tareas -> tasksAdded es 2 (no 32).
		const baseA = side([stage('Base', [part('001', 'in_progress', 16, 20)])]);
		const curA = side([
			stage('Base', [part('001', 'in_progress', 16, 22), part('002', 'not_started', 0, 30)])
		]);
		const digestA = run(baseA, curA);
		expect(digestA?.headline).toBe('percent_dropped');
		expect(digestA?.progress).toEqual({ before: 80, after: 72, done: 16, total: 22 });
		expect(digestA?.tasksAdded).toBe(2);

		// Escenario B: una parte `not_started` que ya tenía 30 tareas en la base pasa a `in_progress`
		// y entra al denominador (300/375 = 80 % -> 300/405 = 74 %) -> tasksAdded es 30.
		const baseB = side([
			stage('Base', [part('001', 'in_progress', 300, 375), part('002', 'not_started', 0, 30)])
		]);
		const curB = side([
			stage('Base', [part('001', 'in_progress', 300, 375), part('002', 'in_progress', 0, 30)])
		]);
		const digestB = run(baseB, curB);
		expect(digestB?.headline).toBe('percent_dropped');
		expect(digestB?.progress).toEqual({ before: 80, after: 74, done: 300, total: 405 });
		expect(digestB?.tasksAdded).toBe(30);
	});
});
