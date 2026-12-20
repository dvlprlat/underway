import { describe, expect, it } from 'vitest';
import { parseStoredItems, specTaskNotices, stageDateNotice, type StoredEvent } from './notices.ts';

const STAGE = 'Base del sitio';
const SPEC = '003-carrito';

/** El mediodía UTC del día `n` de diciembre de 2026. */
const day = (n: number) => new Date(Date.UTC(2026, 11, n, 12));

const dateEvent = (
	from: string,
	to: string | null,
	{ stageName = STAGE, createdAt = day(1) } = {}
): StoredEvent => ({
	type: 'date_changed',
	specId: null,
	stageName,
	detailJson: JSON.stringify({ from, to }),
	createdAt
});

const taskEvent = (
	type: 'tasks_added' | 'tasks_removed',
	from: number,
	to: number,
	{ specId = SPEC, createdAt = day(2) } = {}
): StoredEvent => ({
	type,
	specId,
	stageName: null,
	detailJson: JSON.stringify({ from, to }),
	createdAt
});

describe('stageDateNotice (T70, FR-004 a FR-006, FR-009)', () => {
	it('sin eventos: sin aviso, tenga la fecha que tenga', () => {
		expect(stageDateNotice([], STAGE, '2027-01-10')).toBeNull();
		expect(stageDateNotice([], STAGE, null)).toBeNull();
	});

	it('12-20 → 01-10: ajustada, antes 12-20', () => {
		const events = [dateEvent('2026-12-20', '2027-01-10')];
		expect(stageDateNotice(events, STAGE, '2027-01-10')).toEqual({
			kind: 'adjusted',
			before: '2026-12-20'
		});
	});

	it('dos cambios: "antes" es la fecha anterior al primero de la ventana', () => {
		const events = [
			dateEvent('2026-12-20', '2027-01-05', { createdAt: day(2) }),
			dateEvent('2027-01-05', '2027-01-10', { createdAt: day(8) })
		];
		expect(stageDateNotice(events, STAGE, '2027-01-10')).toEqual({
			kind: 'adjusted',
			before: '2026-12-20'
		});
	});

	it('volvió a la fecha original: sin aviso', () => {
		const events = [
			dateEvent('2026-12-20', '2027-01-10', { createdAt: day(2) }),
			dateEvent('2027-01-10', '2026-12-20', { createdAt: day(8) })
		];
		expect(stageDateNotice(events, STAGE, '2026-12-20')).toBeNull();
	});

	it('se quitó la fecha: removed, antes 12-20', () => {
		expect(stageDateNotice([dateEvent('2026-12-20', null)], STAGE, null)).toEqual({
			kind: 'removed',
			before: '2026-12-20'
		});
	});

	it('se quitó y se volvió a poner otra (sin evento, T42): ajustada, antes 12-20', () => {
		expect(stageDateNotice([dateEvent('2026-12-20', null)], STAGE, '2027-01-15')).toEqual({
			kind: 'adjusted',
			before: '2026-12-20'
		});
	});

	it('etapa renombrada: el evento tiene el nombre viejo, sin aviso', () => {
		const events = [dateEvent('2026-12-20', '2027-01-10')];
		expect(stageDateNotice(events, 'Cimientos del sitio', '2027-01-10')).toBeNull();
	});

	it('los cambios de otra etapa no cuentan', () => {
		const events = [
			dateEvent('2026-11-01', '2026-12-01', { stageName: 'Venta en línea', createdAt: day(1) }),
			dateEvent('2026-12-20', '2027-01-10', { createdAt: day(2) })
		];
		expect(stageDateNotice(events, STAGE, '2027-01-10')).toEqual({
			kind: 'adjusted',
			before: '2026-12-20'
		});
	});

	it('solo lee eventos date_changed', () => {
		const other: StoredEvent = {
			...taskEvent('tasks_added', 1, 2),
			stageName: STAGE,
			detailJson: JSON.stringify({ from: '2026-12-20', to: '2027-01-10' })
		};
		expect(stageDateNotice([other], STAGE, '2027-01-10')).toBeNull();
	});

	it.each([
		['JSON roto', '{"from":'],
		['no es un objeto', '"2026-12-20"'],
		['null', 'null'],
		['sin from', '{"to":"2027-01-10"}'],
		['sin to', '{"from":"2026-12-20"}'],
		['from null', '{"from":null,"to":"2027-01-10"}'],
		['tipos cambiados', '{"from":10,"to":14}'],
		['fecha mal formada', '{"from":"20/12/2026","to":"2027-01-10"}'],
		['fecha que no existe', '{"from":"2026-02-30","to":"2027-01-10"}'],
		['to mal formado', '{"from":"2026-12-20","to":"pronto"}']
	])('detalle inválido (%s): se ignora', (_name, detailJson) => {
		const bad: StoredEvent = { ...dateEvent('2026-12-20', null), detailJson };
		expect(stageDateNotice([bad], STAGE, '2027-01-10')).toBeNull();
	});

	it('un detalle inválido se descarta antes de elegir el más antiguo', () => {
		const events: StoredEvent[] = [
			{ ...dateEvent('2026-12-01', null, { createdAt: day(1) }), detailJson: 'x' },
			dateEvent('2026-12-20', '2027-01-10', { createdAt: day(2) })
		];
		expect(stageDateNotice(events, STAGE, '2027-01-10')).toEqual({
			kind: 'adjusted',
			before: '2026-12-20'
		});
	});
});

describe('specTaskNotices (T71, T72, FR-007 a FR-008a)', () => {
	const NONE = { added: null, removed: null };

	it('sin eventos: ningún aviso', () => {
		expect(specTaskNotices([], SPEC)).toEqual(NONE);
	});

	it('tasks_added 10 → 14: agregadas 4', () => {
		expect(specTaskNotices([taskEvent('tasks_added', 10, 14)], SPEC)).toEqual({
			added: { count: 4, at: day(2) },
			removed: null
		});
	});

	it('dos aumentos: la suma, con la fecha del más reciente', () => {
		const events = [
			taskEvent('tasks_added', 10, 12, { createdAt: day(2) }),
			taskEvent('tasks_added', 12, 15, { createdAt: day(8) })
		];
		expect(specTaskNotices(events, SPEC)).toEqual({
			added: { count: 5, at: day(8) },
			removed: null
		});
	});

	it('tasks_removed 20 → 16: quitadas 4', () => {
		const events = [taskEvent('tasks_removed', 20, 16, { createdAt: day(3) })];
		expect(specTaskNotices(events, SPEC)).toEqual({
			added: null,
			removed: { count: 4, at: day(3) }
		});
	});

	it('agregadas y quitadas: los dos avisos, sin restar', () => {
		const events = [
			taskEvent('tasks_added', 10, 15, { createdAt: day(2) }),
			taskEvent('tasks_removed', 15, 13, { createdAt: day(5) })
		];
		expect(specTaskNotices(events, SPEC)).toEqual({
			added: { count: 5, at: day(2) },
			removed: { count: 2, at: day(5) }
		});
	});

	it('status_changed no se lee', () => {
		const status: StoredEvent = {
			...taskEvent('tasks_added', 1, 9),
			// La consulta ni lo trae: el tipo no lo admite, pero la fila podría colarse.
			type: 'status_changed' as never
		};
		expect(specTaskNotices([status], SPEC)).toEqual(NONE);
	});

	it('los eventos de otro spec no cuentan', () => {
		const events = [taskEvent('tasks_added', 10, 14, { specId: '004-pagos' })];
		expect(specTaskNotices(events, SPEC)).toEqual(NONE);
	});

	it.each([
		['JSON roto', '{from:1'],
		['null', 'null'],
		['arreglo', '[10,14]'],
		['sin to', '{"from":10}'],
		['tipos cambiados', '{"from":"10","to":"14"}'],
		['entero negativo', '{"from":-4,"to":14}'],
		['los dos negativos', '{"from":-9,"to":-5}'],
		['decimales', '{"from":10.5,"to":14}'],
		['fechas', '{"from":"2026-12-20","to":"2027-01-10"}']
	])('detalle inválido (%s): se ignora', (_name, detailJson) => {
		const bad: StoredEvent = { ...taskEvent('tasks_added', 10, 14), detailJson };
		expect(specTaskNotices([bad], SPEC)).toEqual(NONE);
	});

	it('un cambio de cero o en sentido contrario a su tipo se ignora', () => {
		const events = [
			taskEvent('tasks_added', 10, 10),
			taskEvent('tasks_added', 14, 10),
			taskEvent('tasks_removed', 10, 10),
			taskEvent('tasks_removed', 10, 14)
		];
		expect(specTaskNotices(events, SPEC)).toEqual(NONE);
	});

	it('los inválidos no suman ni cambian la fecha del más reciente', () => {
		const events: StoredEvent[] = [
			taskEvent('tasks_added', 10, 12, { createdAt: day(2) }),
			{ ...taskEvent('tasks_added', 0, 0, { createdAt: day(8) }), detailJson: 'x' },
			taskEvent('tasks_added', 15, 15, { createdAt: day(9) })
		];
		expect(specTaskNotices(events, SPEC).added).toEqual({ count: 2, at: day(2) });
	});
});

describe('parseStoredItems (R5, FR-014)', () => {
	it('devuelve texto y estado, en orden y sin la fase', () => {
		const json = JSON.stringify([
			{ text: 'Crear la tabla', done: true, phase: 'Fase 1: Setup' },
			{ text: 'Mostrar <b> & "comillas"', done: false, phase: null }
		]);
		expect(parseStoredItems(json)).toStrictEqual([
			{ text: 'Crear la tabla', done: true },
			{ text: 'Mostrar <b> & "comillas"', done: false }
		]);
	});

	it('sin tareas guardadas (NULL): null', () => {
		expect(parseStoredItems(null)).toBeNull();
	});

	it('un arreglo vacío es un arreglo vacío', () => {
		expect(parseStoredItems('[]')).toEqual([]);
	});

	it.each([
		['cadena vacía', ''],
		['JSON roto', '[{'],
		['no es un arreglo', '{"text":"a","done":true,"phase":null}'],
		['null', 'null'],
		['tipos cambiados', '[{"text":"a","done":"sí","phase":null}]'],
		['texto vacío', '[{"text":"","done":true,"phase":null}]'],
		['texto demasiado largo', JSON.stringify([{ text: 'a'.repeat(501), done: true, phase: null }])],
		['sin done', '[{"text":"a","phase":null}]'],
		[
			'una tarea mala entre buenas',
			'[{"text":"a","done":true,"phase":null},{"done":true,"phase":null}]'
		]
	])('ilegible (%s): null', (_name, json) => {
		expect(parseStoredItems(json)).toBeNull();
	});
});
