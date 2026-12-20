import { describe, expect, it } from 'vitest';
import { avancesConfigSchema } from './config.ts';
import {
	addDays,
	buildWeeks,
	compareStates,
	dayState,
	dropCauses,
	parseDayState,
	recentChanges,
	replaySnapshots,
	stageFinishedAt,
	stateProgress,
	weekOf,
	type DayPart,
	type DayStage,
	type DayState,
	type StatusEvent
} from './history.ts';
import { projectProgress, type SpecStateLike } from './progress.ts';

const CONFIG = avancesConfigSchema.parse({
	proyecto: 'tienda-demo',
	etapas: [
		{
			nombre: 'Base del sitio',
			fecha_estimada: '2026-12-20',
			specs: [
				{ id: '001-catalogo', titulo: 'Catálogo de productos' },
				{ id: '002-servidor', titulo: 'Preparar servidor', tecnico: true }
			]
		},
		{
			nombre: 'Venta en línea',
			specs: [
				{ id: '003-carrito', titulo: 'Carrito de compras' },
				{ id: '004-envios', titulo: 'Envíos a domicilio' }
			]
		}
	]
});

describe('dayState y stateProgress', () => {
	it('arma etapas y partes solo del plan actual, poniendo not_started (0/0) si falta estado', () => {
		const states = new Map<string, SpecStateLike>([
			['001-catalogo', { status: 'done', total: 5, done: 5 }],
			['002-servidor', { status: 'in_progress', total: 4, done: 3 }],
			['003-carrito', { status: 'planned', total: 0, done: 0 }],
			['999-fuera', { status: 'done', total: 99, done: 99 }]
		]);

		const state = dayState(CONFIG, states);
		expect(state).toEqual({
			stages: [
				{
					name: 'Base del sitio',
					date: '2026-12-20',
					parts: [
						{
							id: '001-catalogo',
							title: 'Catálogo de productos',
							status: 'done',
							total: 5,
							done: 5
						},
						{
							id: '002-servidor',
							title: 'Preparar servidor',
							status: 'in_progress',
							total: 4,
							done: 3
						}
					]
				},
				{
					name: 'Venta en línea',
					date: null,
					parts: [
						{
							id: '003-carrito',
							title: 'Carrito de compras',
							status: 'planned',
							total: 0,
							done: 0
						},
						{
							id: '004-envios',
							title: 'Envíos a domicilio',
							status: 'not_started',
							total: 0,
							done: 0
						}
					]
				}
			]
		});

		// Coincide exactamente con projectProgress (principio VI).
		expect(stateProgress(state)).toEqual(projectProgress(CONFIG, states));
		expect(stateProgress(state)).toEqual({
			total: 9,
			done: 8,
			percent: 88,
			pendingSpecs: 2
		});
	});

	it('sin tareas que cuenten devuelve percent null', () => {
		const state = dayState(CONFIG, new Map());
		expect(stateProgress(state)).toEqual({
			total: 0,
			done: 0,
			percent: null,
			pendingSpecs: 4
		});
	});
});

describe('parseDayState', () => {
	it('valida un DayState serializado y rechaza JSON inválido o campos extra (como items)', () => {
		const state = dayState(
			CONFIG,
			new Map([['001-catalogo', { status: 'done', total: 5, done: 5 }]])
		);
		expect(parseDayState(JSON.stringify(state))).toEqual(state);

		expect(parseDayState('no es json')).toBeNull();
		expect(parseDayState('{}')).toBeNull();
		expect(parseDayState(JSON.stringify({ stages: 'mal' }))).toBeNull();

		// done > total es inválido
		expect(
			parseDayState(
				JSON.stringify({
					stages: [
						{
							name: 'A',
							date: null,
							parts: [{ id: '1', title: 'T', status: 'done', total: 2, done: 3 }]
						}
					]
				})
			)
		).toBeNull();

		// Campos extra (p. ej. texto de tareas) se rechazan por strictObject
		expect(
			parseDayState(
				JSON.stringify({
					stages: [
						{
							name: 'A',
							date: null,
							parts: [
								{
									id: '1',
									title: 'T',
									status: 'in_progress',
									total: 1,
									done: 0,
									items: ['secreto']
								}
							]
						}
					]
				})
			)
		).toBeNull();
	});
});

describe('weekOf y addDays', () => {
	it('calcula el lunes para todos los días de la semana, incluido domingo y lunes seguidos', () => {
		// 2026-12-14 es lunes; 2026-12-20 es domingo; 2026-12-21 es lunes.
		expect(weekOf('2026-12-14')).toBe('2026-12-14');
		expect(weekOf('2026-12-15')).toBe('2026-12-14');
		expect(weekOf('2026-12-19')).toBe('2026-12-14');
		expect(weekOf('2026-12-20')).toBe('2026-12-14');
		expect(weekOf('2026-12-21')).toBe('2026-12-21');
	});

	it('maneja cambios de mes, año y año bisiesto', () => {
		expect(weekOf('2027-01-01')).toBe('2026-12-28');
		expect(weekOf('2027-01-03')).toBe('2026-12-28');
		expect(weekOf('2027-01-04')).toBe('2027-01-04');

		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
		expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
		expect(addDays('2024-02-28', 2)).toBe('2024-03-01');
		expect(addDays('2026-12-19', -7)).toBe('2026-12-12');
	});

	it('rechaza fechas inexistentes', () => {
		expect(() => addDays('2026-02-30', 1)).toThrow();
		expect(() => weekOf('2026-13-01')).toThrow();
	});
});

function stateOf(...stages: DayStage[]): DayState {
	return { stages };
}

function stage(name: string, date: string | null, parts: DayPart[]): DayStage {
	return { name, date, parts };
}

function part(id: string, title: string, status: DayPart['status'], done = 0, total = 0): DayPart {
	return { id, title, status, done, total };
}

describe('compareStates y dropCauses', () => {
	it('repetir el mismo estado no genera ningún cambio', () => {
		const s = stateOf(
			stage('Base', '2026-12-20', [
				part('001', 'Catálogo', 'done', 5, 5),
				part('002', 'Carrito', 'in_progress', 3, 10)
			])
		);
		expect(compareStates(s, s)).toEqual({
			items: [],
			tasksMore: 0,
			tasksFewer: 0,
			finished: 0,
			unfinished: 0,
			moreSource: null
		});
	});

	it('bajada por copia anterior sin recuperar genera undone y causa unfinished', () => {
		const before = stateOf(stage('Base', null, [part('001', 'Carrito', 'in_progress', 8, 10)]));
		const after = stateOf(stage('Base', null, [part('001', 'Carrito', 'in_progress', 5, 10)]));
		const changes = compareStates(before, after);
		expect(changes.unfinished).toBe(3);
		expect(changes.finished).toBe(0);
		expect(changes.items).toEqual([
			{ kind: 'undone', partId: '001', title: 'Carrito', stageName: 'Base', count: 3 }
		]);
		expect(dropCauses({ changes })).toEqual({ more: null, unfinished: 3 });
	});

	it('reinicio (stopped) y regreso (started)', () => {
		const active = stateOf(stage('Base', null, [part('001', 'Carrito', 'in_progress', 4, 10)]));
		const reset = stateOf(stage('Base', null, [part('001', 'Carrito', 'not_started', 0, 0)]));

		const onReset = compareStates(active, reset);
		expect(onReset.items).toEqual([
			{ kind: 'stopped', partId: '001', title: 'Carrito', stageName: 'Base' }
		]);
		expect(onReset.tasksFewer).toBe(10);
		expect(onReset.unfinished).toBe(4);

		const onReturn = compareStates(reset, active);
		expect(onReturn.items).toEqual([
			{ kind: 'started', partId: '001', title: 'Carrito', stageName: 'Base', tasks: 10 }
		]);
		expect(onReturn.tasksMore).toBe(10);
		expect(onReturn.finished).toBe(4);
	});

	it('+6 y -4 en una misma parte queda como 2 más; +4 en una y -2 en otra no se compensan', () => {
		const s1 = stateOf(stage('Venta', null, [part('001', 'Carrito', 'in_progress', 5, 10)]));
		const s2 = stateOf(stage('Venta', null, [part('001', 'Carrito', 'in_progress', 5, 12)]));
		const samePart = compareStates(s1, s2);
		expect(samePart.tasksMore).toBe(2);
		expect(samePart.tasksFewer).toBe(0);
		expect(samePart.items).toEqual([
			{ kind: 'more', partId: '001', title: 'Carrito', stageName: 'Venta', count: 2 }
		]);

		const beforeTwo = stateOf(
			stage('Venta', null, [
				part('001', 'Carrito', 'in_progress', 5, 10),
				part('002', 'Pagos', 'in_progress', 3, 10)
			])
		);
		const afterTwo = stateOf(
			stage('Venta', null, [
				part('001', 'Carrito', 'in_progress', 5, 14),
				part('002', 'Pagos', 'in_progress', 3, 8)
			])
		);
		const diffParts = compareStates(beforeTwo, afterTwo);
		expect(diffParts.tasksMore).toBe(4);
		expect(diffParts.tasksFewer).toBe(2);
		expect(diffParts.items).toEqual([
			{ kind: 'more', partId: '001', title: 'Carrito', stageName: 'Venta', count: 4 },
			{ kind: 'fewer', partId: '002', title: 'Pagos', stageName: 'Venta', count: 2 }
		]);
	});

	it('parte nueva, quitada, renombrada, movida de etapa y cambio entre estados que no cuentan', () => {
		const before = stateOf(
			stage('Etapa 1', null, [
				part('001', 'Nombre viejo', 'in_progress', 2, 5),
				part('002', 'Se quita', 'in_progress', 1, 4),
				part('003', 'Sin empezar', 'not_started', 0, 0)
			]),
			stage('Etapa 2', null, [])
		);
		const after = stateOf(
			stage('Etapa 1', null, [
				part('003', 'Sin empezar', 'planned', 0, 0),
				part('004', 'Nueva con tareas', 'in_progress', 0, 6),
				part('005', 'Nueva sin empezar', 'not_started', 0, 0)
			]),
			stage('Etapa 2', null, [part('001', 'Nombre nuevo', 'in_progress', 2, 5)])
		);

		const changes = compareStates(before, after);
		// 001 renombrada y movida sin cambiar conteos: sin cambio.
		// 003 not_started -> planned: sin cambio.
		// Orden: primero plan actual (004, 005), luego quitadas (002).
		expect(changes.items).toEqual([
			{ kind: 'added', partId: '004', title: 'Nueva con tareas', stageName: 'Etapa 1', tasks: 6 },
			{
				kind: 'added',
				partId: '005',
				title: 'Nueva sin empezar',
				stageName: 'Etapa 1',
				tasks: null
			},
			{ kind: 'removed', partId: '002', title: 'Se quita', stageName: 'Etapa 1', tasks: 4 }
		]);
		expect(changes.tasksMore).toBe(6);
		expect(changes.tasksFewer).toBe(4);
		expect(changes.unfinished).toBe(1);
	});

	it('primera fecha no genera cambio (T42); mover o quitar una fecha existente sí', () => {
		const before = stateOf(
			stage('Sin fecha', null, [part('001', 'A', 'not_started')]),
			stage('Movida', '2026-12-05', [part('002', 'B', 'not_started')]),
			stage('Quitada', '2026-12-10', [part('003', 'C', 'not_started')])
		);
		const after = stateOf(
			stage('Sin fecha', '2026-12-20', [part('001', 'A', 'not_started')]),
			stage('Movida', '2026-12-20', [part('002', 'B', 'not_started')]),
			stage('Quitada', null, [part('003', 'C', 'not_started')])
		);
		const changes = compareStates(before, after);
		expect(changes.items).toEqual([
			{ kind: 'date', stageName: 'Movida', from: '2026-12-05', to: '2026-12-20' },
			{ kind: 'date', stageName: 'Quitada', from: '2026-12-10', to: null }
		]);
	});

	it('reopened y finished pueden acompañarse de more, fewer o undone', () => {
		const before = stateOf(
			stage('A', null, [
				part('001', 'Uno', 'done', 5, 5),
				part('002', 'Dos', 'done', 4, 4),
				part('003', 'Tres', 'in_progress', 3, 5),
				part('004', 'Cuatro', 'not_started', 0, 0)
			])
		);
		const after = stateOf(
			stage('A', null, [
				part('001', 'Uno', 'in_progress', 5, 7),
				part('002', 'Dos', 'in_progress', 3, 4),
				part('003', 'Tres', 'done', 6, 6),
				part('004', 'Cuatro', 'done', 8, 8)
			])
		);
		const changes = compareStates(before, after);
		expect(changes.items).toEqual([
			{ kind: 'reopened', partId: '001', title: 'Uno', stageName: 'A' },
			{ kind: 'more', partId: '001', title: 'Uno', stageName: 'A', count: 2 },
			{ kind: 'reopened', partId: '002', title: 'Dos', stageName: 'A' },
			{ kind: 'undone', partId: '002', title: 'Dos', stageName: 'A', count: 1 },
			{ kind: 'finished', partId: '003', title: 'Tres', stageName: 'A', tasks: null },
			{ kind: 'more', partId: '003', title: 'Tres', stageName: 'A', count: 1 },
			{ kind: 'finished', partId: '004', title: 'Cuatro', stageName: 'A', tasks: 8 }
		]);
	});

	it('bajada de 100% a 71% al empezar una etapa nueva da stage_started; si ya tenía partes, stage_more; varias etapas, multiple_more', () => {
		const before100 = stateOf(
			stage('Arranque', null, [part('001', 'Base', 'done', 161, 161)]),
			stage('Expediente clínico', null, [
				part('002', 'Notas', 'planned', 0, 0),
				part('003', 'Recetas', 'planned', 0, 0)
			]),
			stage('Cobros', null, [part('004', 'Pago', 'planned', 0, 0)])
		);
		const after71 = stateOf(
			stage('Arranque', null, [part('001', 'Base', 'done', 161, 161)]),
			stage('Expediente clínico', null, [
				part('002', 'Notas', 'in_progress', 0, 36),
				part('003', 'Recetas', 'in_progress', 0, 30)
			]),
			stage('Cobros', null, [part('004', 'Pago', 'planned', 0, 0)])
		);
		expect(stateProgress(before100).percent).toBe(100);
		expect(stateProgress(after71).percent).toBe(70); // 161/227 = 70.9% -> floor 70%
		const c1 = compareStates(before100, after71);
		expect(dropCauses({ changes: c1 })).toEqual({
			more: { kind: 'stage_started', stageName: 'Expediente clínico', tasks: 66 },
			unfinished: 0
		});

		// Etapa que ya tenía partes contando
		const afterMoreSameStage = stateOf(
			stage('Arranque', null, [part('001', 'Base', 'done', 161, 161)]),
			stage('Expediente clínico', null, [
				part('002', 'Notas', 'in_progress', 0, 46),
				part('003', 'Recetas', 'in_progress', 0, 30)
			]),
			stage('Cobros', null, [part('004', 'Pago', 'planned', 0, 0)])
		);
		const c2 = compareStates(after71, afterMoreSameStage);
		expect(dropCauses({ changes: c2 })).toEqual({
			more: { kind: 'stage_more', stageName: 'Expediente clínico', tasks: 10 },
			unfinished: 0
		});

		// Varias etapas a la vez
		const afterMultiStage = stateOf(
			stage('Arranque', null, [part('001', 'Base', 'done', 161, 161)]),
			stage('Expediente clínico', null, [
				part('002', 'Notas', 'in_progress', 0, 40),
				part('003', 'Recetas', 'in_progress', 0, 30)
			]),
			stage('Cobros', null, [part('004', 'Pago', 'in_progress', 0, 20)])
		);
		const c3 = compareStates(after71, afterMultiStage);
		expect(dropCauses({ changes: c3 })).toEqual({
			more: { kind: 'multiple_more', tasks: 24, parts: 2 },
			unfinished: 0
		});
	});
});

describe('buildWeeks', () => {
	it('devuelve vacío si no hay días registrados', () => {
		const s = stateOf(stage('Base', null, [part('001', 'A', 'in_progress', 1, 2)]));
		expect(
			buildWeeks({ days: [], current: { day: '2026-12-19', state: s }, endDay: '2026-12-19' })
		).toEqual([]);
	});

	it('rellena semanas vacías repitiendo el último estado y usa current en la semana actual', () => {
		const w1 = stateOf(stage('Base', null, [part('001', 'A', 'in_progress', 2, 10)]));
		const live = stateOf(stage('Base', null, [part('001', 'A', 'in_progress', 6, 10)]));
		// Semana 1: lunes 2026-11-30; semana 2 (hueco): 2026-12-07; semana 3 (actual): 2026-12-14.
		const weeks = buildWeeks({
			days: [{ day: '2026-12-02', state: w1 }],
			current: { day: '2026-12-19', state: live },
			endDay: '2026-12-19'
		});
		expect(weeks.map((w) => w.week)).toEqual(['2026-11-30', '2026-12-07', '2026-12-14']);
		expect(weeks[0]?.progress.percent).toBe(20);
		expect(weeks[0]?.changes).toBeNull();
		expect(weeks[0]?.dropped).toBe(false);

		// Semana vacía: conserva 20%, sin cambios
		expect(weeks[1]?.progress.percent).toBe(20);
		expect(weeks[1]?.changes?.items).toEqual([]);
		expect(weeks[1]?.dropped).toBe(false);

		// Semana actual: usa el estado vivo (60%), aunque no haya fila guardada ese día
		expect(weeks[2]?.progress.percent).toBe(60);
		expect(weeks[2]?.changes?.finished).toBe(4);
		expect(weeks[2]?.dropped).toBe(false);
	});

	it('pisar con una copia anterior y recuperar en la misma semana no genera cambios', () => {
		const base = stateOf(stage('Base', null, [part('001', 'A', 'in_progress', 5, 10)]));
		const regressed = stateOf(stage('Base', null, [part('001', 'A', 'in_progress', 2, 10)]));
		const weeks = buildWeeks({
			days: [
				{ day: '2026-12-09', state: base },
				{ day: '2026-12-15', state: regressed }, // martes: copia vieja
				{ day: '2026-12-17', state: base } // jueves: recuperado
			],
			current: { day: '2026-12-19', state: base },
			endDay: '2026-12-19'
		});
		expect(weeks).toHaveLength(2);
		expect(weeks[1]?.dropped).toBe(false);
		expect(weeks[1]?.changes?.items).toEqual([]);
		expect(weeks[1]?.changes?.unfinished).toBe(0);
	});

	it('separa domingo y lunes seguidos en dos semanas distintas y cruza cambio de año', () => {
		const s1 = stateOf(stage('Base', null, [part('001', 'A', 'in_progress', 4, 10)]));
		const s2 = stateOf(stage('Base', null, [part('001', 'A', 'in_progress', 8, 10)]));
		// 2026-12-27 es domingo (semana del 2026-12-21); 2026-12-28 es lunes; 2027-01-04 es lunes siguiente.
		const weeks = buildWeeks({
			days: [
				{ day: '2026-12-27', state: s1 },
				{ day: '2026-12-28', state: s2 }
			],
			current: { day: '2027-01-05', state: s2 },
			endDay: '2027-01-05'
		});
		expect(weeks.map((w) => w.week)).toEqual(['2026-12-21', '2026-12-28', '2027-01-04']);
		expect(weeks[0]?.progress.percent).toBe(40);
		expect(weeks[1]?.progress.percent).toBe(80);
		expect(weeks[2]?.progress.percent).toBe(80);
	});

	it('proyecto terminado acaba en la semana de endDay aunque hoy sea semanas después', () => {
		const s1 = stateOf(stage('Base', null, [part('001', 'A', 'in_progress', 5, 10)]));
		const done = stateOf(stage('Base', null, [part('001', 'A', 'done', 10, 10)]));
		const weeks = buildWeeks({
			days: [
				{ day: '2026-10-05', state: s1 },
				{ day: '2026-10-14', state: done }
			],
			current: { day: '2026-12-19', state: done },
			endDay: '2026-10-14'
		});
		expect(weeks.map((w) => w.week)).toEqual(['2026-10-05', '2026-10-12']);
		expect(weeks[1]?.progress.percent).toBe(100);
	});

	it('un solo día produce una sola semana; spec sin tareas tiene percent null y dropped false', () => {
		const empty = stateOf(stage('Base', null, [part('001', 'A', 'planned', 0, 0)]));
		const withTasks = stateOf(stage('Base', null, [part('001', 'A', 'in_progress', 1, 4)]));
		const single = buildWeeks({
			days: [{ day: '2026-12-19', state: withTasks }],
			current: { day: '2026-12-19', state: withTasks },
			endDay: '2026-12-19'
		});
		expect(single).toHaveLength(1);
		expect(single[0]?.changes).toBeNull();

		const nullToVal = buildWeeks({
			days: [{ day: '2026-12-07', state: empty }],
			current: { day: '2026-12-14', state: withTasks },
			endDay: '2026-12-14'
		});
		expect(nullToVal[0]?.progress.percent).toBeNull();
		expect(nullToVal[1]?.progress.percent).toBe(25);
		expect(nullToVal[1]?.dropped).toBe(false);
	});

	it('marca dropped = true solo cuando ambas semanas tienen porcentaje y baja', () => {
		const s1 = stateOf(
			stage('A', null, [part('001', 'Uno', 'done', 10, 10)]),
			stage('B', null, [part('002', 'Dos', 'planned', 0, 0)])
		);
		const s2 = stateOf(
			stage('A', null, [part('001', 'Uno', 'done', 10, 10)]),
			stage('B', null, [part('002', 'Dos', 'in_progress', 0, 10)])
		);
		const weeks = buildWeeks({
			days: [
				{ day: '2026-12-07', state: s1 },
				{ day: '2026-12-14', state: s2 }
			],
			current: { day: '2026-12-19', state: s2 },
			endDay: '2026-12-19'
		});
		expect(weeks[0]?.progress.percent).toBe(100);
		const secondWeek = weeks[1];
		if (!secondWeek) throw new Error('expected second week');
		expect(secondWeek.progress.percent).toBe(50);
		expect(secondWeek.dropped).toBe(true);
		expect(dropCauses(secondWeek)).toEqual({
			more: { kind: 'stage_started', stageName: 'B', tasks: 10 },
			unfinished: 0
		});
	});
});

describe('recentChanges', () => {
	it('devuelve null si no hay filas guardadas', () => {
		const live = stateOf(stage('Base', null, [part('001', 'A', 'in_progress', 1, 5)]));
		expect(recentChanges({ days: [], current: { day: '2026-12-19', state: live } })).toBeNull();
	});

	it('con registro de hace 7 días o más compara contra la última fila con day <= hoy - 7', () => {
		const dOld = stateOf(stage('Base', null, [part('001', 'A', 'in_progress', 1, 10)]));
		const dBase = stateOf(stage('Base', null, [part('001', 'A', 'in_progress', 4, 10)]));
		const dMid = stateOf(stage('Base', null, [part('001', 'A', 'in_progress', 7, 10)]));
		const live = stateOf(stage('Base', null, [part('001', 'A', 'in_progress', 10, 12)]));

		// hoy = 2026-12-19 -> cutoff = 2026-12-12. Última fila <= cutoff es 2026-12-11 (dBase).
		const res = recentChanges({
			days: [
				{ day: '2026-12-01', state: dOld },
				{ day: '2026-12-11', state: dBase },
				{ day: '2026-12-15', state: dMid }
			],
			current: { day: '2026-12-19', state: live }
		});
		expect(res).not.toBeNull();
		expect(res?.partial).toBe(false);
		expect(res?.since).toBe('2026-12-12');
		expect(res?.changes.finished).toBe(6);
		expect(res?.changes.tasksMore).toBe(2);
	});

	it('con menos de 7 días de registro usa la primera fila con partial = true y excluye el avance inicial (FR-014)', () => {
		const firstPush = stateOf(stage('Base', null, [part('001', 'A', 'in_progress', 10, 20)]));
		const live = stateOf(stage('Base', null, [part('001', 'A', 'in_progress', 13, 20)]));

		const res = recentChanges({
			days: [{ day: '2026-12-17', state: firstPush }],
			current: { day: '2026-12-19', state: live }
		});
		expect(res).not.toBeNull();
		expect(res?.partial).toBe(true);
		expect(res?.since).toBe('2026-12-17');
		// Solo las 3 terminadas después del primer envío; las 10 iniciales quedan fuera.
		expect(res?.changes.finished).toBe(3);
		expect(res?.changes.tasksMore).toBe(0);
	});
});

describe('replaySnapshots', () => {
	it('reconstruye varios días, ramas y cambios de config, aceptando JSON en texto o como objeto', () => {
		const config1 = {
			proyecto: 'demo',
			etapas: [
				{
					nombre: 'Base',
					fecha_estimada: '2026-12-05',
					specs: [
						{ id: '001-a', titulo: 'Parte A' },
						{ id: '002-b', titulo: 'Parte B' }
					]
				}
			]
		};
		const config2 = {
			proyecto: 'demo',
			etapas: [
				{
					nombre: 'Base',
					fecha_estimada: '2026-12-20',
					specs: [
						{ id: '001-a', titulo: 'Parte A' },
						{ id: '002-b', titulo: 'Parte B' }
					]
				}
			]
		};

		const rows = [
			// Antes de tener config se ignora sin fallar
			{
				day: '2026-11-30',
				config: null,
				specs: [
					{
						id: '001-a',
						files: { spec: true, plan: true, tasks: false },
						tasks: { total: 0, done: 0 }
					}
				]
			},
			// Primer push con config (como texto JSON, tal como sale de json_extract de SQLite)
			{
				day: '2026-12-01',
				config: JSON.stringify(config1),
				specs: JSON.stringify([
					{
						id: '001-a',
						files: { spec: true, plan: true, tasks: true },
						tasks: { total: 5, done: 2 }
					}
				])
			},
			// Segundo push el mismo día desde otra rama (actualiza 002-b sin pisar 001-a)
			{
				day: '2026-12-01',
				config: null,
				specs: [
					{
						id: '002-b',
						files: { spec: true, plan: true, tasks: true },
						tasks: { total: 4, done: 4 }
					}
				]
			},
			// Otro día con cambio de fecha en config y avance en 001-a
			{
				day: '2026-12-08',
				config: config2,
				specs: [
					{
						id: '001-a',
						files: { spec: true, plan: true, tasks: true },
						tasks: { total: 5, done: 5 }
					}
				]
			}
		];

		const days = replaySnapshots(rows);
		expect(days).toHaveLength(2);
		expect(days[0]).toEqual({
			day: '2026-12-01',
			state: {
				stages: [
					{
						name: 'Base',
						date: '2026-12-05',
						parts: [
							{ id: '001-a', title: 'Parte A', status: 'in_progress', total: 5, done: 2 },
							{ id: '002-b', title: 'Parte B', status: 'done', total: 4, done: 4 }
						]
					}
				]
			}
		});
		expect(days[1]).toEqual({
			day: '2026-12-08',
			state: {
				stages: [
					{
						name: 'Base',
						date: '2026-12-20',
						parts: [
							{ id: '001-a', title: 'Parte A', status: 'done', total: 5, done: 5 },
							{ id: '002-b', title: 'Parte B', status: 'done', total: 4, done: 4 }
						]
					}
				]
			}
		});
	});

	it('ignora filas con JSON inválido sin fallar y deriva defining/planned correctamente', () => {
		const days = replaySnapshots([
			{
				day: '2026-12-01',
				config: JSON.stringify(CONFIG),
				specs: JSON.stringify([
					{
						id: '001-catalogo',
						files: { spec: true, plan: false, tasks: false },
						tasks: { total: 0, done: 0 }
					},
					{
						id: '002-servidor',
						files: { spec: true, plan: true, tasks: false },
						tasks: { total: 0, done: 0 }
					}
				])
			},
			{
				day: '2026-12-02',
				config: '{invalido',
				specs: 'no-json'
			}
		]);
		expect(days).toHaveLength(2);
		expect(days[0]?.state.stages[0]?.parts[0]?.status).toBe('defining');
		expect(days[0]?.state.stages[0]?.parts[1]?.status).toBe('planned');
		expect(days[1]?.state).toEqual(days[0]?.state);
	});
});

describe('stageFinishedAt', () => {
	const stageObj = CONFIG.etapas[0]; // 001-catalogo, 002-servidor
	if (!stageObj) throw new Error('expected stage');
	const allDone = new Map<string, SpecStateLike>([
		['001-catalogo', { status: 'done', total: 5, done: 5 }],
		['002-servidor', { status: 'done', total: 4, done: 4 }]
	]);

	it('devuelve la fecha mayor entre los últimos status_changed a done de cada parte', () => {
		const june = new Date('2026-06-10T12:00:00Z');
		const july = new Date('2026-07-02T18:00:00Z');
		const events: StatusEvent[] = [
			{ specId: '001-catalogo', detailJson: '{"from":"in_progress","to":"done"}', createdAt: june },
			{ specId: '002-servidor', detailJson: '{"from":"in_progress","to":"done"}', createdAt: july }
		];
		expect(stageFinishedAt(stageObj, allDone, events)).toEqual(july);
	});

	it('devuelve null si alguna parte no está terminada, le falta evento o pasó de not_started a done', () => {
		const june = new Date('2026-06-10T12:00:00Z');
		const july = new Date('2026-07-02T18:00:00Z');

		// Una parte aún en desarrollo
		const partial = new Map<string, SpecStateLike>([
			['001-catalogo', { status: 'done', total: 5, done: 5 }],
			['002-servidor', { status: 'in_progress', total: 4, done: 3 }]
		]);
		expect(
			stageFinishedAt(stageObj, partial, [
				{
					specId: '001-catalogo',
					detailJson: '{"from":"in_progress","to":"done"}',
					createdAt: june
				},
				{
					specId: '002-servidor',
					detailJson: '{"from":"in_progress","to":"done"}',
					createdAt: july
				}
			])
		).toBeNull();

		// Falta el evento de una parte
		expect(
			stageFinishedAt(stageObj, allDone, [
				{
					specId: '001-catalogo',
					detailJson: '{"from":"in_progress","to":"done"}',
					createdAt: june
				}
			])
		).toBeNull();

		// Llegó ya terminada (not_started -> done)
		expect(
			stageFinishedAt(stageObj, allDone, [
				{
					specId: '001-catalogo',
					detailJson: '{"from":"not_started","to":"done"}',
					createdAt: june
				},
				{
					specId: '002-servidor',
					detailJson: '{"from":"in_progress","to":"done"}',
					createdAt: july
				}
			])
		).toBeNull();
	});

	it('si una parte llegó ya terminada, luego se reabrió y se volvió a terminar, toma el último evento', () => {
		const may = new Date('2026-05-01T00:00:00Z');
		const august = new Date('2026-08-15T00:00:00Z');
		const july = new Date('2026-07-10T00:00:00Z');
		const events: StatusEvent[] = [
			{ specId: '001-catalogo', detailJson: '{"from":"not_started","to":"done"}', createdAt: may },
			{ specId: '001-catalogo', detailJson: '{"from":"done","to":"in_progress"}', createdAt: july },
			{
				specId: '001-catalogo',
				detailJson: '{"from":"in_progress","to":"done"}',
				createdAt: august
			},
			{ specId: '002-servidor', detailJson: '{"from":"in_progress","to":"done"}', createdAt: july },
			{ specId: '002-servidor', detailJson: 'invalido', createdAt: august }
		];
		expect(stageFinishedAt(stageObj, allDone, events)).toEqual(august);
	});
});
