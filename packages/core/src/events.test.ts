import { describe, expect, it } from 'vitest';
import { avancesConfigSchema, type AvancesConfig } from './config.ts';
import { diffSpec, diffStageDates, projectStatusChange } from './events.ts';

const config = (estado: 'activo' | 'terminado', dates: Record<string, string | undefined>) =>
	avancesConfigSchema.parse({
		proyecto: 'demo',
		estado,
		etapas: Object.entries(dates).map(([nombre, fecha], i) => ({
			nombre,
			...(fecha ? { fecha_estimada: fecha } : {}),
			specs: [{ id: `00${i}-x`, titulo: 'X' }]
		}))
	});

describe('diffSpec', () => {
	it('10 → 12 tareas: tasks_added de 10 a 12, sin cambio de estado', () => {
		expect(
			diffSpec(
				{ id: 'a', status: 'in_progress', total: 10 },
				{ id: 'a', status: 'in_progress', total: 12 }
			)
		).toEqual([
			{ type: 'tasks_added', specId: 'a', stageName: null, detail: { from: 10, to: 12 } }
		]);
	});

	it('0 → 15 (planned → in_progress) y sin fila → 15: solo status_changed (T22)', () => {
		expect(
			diffSpec(
				{ id: 'a', status: 'planned', total: 0 },
				{ id: 'a', status: 'in_progress', total: 15 }
			)
		).toEqual([
			{
				type: 'status_changed',
				specId: 'a',
				stageName: null,
				detail: { from: 'planned', to: 'in_progress' }
			}
		]);
		expect(diffSpec(null, { id: 'a', status: 'in_progress', total: 15 })).toEqual([
			{
				type: 'status_changed',
				specId: 'a',
				stageName: null,
				detail: { from: 'not_started', to: 'in_progress' }
			}
		]);
	});

	it('10 → 8: tasks_removed', () => {
		expect(
			diffSpec(
				{ id: 'a', status: 'in_progress', total: 10 },
				{ id: 'a', status: 'in_progress', total: 8 }
			)
		).toEqual([
			{ type: 'tasks_removed', specId: 'a', stageName: null, detail: { from: 10, to: 8 } }
		]);
	});

	it('dos eventos en el mismo envío: tasks_* antes que status_changed', () => {
		expect(
			diffSpec(
				{ id: 'a', status: 'done', total: 10 },
				{ id: 'a', status: 'in_progress', total: 12 }
			).map((e) => e.type)
		).toEqual(['tasks_added', 'status_changed']);
	});

	it('sin cambios no hay eventos', () => {
		expect(
			diffSpec({ id: 'a', status: 'done', total: 3 }, { id: 'a', status: 'done', total: 3 })
		).toEqual([]);
	});
});

describe('diffStageDates (T42)', () => {
	it('X → Y y X → sin fecha generan date_changed; sin fecha → X no', () => {
		const prev = config('activo', { A: '2026-12-20', B: '2026-12-20', C: undefined });
		const next = config('activo', { A: '2027-01-10', B: undefined, C: '2027-02-01' });
		expect(diffStageDates(prev, next)).toEqual([
			{
				type: 'date_changed',
				specId: null,
				stageName: 'A',
				detail: { from: '2026-12-20', to: '2027-01-10' }
			},
			{
				type: 'date_changed',
				specId: null,
				stageName: 'B',
				detail: { from: '2026-12-20', to: null }
			}
		]);
	});

	it('primera config: sin eventos de fecha', () => {
		expect(diffStageDates(null, config('activo', { A: '2026-12-20' }))).toEqual([]);
	});

	it('etapa nueva o renombrada no genera evento; misma fecha tampoco', () => {
		const prev = config('activo', { A: '2026-12-20', Viejo: '2026-12-20' });
		const next = config('activo', { A: '2026-12-20', Nuevo: '2027-01-01' });
		expect(diffStageDates(prev, next)).toEqual([]);
	});
});

describe('projectStatusChange (T41)', () => {
	const activo: AvancesConfig = config('activo', { A: undefined });
	const terminado: AvancesConfig = config('terminado', { A: undefined });

	it('activo → terminado cierra; terminado → activo reabre', () => {
		expect(projectStatusChange(activo, terminado)).toBe('finish');
		expect(projectStatusChange(terminado, activo)).toBe('reopen');
	});

	it('estado igual al guardado → sin cambio (respeta un cierre de admin)', () => {
		expect(projectStatusChange(activo, activo)).toBeNull();
		expect(projectStatusChange(terminado, terminado)).toBeNull();
	});

	it('primera config: terminado cierra y activo reabre (caso límite de data-model §5)', () => {
		expect(projectStatusChange(null, terminado)).toBe('finish');
		expect(projectStatusChange(null, activo)).toBe('reopen');
	});
});
