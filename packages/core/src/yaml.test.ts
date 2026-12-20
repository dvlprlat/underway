import { describe, expect, it } from 'vitest';
import { declaredIdsOf, parseAvancesYaml } from './yaml.ts';

const VALID = `proyecto: demo
etapas:
  - nombre: Base
    fecha_estimada: 2026-12-20
    specs:
      - id: 001-a
        titulo: A
`;

describe('parseAvancesYaml (mismos casos que readConfig del CLI)', () => {
	it('YAML válido: config normalizada (la fecha llega como texto, YAML 1.2)', () => {
		expect(parseAvancesYaml(VALID)).toEqual({
			ok: true,
			config: {
				proyecto: 'demo',
				estado: 'activo',
				pendientes_cliente: [],
				etapas: [
					{
						nombre: 'Base',
						fecha_estimada: '2026-12-20',
						specs: [{ id: '001-a', titulo: 'A', tecnico: false, detalle: true }]
					}
				]
			}
		});
	});

	it('YAML roto: error de sintaxis con línea y columna', () => {
		expect(parseAvancesYaml('proyecto: demo\netapas: [1\n')).toEqual({
			ok: false,
			declaredIds: [],
			errors: ['.avances.yml línea 3, columna 1: sangría incorrecta']
		});
	});

	it('clave duplicada: error con línea', () => {
		expect(parseAvancesYaml(`${VALID}proyecto: otro\n`)).toEqual({
			ok: false,
			declaredIds: [],
			errors: ['.avances.yml línea 8, columna 1: clave repetida en el mismo bloque']
		});
	});

	it('archivo vacío o solo con comentarios', () => {
		const empty = { ok: false, declaredIds: [], errors: ['.avances.yml está vacío.'] };
		expect(parseAvancesYaml('# nada\n')).toEqual(empty);
		expect(parseAvancesYaml('')).toEqual(empty);
	});

	it('errores de esquema con la ruta y los ids que sí se pudieron leer', () => {
		expect(parseAvancesYaml(VALID.replace('2026-12-20', '20-12-2026'))).toEqual({
			ok: false,
			declaredIds: ['001-a'],
			errors: ['etapas[0].fecha_estimada: fecha inválida: usa AAAA-MM-DD con una fecha que exista']
		});
	});

	it('un escalar en lugar de un objeto es error de esquema sin ids', () => {
		const result = parseAvancesYaml('hola\n');
		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(result.declaredIds).toEqual([]);
		expect(result.errors.length).toBeGreaterThan(0);
	});
});

describe('declaredIdsOf', () => {
	it('lee los ids que tienen forma de texto e ignora lo demás', () => {
		expect(
			declaredIdsOf({
				etapas: [{ specs: [{ id: '001-a' }, { id: 7 }, null] }, null, { specs: 'x' }]
			})
		).toEqual(['001-a']);
		expect(declaredIdsOf(null)).toEqual([]);
		expect(declaredIdsOf({ etapas: 'x' })).toEqual([]);
	});
});
