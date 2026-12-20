import { describe, expect, it } from 'vitest';
import { avancesConfigSchema } from './config.ts';
import {
	percentOf,
	projectProgress,
	specProgress,
	stageProgress,
	type SpecStateLike
} from './progress.ts';

const config = avancesConfigSchema.parse({
	proyecto: 'demo',
	etapas: [
		{
			nombre: 'Base',
			specs: [
				{ id: '001-setup', titulo: 'Servidor', tecnico: true },
				{ id: '002-catalogo', titulo: 'Catálogo' },
				{ id: '003-carrito', titulo: 'Carrito' }
			]
		},
		{
			nombre: 'Venta',
			specs: [
				{ id: '004-pago', titulo: 'Pago' },
				{ id: '005-envios', titulo: 'Envíos' }
			]
		}
	]
});

const states = new Map<string, SpecStateLike>([
	['001-setup', { status: 'done', total: 10, done: 10 }],
	['002-catalogo', { status: 'in_progress', total: 20, done: 12 }],
	['003-carrito', { status: 'planned', total: 0, done: 0 }],
	['004-pago', { status: 'defining', total: 0, done: 0 }]
	// 005-envios sin estado: not_started
]);

describe('percentOf', () => {
	it('redondea hacia abajo y nunca da 100 si falta una tarea', () => {
		expect(percentOf(199, 200)).toBe(99);
		expect(percentOf(1, 3)).toBe(33);
		expect(percentOf(2, 3)).toBe(66);
		expect(percentOf(9_999, 10_000)).toBe(99);
		expect(percentOf(10, 10)).toBe(100);
		expect(percentOf(0, 5)).toBe(0);
	});

	it('sin tareas → null', () => {
		expect(percentOf(0, 0)).toBeNull();
	});
});

describe('specProgress', () => {
	it('spec sin estado guardado = not_started', () => {
		expect(specProgress(undefined)).toEqual({
			status: 'not_started',
			total: 0,
			done: 0,
			percent: null
		});
	});

	it('spec con tareas', () => {
		expect(specProgress({ status: 'in_progress', total: 20, done: 12 })).toEqual({
			status: 'in_progress',
			total: 20,
			done: 12,
			percent: 60
		});
	});
});

describe('stageProgress y projectProgress', () => {
	it('los técnicos cuentan; planned/defining/not_started quedan fuera del % y se cuentan aparte', () => {
		expect(stageProgress(config.etapas[0]!, states)).toEqual({
			total: 30,
			done: 22,
			percent: 73,
			pendingSpecs: 1
		});
	});

	it('etapa sin tareas contables → percent null', () => {
		expect(stageProgress(config.etapas[1]!, states)).toEqual({
			total: 0,
			done: 0,
			percent: null,
			pendingSpecs: 2
		});
	});

	it('proyecto suma todas las etapas', () => {
		expect(projectProgress(config, states)).toEqual({
			total: 30,
			done: 22,
			percent: 73,
			pendingSpecs: 3
		});
	});

	it('el % puede bajar cuando crece el alcance (transparencia)', () => {
		const grown = new Map(states);
		grown.set('002-catalogo', { status: 'in_progress', total: 40, done: 12 });
		expect(projectProgress(config, grown).percent).toBe(44);
	});

	it('un estado guardado de un spec que ya no está en la config no cuenta', () => {
		const extra = new Map(states);
		extra.set('999-viejo', { status: 'in_progress', total: 100, done: 0 });
		expect(projectProgress(config, extra).total).toBe(30);
	});
});
