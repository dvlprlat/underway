import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import pkg from '../package.json' with { type: 'json' };
import { run, VERSION } from './index.ts';

describe('underway --version', () => {
	it('responde con la versión de package.json (0.3.0 desde 010)', async () => {
		const result = await run(['--version']);
		expect(result.code).toBe(0);
		expect(result.stdout.trim()).toBe(pkg.version);
		expect(VERSION).toBe('0.3.0');
	});

	it('sin comando: uso en español y código 1', async () => {
		const result = await run([]);
		expect(result.code).toBe(1);
		expect(result.stderr).toContain('Falta el comando.');
		expect(result.stderr).toContain('underway push [--all] [--base <sha>] [--dry-run]');
	});

	it('se ejecuta como binario con Node', () => {
		const entry = fileURLToPath(new URL('./index.ts', import.meta.url));
		const out = execFileSync(process.execPath, [entry, '--version'], { encoding: 'utf8' });
		expect(out.trim()).toBe(pkg.version);
	});
});
