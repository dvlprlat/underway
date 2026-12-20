// FR-017 y FR-018: templates/avances.mjs corresponde al código actual y corre sin node_modules.
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pkg from '../package.json' with { type: 'json' };
import { buildBundle, HEADER, OUTPUT } from '../scripts/bundle.ts';
import { TempRepo } from './git-repo.test-helper.ts';

describe('templates/avances.mjs', () => {
	it('es idéntico a lo que genera pnpm bundle con el código actual', async () => {
		const built = await buildBundle();
		const committed = existsSync(OUTPUT) ? readFileSync(OUTPUT, 'utf8') : '';
		if (built !== committed) {
			throw new Error('templates/avances.mjs está desactualizado. Corre pnpm bundle');
		}
		expect(committed.split('\n')[0]).toBe(HEADER);
	});

	it('lleva al final los avisos de licencia de Underway, yaml y zod', () => {
		const committed = readFileSync(OUTPUT, 'utf8');
		expect(committed).toContain('// --- Underway ---');
		expect(committed).toContain('// Copyright (c) 2026 Mauricio Victoria');
		expect(committed).toMatch(/^\/\/ --- yaml \d+\.\d+\.\d+ ---$/m);
		expect(committed).toMatch(/^\/\/ --- zod \d+\.\d+\.\d+ ---$/m);
		expect(committed.match(/^\/\/ Copyright/gm)).toHaveLength(3);
	});
});

describe('templates/avances.mjs en un directorio sin dependencias', () => {
	let dir: string;
	let script: string;
	let repo: TempRepo;

	beforeAll(() => {
		dir = mkdtempSync(path.join(tmpdir(), 'avances-bundle-'));
		script = path.join(dir, 'avances.mjs');
		copyFileSync(OUTPUT, script);
		repo = TempRepo.create();
		repo
			.write(
				'.avances.yml',
				'proyecto: demo\netapas:\n  - nombre: Base\n    specs:\n      - id: 001-setup\n        titulo: Servidor\n'
			)
			.write('specs/001-setup/spec.md', '# Spec\n')
			.write(
				'specs/001-setup/tasks.md',
				'## Phase 1\n- [x] T001 Crear base en src/db.ts\n- [ ] T002 [P] Configurar CI\n'
			)
			.commit('init');
	});
	afterAll(() => {
		rmSync(dir, { recursive: true, force: true });
		repo.dispose();
	});

	const node = (cwd: string, ...args: string[]) =>
		spawnSync(process.execPath, [script, ...args], {
			cwd,
			encoding: 'utf8',
			env: { PATH: process.env.PATH, HOME: process.env.HOME }
		});

	it('no hay node_modules ni package.json junto al archivo', () => {
		expect(existsSync(path.join(dir, 'node_modules'))).toBe(false);
		expect(existsSync(path.join(dir, 'package.json'))).toBe(false);
	});

	it('la primera línea dice la versión y --version imprime la misma', () => {
		expect(readFileSync(script, 'utf8').split('\n')[0]).toBe(
			`// underway ${pkg.version} · generado desde packages/cli · no editar a mano`
		);
		expect(
			execFileSync(process.execPath, [script, '--version'], { cwd: dir, encoding: 'utf8' })
		).toBe(`${pkg.version}\n`);
	});

	it('validar funciona', () => {
		const result = node(repo.dir, 'validar');
		expect(result.status).toBe(0);
		expect(result.stdout).toBe('Configuración válida: 1 spec en 1 etapa.\n');
	});

	it('push --dry-run imprime el envío', () => {
		const result = node(repo.dir, 'push', '--all', '--dry-run');
		expect(result.status, result.stderr).toBe(0);
		const payload = JSON.parse(result.stdout) as {
			specs: { id: string; tasks: unknown; items: unknown }[];
		};
		expect(payload.specs[0]).toMatchObject({
			id: '001-setup',
			tasks: { total: 2, done: 1 },
			items: [
				{ text: 'Crear base', done: true, phase: 'Phase 1' },
				{ text: 'Configurar CI', done: false, phase: 'Phase 1' }
			]
		});
	});
});
