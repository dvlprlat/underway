import { describe, expect, it } from 'vitest';
import { parseCli } from './args.ts';

describe('parseCli', () => {
	it('--version y -v en cualquier posición', () => {
		expect(parseCli(['--version'])).toEqual({ kind: 'version' });
		expect(parseCli(['-v'])).toEqual({ kind: 'version' });
		expect(parseCli(['push', '-v'])).toEqual({ kind: 'version' });
	});

	it('validar', () => {
		expect(parseCli(['validar'])).toEqual({ kind: 'validar' });
	});

	it('push con y sin opciones', () => {
		expect(parseCli(['push'])).toEqual({ kind: 'push', all: false, base: null, dryRun: false });
		expect(parseCli(['push', '--all', '--dry-run', '--base', 'abc1234'])).toEqual({
			kind: 'push',
			all: true,
			base: 'abc1234',
			dryRun: true
		});
		expect(parseCli(['push', '--base=abc1234'])).toMatchObject({ base: 'abc1234' });
	});

	it('errores de uso en español', () => {
		expect(parseCli([])).toEqual({ kind: 'usage-error', message: 'Falta el comando.' });
		expect(parseCli(['enviar'])).toEqual({
			kind: 'usage-error',
			message: 'Comando desconocido: enviar'
		});
		expect(parseCli(['push', '--todo'])).toEqual({
			kind: 'usage-error',
			message: 'Opción desconocida: --todo'
		});
		expect(parseCli(['push', '--base'])).toMatchObject({ kind: 'usage-error' });
		expect(parseCli(['push', '--base', ''])).toEqual({
			kind: 'usage-error',
			message: '--base necesita un sha de commit.'
		});
		expect(parseCli(['validar', '--all'])).toMatchObject({ kind: 'usage-error' });
		expect(parseCli(['push', 'extra'])).toEqual({
			kind: 'usage-error',
			message: 'Argumento de más: extra'
		});
	});
});
