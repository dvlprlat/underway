// US1, escenarios 1 a 5, sobre repos temporales (contracts/cli.md).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { run } from './index.ts';

let cwd: string;
beforeEach(() => {
	cwd = mkdtempSync(path.join(tmpdir(), 'avances-validar-'));
});
afterEach(() => {
	rmSync(cwd, { recursive: true, force: true });
});

const write = (rel: string, content: string) => {
	mkdirSync(path.dirname(path.join(cwd, rel)), { recursive: true });
	writeFileSync(path.join(cwd, rel), content);
};
const spec = (id: string) => write(`specs/${id}/spec.md`, `# ${id}\n`);
const config = (ids: string[], extra = '') =>
	write(
		'.avances.yml',
		`proyecto: demo
etapas:
  - nombre: Base
    specs:
${ids.map((id) => `      - id: ${id}\n        titulo: Spec ${id}\n`).join('')}${extra}`
	);

const validar = () => run(['validar'], { cwd });

describe('underway validar', () => {
	it('configuración correcta: código 0 y resumen', async () => {
		spec('001-a');
		spec('002-b');
		config(['001-a', '002-b']);
		expect(await validar()).toEqual({
			code: 0,
			stdout: 'Configuración válida: 2 specs en 1 etapa.\n',
			stderr: ''
		});
	});

	it('escenario 1: spec sin entrada → código 1 con la lista', async () => {
		spec('001-a');
		spec('002-b');
		spec('004-d');
		config(['001-a']);
		const result = await validar();
		expect(result.code).toBe(1);
		expect(result.stderr).toContain('Faltan en .avances.yml: 002-b, 004-d');
	});

	it('escenario 2: entrada sin carpeta → código 0 con aviso', async () => {
		spec('001-a');
		config(['001-a', '003-c']);
		const result = await validar();
		expect(result.code).toBe(0);
		expect(result.stderr).toBe(
			'Aviso: 003-c está en .avances.yml pero no existe specs/003-c en esta rama.\n'
		);
	});

	it('escenario 3: id repetido, fecha inválida, proyecto con mayúsculas y etapa sin specs', async () => {
		spec('001-a');
		write(
			'.avances.yml',
			`proyecto: Demo
etapas:
  - nombre: Base
    fecha_estimada: 20-12-2026
    specs:
      - id: 001-a
        titulo: A
  - nombre: Otra
    specs:
      - id: 001-a
        titulo: Repetido
  - nombre: Vacía
    specs: []
`
		);
		const result = await validar();
		expect(result.code).toBe(1);
		expect(result.stderr).toBe(
			[
				'.avances.yml tiene errores:',
				'  proyecto: solo minúsculas, números y guiones simples (por ejemplo, tienda-cliente-x)',
				'  etapas[0].fecha_estimada: fecha inválida: usa AAAA-MM-DD con una fecha que exista',
				'  etapas[2].specs: debe tener al menos un elemento',
				'  etapas[1].specs[0].id: id repetido: "001-a" (ya aparece en etapas[0].specs[0].id)',
				''
			].join('\n')
		);
	});

	it('id repetido en dos etapas: dice dónde está cada uno', async () => {
		spec('001-a');
		write(
			'.avances.yml',
			`proyecto: demo
etapas:
  - nombre: Base
    specs:
      - id: 001-a
        titulo: A
  - nombre: Otra
    specs:
      - id: 001-a
        titulo: Repetido
`
		);
		const result = await validar();
		expect(result.code).toBe(1);
		expect(result.stderr).toContain(
			'etapas[1].specs[0].id: id repetido: "001-a" (ya aparece en etapas[0].specs[0].id)'
		);
	});

	it('errores de formato y specs faltantes juntos', async () => {
		spec('001-a');
		spec('002-b');
		config(['001-a'], '    fecha_estimda: 2026-12-20\n');
		const result = await validar();
		expect(result.code).toBe(1);
		expect(result.stderr).toContain('clave desconocida: fecha_estimda');
		expect(result.stderr).toContain('Faltan en .avances.yml: 002-b');
	});

	it('escenario 4: sin .avances.yml → código 1, explica qué falta y dónde va', async () => {
		spec('001-a');
		const result = await validar();
		expect(result.code).toBe(1);
		expect(result.stderr).toContain('No existe .avances.yml en la raíz del repo');
	});

	it('escenario 5: --version imprime 0.3.0 en cualquier repo', async () => {
		expect(await run(['--version'], { cwd })).toEqual({ code: 0, stdout: '0.3.0\n', stderr: '' });
	});
});
