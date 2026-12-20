import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseTasks } from './tasks.ts';

const fixture = readFileSync(new URL('./fixtures/spec-kit-tasks.md', import.meta.url), 'utf8');

describe('parseTasks sobre líneas reales de Spec Kit', () => {
	const items = parseTasks(fixture);

	it('cuenta exactamente las tareas y las hechas', () => {
		expect(items).toHaveLength(25);
		expect(items.filter((i) => i.done)).toHaveLength(17);
	});

	it('guarda la fase más reciente con el texto completo', () => {
		const first = items[0]!;
		expect(first.text.startsWith('T001 Crear `package.json` raíz')).toBe(true);
		expect(first.phase).toBe('Phase 1: Setup (Shared Infrastructure)');
		const t016 = items.find((i) => i.text.startsWith('T016 '))!;
		// Los `###` no cambian la fase.
		expect(t016.phase).toBe(
			'Phase 4: User Story 2 - Base de datos local con el esquema completo y datos de ejemplo (Priority: P1)'
		);
		const last = items.at(-1)!;
		expect(last.phase).toBe('Phase N: Polish & Cross-Cutting Concerns');
	});

	it('cuenta subtareas con sangría y la marca x minúscula', () => {
		const sub2 = items.find((i) => i.text.startsWith('T015a '))!;
		const sub4 = items.find((i) => i.text.startsWith('T015b '))!;
		expect(sub2.done).toBe(false);
		expect(sub4.done).toBe(true);
		expect(sub4.phase).toBe('Phase 3: User Story 1 - [Title] (Priority: P1) 🎯 MVP');
	});

	it('ignora tareas y encabezados dentro de bloques ``` y ~~~', () => {
		expect(items.some((i) => i.text.startsWith('T099 '))).toBe(false);
		expect(items.some((i) => i.text.startsWith('T098 '))).toBe(false);
		expect(items.some((i) => i.phase?.startsWith('Phase 99'))).toBe(false);
	});

	it('ignora líneas que no tienen la forma exacta de tarea', () => {
		expect(items.some((i) => i.text.startsWith('T200 '))).toBe(false);
		expect(items.some((i) => i.text.includes('T201'))).toBe(false);
	});

	it('conserva la línea de 1050 caracteres sin recortar (el recorte es de la limpieza)', () => {
		const t020 = items.find((i) => i.text.startsWith('T020 '))!;
		expect(`- [X] ${t020.text}`).toHaveLength(1050);
	});
});

describe('parseTasks, casos sueltos', () => {
	it('sin encabezados la fase es null y un archivo vacío da 0 tareas', () => {
		expect(parseTasks('- [ ] T001 Algo')).toEqual([
			{ text: 'T001 Algo', done: false, phase: null }
		]);
		expect(parseTasks('')).toEqual([]);
		expect(parseTasks('# Tasks\n\nSin tareas todavía.\n')).toEqual([]);
	});

	it('acepta finales de línea CRLF', () => {
		expect(parseTasks('## Fase\r\n- [x] T001 Hecha\r\n')).toEqual([
			{ text: 'T001 Hecha', done: true, phase: 'Fase' }
		]);
	});

	it('un bloque ``` no se cierra con ~~~ ni con una marca con texto', () => {
		const md = ['```md', '~~~', '```js', '- [ ] dentro', '```', '- [ ] fuera'].join('\n');
		expect(parseTasks(md).map((i) => i.text)).toEqual(['fuera']);
	});

	it('un bloque sin cerrar oculta el resto del archivo', () => {
		expect(parseTasks('- [ ] antes\n```\n- [ ] después')).toHaveLength(1);
	});
});
