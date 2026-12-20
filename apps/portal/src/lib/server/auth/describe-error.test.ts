import { describe, expect, it } from 'vitest';
import { describeError } from './index.js';

describe('describeError', () => {
	it('quita correos y códigos de 6 dígitos del mensaje', () => {
		const error = new Error(
			'No se pudo entregar a ana.perez@example.com (código 123456, id 1234567)'
		);
		expect(describeError(error)).toBe(
			'Error: No se pudo entregar a <correo> (código <código>, id 1234567)'
		);
	});

	it('no expone valores que no son Error', () => {
		expect(describeError({ email: 'ana@example.com' })).toBe('error desconocido');
		expect(describeError('123456')).toBe('error desconocido');
	});

	it('corta los parámetros de una consulta que falló: traen lo que se escribió', () => {
		const error = new Error(
			'Failed query: update "projects" set "name" = ? where "projects"."slug" = ?\nparams: Nombre privado,demo'
		);
		expect(describeError(error)).toBe(
			'Error: Failed query: update "projects" set "name" = ? where "projects"."slug" = ?'
		);
	});
});
