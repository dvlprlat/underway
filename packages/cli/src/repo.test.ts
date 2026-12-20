import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listSpecDirs, readConfig, readSpecSources } from './repo.ts';

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(path.join(tmpdir(), 'avances-repo-'));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

const write = (rel: string, content: string) => {
	mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
	writeFileSync(path.join(dir, rel), content);
};

const VALID = `proyecto: demo
etapas:
  - nombre: Base
    fecha_estimada: 2026-12-20
    specs:
      - id: 001-a
        titulo: A
`;

describe('readConfig', () => {
	it('archivo ausente: dice qué falta y dónde va', () => {
		const result = readConfig(dir);
		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(result.errors[0]).toContain('No existe .avances.yml en la raíz del repo');
		expect(result.errors[0]).toContain('templates/avances.yml');
	});

	it('YAML válido: config normalizada (la fecha llega como texto, YAML 1.2)', () => {
		write('.avances.yml', VALID);
		const result = readConfig(dir);
		expect(result).toEqual({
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
		write('.avances.yml', 'proyecto: demo\netapas: [1\n');
		const result = readConfig(dir);
		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(result.errors).toEqual(['.avances.yml línea 3, columna 1: sangría incorrecta']);
	});

	it('clave duplicada: error con línea', () => {
		write('.avances.yml', `${VALID}proyecto: otro\n`);
		const result = readConfig(dir);
		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(result.errors).toEqual([
			'.avances.yml línea 8, columna 1: clave repetida en el mismo bloque'
		]);
	});

	it('archivo vacío', () => {
		write('.avances.yml', '# nada\n');
		expect(readConfig(dir)).toEqual({
			ok: false,
			declaredIds: [],
			errors: ['.avances.yml está vacío.']
		});
	});

	it('errores de esquema con la ruta y los ids que sí se pudieron leer', () => {
		write('.avances.yml', VALID.replace('2026-12-20', '20-12-2026'));
		const result = readConfig(dir);
		expect(result).toEqual({
			ok: false,
			declaredIds: ['001-a'],
			errors: ['etapas[0].fecha_estimada: fecha inválida: usa AAAA-MM-DD con una fecha que exista']
		});
	});
});

describe('listSpecDirs y readSpecSources', () => {
	it('solo directorios directos de specs/ sin los ocultos, ordenados', () => {
		expect(listSpecDirs(dir)).toEqual([]);
		write('specs/002-b/spec.md', '# B');
		write('specs/001-a/notas.txt', 'x');
		write('specs/.oculto/spec.md', 'x');
		write('specs/suelto.md', 'x');
		expect(listSpecDirs(dir)).toEqual(['001-a', '002-b']);
	});

	it('lee los tres archivos si existen', () => {
		write('specs/001-a/spec.md', '# A');
		write('specs/001-a/tasks.md', '- [x] T001 Hecha');
		expect(readSpecSources(dir, '001-a')).toEqual({
			id: '001-a',
			specMd: '# A',
			planMd: null,
			tasksMd: '- [x] T001 Hecha'
		});
		expect(readSpecSources(dir, '999-no')).toBeNull();
	});
});
