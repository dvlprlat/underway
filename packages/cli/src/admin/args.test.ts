import { describe, expect, it, vi } from 'vitest';
import { run } from '../index.ts';
import { ADMIN_USAGE, parseAdminCli, parseAdminOptions } from './args.ts';

describe('parseAdminCli (base)', () => {
	it('rechaza falta de subcomando o subcomando desconocido con ayuda de admin y sin llamar a fetch', async () => {
		const fakeFetch = vi.fn<typeof fetch>();
		for (const args of [['admin'], ['admin', 'inventado'], ['admin', 'cliente', 'borrar']]) {
			const res = await run(args, {
				env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
				fetch: fakeFetch
			});
			expect(res.code).toBe(1);
			expect(res.stderr).toContain('Uso de administración');
			expect(res.stderr).toContain('underway admin usuario admin');
		}
		expect(fakeFetch).not.toHaveBeenCalled();
	});

	it('parseAdminOptions rechaza opciones desconocidas y argumentos posicionales de más', () => {
		const unknown = parseAdminOptions(['--extra', '1'], { email: { type: 'string' } });
		expect(unknown.ok).toBe(false);
		if (!unknown.ok) {
			expect(unknown.error.kind).toBe('usage-error');
			if (unknown.error.kind === 'usage-error') {
				expect(unknown.error.message).toContain('--extra');
				expect(unknown.error.usage).toBe(ADMIN_USAGE);
			}
		}

		const extraPos = parseAdminOptions(['sobra'], { email: { type: 'string' } });
		expect(extraPos.ok).toBe(false);
		if (!extraPos.ok && extraPos.error.kind === 'usage-error') {
			expect(extraPos.error.message).toContain('sobra');
		}
	});

	it('ADMIN_USAGE lista los 14 comandos de administración', () => {
		const commands = [
			'admin usuario admin',
			'admin cliente crear',
			'admin cliente renombrar',
			'admin proyecto crear',
			'admin proyecto renombrar',
			'admin proyecto estado',
			'admin proyecto listar',
			'admin invitar',
			'admin quitar',
			'admin miembros',
			'admin token crear',
			'admin token listar',
			'admin token revocar',
			'admin spec reiniciar'
		];
		for (const cmd of commands) {
			expect(ADMIN_USAGE).toContain(cmd);
		}
		expect(parseAdminCli([]).kind).toBe('usage-error');
	});
});
