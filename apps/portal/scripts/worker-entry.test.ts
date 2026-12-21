// Pruebas de `scripts/worker-entry.ts` (T011).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { applyWorkerEntry, ENTRY_JS, transpileWorkerEntry } from './worker-entry.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
	const dir = mkdtempSync(path.join(tmpdir(), 'underway-worker-entry-'));
	tempDirs.push(dir);
	return dir;
}

afterEach(() => {
	while (tempDirs.length > 0) {
		const dir = tempDirs.pop();
		if (dir) rmSync(dir, { recursive: true, force: true });
	}
});

describe('scripts/worker-entry.ts (T011)', () => {
	it('cambia main a entry.js, escribe entry.js y transpila worker-entry.js ejecutable', async () => {
		const dir = makeTempDir();
		writeFileSync(
			path.join(dir, 'wrangler.json'),
			JSON.stringify({ name: 'avances', main: 'index.js', no_bundle: true }, null, 2)
		);
		writeFileSync(
			path.join(dir, 'index.js'),
			'export default { fetch: () => new Response("ok") };\n'
		);

		applyWorkerEntry(dir);

		const updated = JSON.parse(readFileSync(path.join(dir, 'wrangler.json'), 'utf8')) as {
			main: string;
			no_bundle: boolean;
		};
		expect(updated.main).toBe('entry.js');
		expect(updated.no_bundle).toBe(true);
		expect(readFileSync(path.join(dir, 'entry.js'), 'utf8')).toBe(ENTRY_JS);

		// Comprueba que el entry.js generado carga en ESM puro (sin transpilador) y expone fetch + scheduled.
		const mod = (await import(pathToFileURL(path.join(dir, 'entry.js')).href)) as {
			default: { fetch: unknown; scheduled: unknown };
		};
		expect(typeof mod.default.fetch).toBe('function');
		expect(typeof mod.default.scheduled).toBe('function');
	});

	it('falla si no existe wrangler.json en la carpeta del Worker', () => {
		const dir = makeTempDir();
		expect(() => applyWorkerEntry(dir)).toThrow(/no existe/);
	});

	it('falla si main en wrangler.json no es index.js', () => {
		const dir = makeTempDir();
		writeFileSync(
			path.join(dir, 'wrangler.json'),
			JSON.stringify({ name: 'avances', main: 'otro.js' })
		);
		expect(() => applyWorkerEntry(dir)).toThrow(/se esperaba main "index\.js"/);

		writeFileSync(path.join(dir, 'wrangler.json'), JSON.stringify({ name: 'avances' }));
		expect(() => applyWorkerEntry(dir)).toThrow(/se esperaba main "index\.js"/);
	});

	it.each([
		['import relativo', "import { x } from './x.js'; export const a = x;"],
		['import de efecto', "import './side-effect.js'; export const a = 1;"],
		['re-export con from', "export { x } from './x.js';"],
		['re-export estrella con from', "export * from './x.js';"],
		['import dinámico', "export async function load() { return import('./x.js'); }"]
	])('falla si la salida transpilada contiene %s (P1-6)', (_label, source) => {
		expect(() => transpileWorkerEntry(source)).toThrow(
			/no puede contener imports|dependencias externas/i
		);
	});
});
