import { describe, expect, it } from 'vitest';
import { avancesConfigSchema, type AvancesConfigInput } from './config.ts';
import { formatIssues } from './issues.ts';

const base = (): AvancesConfigInput => ({
	proyecto: 'tienda-cliente-x',
	etapas: [
		{
			nombre: 'Base del sitio',
			fecha_estimada: '2026-12-20',
			specs: [
				{ id: '001-setup', titulo: 'Preparar el servidor', tecnico: true },
				{ id: '002-catalogo', titulo: 'Catálogo de productos', detalle: false }
			]
		},
		{ nombre: 'Venta', specs: [{ id: '003-carrito', titulo: 'Carrito' }] }
	],
	pendientes_cliente: [{ que: 'Logotipo en alta resolución', desde: '2026-12-10' }]
});

function errors(input: unknown) {
	const result = avancesConfigSchema.safeParse(input);
	if (result.success) throw new Error('se esperaba un error');
	return formatIssues(result.error.issues);
}

describe('avancesConfigSchema', () => {
	it('acepta el ejemplo de §2 y aplica valores por defecto', () => {
		const config = avancesConfigSchema.parse(base());
		expect(config.estado).toBe('activo');
		expect(config.etapas[0]!.specs[0]).toEqual({
			id: '001-setup',
			titulo: 'Preparar el servidor',
			tecnico: true,
			detalle: false
		});
		expect(config.etapas[0]!.specs[1]).toMatchObject({ tecnico: false, detalle: false });
		expect(config.etapas[1]!.specs[0]).toMatchObject({ tecnico: false, detalle: true });
		expect(config.etapas[1]).not.toHaveProperty('fecha_estimada');
	});

	it('tecnico: true fuerza detalle: false aunque diga true', () => {
		const input = base();
		input.etapas[0]!.specs[0] = { id: '001-setup', titulo: 'X', tecnico: true, detalle: true };
		expect(avancesConfigSchema.parse(input).etapas[0]!.specs[0]!.detalle).toBe(false);
	});

	it('la salida normalizada es idempotente al validarla de nuevo', () => {
		const once = avancesConfigSchema.parse(base());
		const twice = avancesConfigSchema.parse(JSON.parse(JSON.stringify(once)));
		expect(twice).toEqual(once);
	});

	it('rechaza fechas imposibles o en otro formato', () => {
		const input = base();
		input.etapas[0]!.fecha_estimada = '2026-02-30';
		input.pendientes_cliente = [{ que: 'Logo', desde: '20-12-2026' }];
		expect(errors(input).map((e) => e.path)).toEqual([
			'etapas[0].fecha_estimada',
			'pendientes_cliente[0].desde'
		]);
	});

	it('rechaza una clave desconocida (por ejemplo, un error de dedo)', () => {
		const input = { ...base(), etapas: [{ ...base().etapas[0]!, fecha_estimda: '2026-12-20' }] };
		expect(errors(input)).toEqual([
			{ path: 'etapas[0]', message: 'clave desconocida: fecha_estimda' }
		]);
	});

	it('rechaza un id repetido en dos etapas, con la ruta del repetido', () => {
		const input = base();
		input.etapas[1]!.specs.push({ id: '001-setup', titulo: 'Otra vez' });
		expect(errors(input)).toEqual([
			{
				path: 'etapas[1].specs[1].id',
				message: 'id repetido: "001-setup" (ya aparece en etapas[0].specs[0].id)'
			}
		]);
	});

	it('rechaza nombres de etapa repetidos', () => {
		const input = base();
		input.etapas[1]!.nombre = 'Base del sitio';
		expect(errors(input)[0]).toMatchObject({ path: 'etapas[1].nombre' });
	});

	it('rechaza un proyecto con mayúsculas y una etapa sin specs', () => {
		const input = base();
		input.proyecto = 'Tienda';
		input.etapas[1]!.specs = [];
		expect(errors(input)).toEqual([
			{
				path: 'proyecto',
				message: 'solo minúsculas, números y guiones simples (por ejemplo, tienda-cliente-x)'
			},
			{ path: 'etapas[1].specs', message: 'debe tener al menos un elemento' }
		]);
	});

	it('exige proyecto, etapas y títulos', () => {
		expect(errors({ etapas: [{ nombre: 'A', specs: [{ id: '001-a' }] }] })).toEqual([
			{ path: 'proyecto', message: 'es obligatorio' },
			{ path: 'etapas[0].specs[0].titulo', message: 'es obligatorio' }
		]);
		expect(errors({ proyecto: 'x' })).toEqual([{ path: 'etapas', message: 'es obligatorio' }]);
	});

	it('rechaza estado desconocido, tecnico no booleano e id con espacios', () => {
		const input = { ...base(), estado: 'pausado' } as unknown as AvancesConfigInput;
		input.etapas[1]!.specs = [{ id: '003 carrito', titulo: 'C', tecnico: 'yes' as never }];
		expect(errors(input).map((e) => e.path)).toEqual([
			'estado',
			'etapas[1].specs[0].id',
			'etapas[1].specs[0].tecnico'
		]);
	});

	it('acepta ids con fecha y puntos (Spec Kit también numera así)', () => {
		const input = base();
		input.etapas[1]!.specs = [{ id: '20261208-carrito.v2', titulo: 'C' }];
		expect(avancesConfigSchema.safeParse(input).success).toBe(true);
	});
});
