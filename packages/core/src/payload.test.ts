import { describe, expect, it } from 'vitest';
import { formatIssues } from './issues.ts';
import {
	ingestPayloadSchema,
	isSchemaVersionIssue,
	SCHEMA_VERSION_MESSAGE,
	type IngestPayload
} from './payload.ts';

// Ejemplo de §5.1, con una config válida en lugar del marcador.
const example = () => ({
	schemaVersion: 1,
	project: 'tienda-cliente-x',
	branch: '003-carrito',
	commit: 'a1b2c3d',
	baseCommit: '9f8e7d6',
	sentAt: '2026-12-15T18:04:00Z',
	full: false,
	config: {
		proyecto: 'tienda-cliente-x',
		etapas: [{ nombre: 'Venta', specs: [{ id: '003-carrito', titulo: 'Carrito' }] }]
	},
	specs: [
		{
			id: '003-carrito',
			files: { spec: true, plan: true, tasks: true },
			tasks: { total: 2, done: 1 },
			items: [
				{
					text: 'Crear el resumen del carrito',
					done: true,
					phase: 'Phase 3: User Story 1 - Carrito'
				},
				{ text: 'Cobrar', done: false, phase: null }
			]
		}
	] as Record<string, unknown>[]
});

const spec = (id: string, total = 0, done = 0) => ({
	id,
	files: { spec: true, plan: false, tasks: false },
	tasks: { total, done }
});

function paths(input: unknown) {
	const result = ingestPayloadSchema.safeParse(input);
	if (result.success) throw new Error('se esperaba un error');
	return formatIssues(result.error.issues);
}

describe('ingestPayloadSchema', () => {
	it('acepta el ejemplo de §5.1 y aplica defaults de la config', () => {
		const parsed: IngestPayload = ingestPayloadSchema.parse(example());
		expect(parsed.config?.estado).toBe('activo');
		expect(parsed.specs[0]!.items).toHaveLength(2);
	});

	it('acepta un envío sin config, sin items y con baseCommit null', () => {
		const input = { ...example(), baseCommit: null, specs: [spec('a', 3, 3)] } as Record<
			string,
			unknown
		>;
		delete input.config;
		expect(ingestPayloadSchema.safeParse(input).success).toBe(true);
		expect(ingestPayloadSchema.safeParse({ ...input, specs: [] }).success).toBe(true);
	});

	it('schemaVersion 2 → mensaje de actualizar el CLI', () => {
		const result = ingestPayloadSchema.safeParse({ ...example(), schemaVersion: 2 });
		expect(result.success).toBe(false);
		const issues = result.error!.issues;
		expect(isSchemaVersionIssue(issues)).toBe(true);
		expect(formatIssues(issues)).toEqual([
			{ path: 'schemaVersion', message: SCHEMA_VERSION_MESSAGE }
		]);
	});

	it('rechaza 501 specs y acepta 500', () => {
		const many = (n: number) => Array.from({ length: n }, (_, i) => spec(`s${i}`));
		expect(ingestPayloadSchema.safeParse({ ...example(), specs: many(500) }).success).toBe(true);
		expect(paths({ ...example(), specs: many(501) })).toEqual([
			{ path: 'specs', message: 'debe tener como máximo 500 elementos' }
		]);
	});

	it('rechaza total 10 001, done > total y negativos o decimales', () => {
		expect(paths({ ...example(), specs: [spec('a', 10_001, 0)] })).toEqual([
			{ path: 'specs[0].tasks.total', message: 'debe ser 10000 o menos' }
		]);
		expect(paths({ ...example(), specs: [spec('a', 2, 3)] })).toEqual([
			{ path: 'specs[0].tasks.done', message: 'no puede ser mayor que tasks.total (2)' }
		]);
		expect(paths({ ...example(), specs: [spec('a', -1, 1.5)] }).map((i) => i.path)).toEqual([
			'specs[0].tasks.total',
			'specs[0].tasks.done'
		]);
	});

	it('rechaza items incoherentes en longitud y en hechas', () => {
		const input = example();
		input.specs[0]!.tasks = { total: 3, done: 1 };
		expect(paths(input)).toEqual([
			{ path: 'specs[0].items', message: 'tiene 2 tareas y tasks.total dice 3' }
		]);
		const input2 = example();
		input2.specs[0]!.tasks = { total: 2, done: 2 };
		expect(paths(input2)).toEqual([
			{ path: 'specs[0].items', message: 'tiene 1 tareas hechas y tasks.done dice 2' }
		]);
	});

	it('rechaza texto de 501, texto vacío y fase de 301', () => {
		const input = example();
		input.specs[0]!.items = [
			{ text: 'x'.repeat(501), done: true, phase: null },
			{ text: '', done: false, phase: 'f'.repeat(301) }
		];
		expect(paths(input).map((i) => i.path)).toEqual([
			'specs[0].items[0].text',
			'specs[0].items[1].text',
			'specs[0].items[1].phase'
		]);
	});

	it('rechaza claves desconocidas, ids repetidos y commits que no son sha', () => {
		expect(paths({ ...example(), extra: true })).toEqual([
			{ path: '', message: 'clave desconocida: extra' }
		]);
		expect(paths({ ...example(), specs: [spec('a'), spec('a')] })).toEqual([
			{ path: 'specs[1].id', message: 'spec repetido en el envío: "a"' }
		]);
		expect(paths({ ...example(), commit: 'HEAD', baseCommit: 'abc' }).map((i) => i.path)).toEqual([
			'commit',
			'baseCommit'
		]);
	});

	it('rechaza una config inválida dentro del envío, con su ruta', () => {
		expect(
			paths({ ...example(), config: { proyecto: 'X', etapas: [] } }).map((i) => i.path)
		).toEqual(['config.proyecto', 'config.etapas']);
	});
});
