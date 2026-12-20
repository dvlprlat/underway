import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { formatIssues, formatPath, issuesToLines } from './issues.ts';

function issuesOf(schema: z.ZodType, data: unknown) {
	const result = schema.safeParse(data);
	if (result.success) throw new Error('se esperaba un error');
	return formatIssues(result.error.issues);
}

describe('formatPath', () => {
	it('arma rutas con índices', () => {
		expect(formatPath(['etapas', 1, 'specs', 0, 'id'])).toBe('etapas[1].specs[0].id');
		expect(formatPath([])).toBe('');
		expect(formatPath([2, 'a'])).toBe('[2].a');
	});
});

describe('formatIssues', () => {
	const schema = z.strictObject({
		nombre: z.string().min(1).max(3),
		fecha: z.iso.date().optional(),
		n: z.number().int().min(0).max(10),
		version: z.literal(1),
		estado: z.enum(['activo', 'terminado']),
		lista: z.array(z.string()).min(1),
		bandera: z.boolean(),
		chequeo: z.string().refine((v) => v === 'ok', { message: 'debe decir ok' })
	});

	it('traduce cada código a español con la ruta', () => {
		const issues = issuesOf(schema, {
			nombre: 'abcd',
			fecha: '2026-02-30',
			n: 11,
			version: 2,
			estado: 'otro',
			lista: [],
			bandera: 'yes',
			chequeo: 'no',
			extra: 1
		});
		expect(issues).toEqual([
			{ path: 'nombre', message: 'debe tener como máximo 3 caracteres' },
			{ path: 'fecha', message: 'fecha inválida: usa AAAA-MM-DD con una fecha que exista' },
			{ path: 'n', message: 'debe ser 10 o menos' },
			{ path: 'version', message: 'debe ser 1' },
			{ path: 'estado', message: 'debe ser uno de: "activo", "terminado"' },
			{ path: 'lista', message: 'debe tener al menos un elemento' },
			{ path: 'bandera', message: 'debe ser true o false' },
			{ path: 'chequeo', message: 'debe decir ok' },
			{ path: '', message: 'clave desconocida: extra' }
		]);
	});

	it('distingue un campo ausente de un tipo equivocado', () => {
		const issues = issuesOf(z.object({ a: z.string(), b: z.string() }), { b: 3 });
		expect(issues).toEqual([
			{ path: 'a', message: 'es obligatorio' },
			{ path: 'b', message: 'debe ser texto' }
		]);
	});

	it('cuenta mínimos de texto, enteros y rutas anidadas', () => {
		const nested = z.object({ etapas: z.array(z.object({ nombre: z.string().min(1) })) });
		expect(issuesOf(nested, { etapas: [{ nombre: 'a' }, { nombre: '' }] })).toEqual([
			{ path: 'etapas[1].nombre', message: 'no puede estar vacío' }
		]);
		expect(issuesOf(z.number().int(), 1.5)).toEqual([
			{ path: '', message: 'debe ser un número entero' }
		]);
		expect(issuesOf(z.number().min(0), -1)).toEqual([{ path: '', message: 'debe ser 0 o más' }]);
	});

	it('issuesToLines pone la ruta antes del mensaje', () => {
		expect(
			issuesToLines([
				{ path: 'a.b', message: 'x' },
				{ path: '', message: 'y' }
			])
		).toEqual(['a.b: x', 'y']);
	});
});
