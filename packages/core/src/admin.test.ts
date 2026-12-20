import { describe, expect, it } from 'vitest';
import {
	ADMIN_ERROR_CODES,
	clientSlugSchema,
	createClientBodySchema,
	createProjectBodySchema,
	DISPLAY_NAME_MAX_LENGTH,
	displayNameSchema,
	emptyBodySchema,
	memberBodySchema,
	PROJECT_STATUS_VALUES,
	renameBodySchema,
	updateProjectBodySchema
} from './admin.ts';

describe('displayNameSchema', () => {
	it('recorta espacios al borde y acepta hasta 120 caracteres', () => {
		expect(displayNameSchema.parse('  Ejemplo S.A.  ')).toBe('Ejemplo S.A.');
		const max = 'a'.repeat(DISPLAY_NAME_MAX_LENGTH);
		expect(displayNameSchema.parse(max)).toBe(max);
	});

	it('rechaza vacío, solo espacios y más de 120 caracteres', () => {
		expect(displayNameSchema.safeParse('').success).toBe(false);
		expect(displayNameSchema.safeParse('   ').success).toBe(false);
		expect(displayNameSchema.safeParse('a'.repeat(DISPLAY_NAME_MAX_LENGTH + 1)).success).toBe(
			false
		);
	});

	it('rechaza saltos de línea', () => {
		expect(displayNameSchema.safeParse('Línea 1\nLínea 2').success).toBe(false);
		expect(displayNameSchema.safeParse('Línea 1\r\nLínea 2').success).toBe(false);
		expect(displayNameSchema.safeParse('Línea 1\rLínea 2').success).toBe(false);
	});
});

describe('clientSlugSchema', () => {
	it('acepta minúsculas, números y guiones simples de hasta 64 caracteres', () => {
		expect(clientSlugSchema.parse('ejemplo-123')).toBe('ejemplo-123');
		expect(clientSlugSchema.parse('a'.repeat(64))).toBe('a'.repeat(64));
	});

	it('rechaza mayúsculas, espacios, acentos y más de 64 caracteres', () => {
		expect(clientSlugSchema.safeParse('Ejemplo').success).toBe(false);
		expect(clientSlugSchema.safeParse('mi cliente').success).toBe(false);
		expect(clientSlugSchema.safeParse('niño').success).toBe(false);
		expect(clientSlugSchema.safeParse('a'.repeat(65)).success).toBe(false);
		expect(clientSlugSchema.safeParse('-malo').success).toBe(false);
		expect(clientSlugSchema.safeParse('doble--guion').success).toBe(false);
	});
});

describe('esquemas de cuerpos de administración', () => {
	it('createClientBodySchema valida y rechaza claves desconocidas', () => {
		expect(createClientBodySchema.parse({ slug: 'ejemplo', name: '  Ejemplo S.A. ' })).toEqual({
			slug: 'ejemplo',
			name: 'Ejemplo S.A.'
		});
		expect(
			createClientBodySchema.safeParse({ slug: 'ejemplo', name: 'Ejemplo', extra: true }).success
		).toBe(false);
	});

	it('renameBodySchema valida y rechaza claves desconocidas', () => {
		expect(renameBodySchema.parse({ name: '  Nuevo  ' })).toEqual({ name: 'Nuevo' });
		expect(renameBodySchema.safeParse({ name: 'Nuevo', slug: 'otro' }).success).toBe(false);
	});

	it('createProjectBodySchema valida y rechaza claves desconocidas', () => {
		expect(
			createProjectBodySchema.parse({
				clientSlug: 'ejemplo',
				slug: 'tienda',
				name: ' Tienda en línea '
			})
		).toEqual({ clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda en línea' });
		expect(
			createProjectBodySchema.safeParse({
				clientSlug: 'ejemplo',
				slug: 'tienda',
				name: 'Tienda',
				status: 'active'
			}).success
		).toBe(false);
	});

	it('updateProjectBodySchema exige al menos status o name y rechaza {} o claves desconocidas', () => {
		expect(updateProjectBodySchema.safeParse({}).success).toBe(false);
		expect(updateProjectBodySchema.parse({ status: 'finished' })).toEqual({ status: 'finished' });
		expect(updateProjectBodySchema.parse({ name: '  Tienda  ' })).toEqual({ name: 'Tienda' });
		expect(updateProjectBodySchema.parse({ status: 'active', name: 'Tienda' })).toEqual({
			status: 'active',
			name: 'Tienda'
		});
		expect(updateProjectBodySchema.safeParse({ status: 'activo' }).success).toBe(false);
		expect(updateProjectBodySchema.safeParse({ status: 'active', extra: 1 }).success).toBe(false);
	});

	it('memberBodySchema valida email como texto y rechaza claves desconocidas', () => {
		expect(memberBodySchema.parse({ email: 'ana@example.com' })).toEqual({
			email: 'ana@example.com'
		});
		expect(memberBodySchema.safeParse({}).success).toBe(false);
		expect(memberBodySchema.safeParse({ email: 'ana@example.com', extra: 1 }).success).toBe(false);
	});

	it('emptyBodySchema acepta {} y rechaza cualquier clave', () => {
		expect(emptyBodySchema.parse({})).toEqual({});
		expect(emptyBodySchema.safeParse({ foo: 'bar' }).success).toBe(false);
	});

	it('declara los 14 códigos de error y los dos estados de proyecto', () => {
		expect(ADMIN_ERROR_CODES).toHaveLength(14);
		expect(PROJECT_STATUS_VALUES).toEqual(['active', 'finished']);
	});
});
