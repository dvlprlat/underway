// La estrategia de idioma vive en tres sitios que deben coincidir (spec 014, handoff): `vite.config.ts` (dev y
// build), el script `paraglide` de package.json (lo que corren `check` y `test`, porque el compilador por línea
// de comandos no lee Vite) y el hook del servidor. Si uno cambia sin los otros, `pnpm check` compilaría un
// runtime distinto del que usan `dev` y el build. Esta prueba lee los archivos y compara los valores.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { strategy as compiled } from '#lib/paraglide/runtime.js';

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const EXPECTED = ['custom-instance', 'baseLocale'];

/** Los textos entre comillas de una lista `[...]`, en orden. */
const quoted = (list: string) => [...list.matchAll(/['"]([^'"]+)['"]/g)].map((found) => found[1]);

describe('la estrategia de idioma es la misma en los tres sitios', () => {
	it('vite.config.ts', () => {
		const found = /strategy:\s*\[([^\]]*)\]/.exec(read('../../../vite.config.ts'));
		expect(found, 'vite.config.ts no define `strategy: [...]`').not.toBeNull();
		expect(quoted(found?.[1] ?? '')).toEqual(EXPECTED);
	});

	it('el script `paraglide` de package.json', () => {
		const pkg = JSON.parse(read('../../../package.json')) as { scripts: Record<string, string> };
		const script = pkg.scripts.paraglide ?? '';
		const found = /--strategy((?:\s+[^\s-][^\s]*)+)/.exec(script);
		expect(found, 'el script `paraglide` no lleva `--strategy`').not.toBeNull();
		expect((found?.[1] ?? '').trim().split(/\s+/)).toEqual(EXPECTED);
	});

	it('el hook del servidor define la estrategia personalizada que usan los otros dos', () => {
		expect(read('../server/locale-hook.ts')).toContain(
			"defineCustomServerStrategy('custom-instance'"
		);
	});

	it('el runtime compilado (el que usa el portal) trae exactamente esa estrategia', () => {
		expect([...compiled]).toEqual(EXPECTED);
	});
});
