// La revisión CSRF de las form actions de SvelteKit compara el `Origin` del formulario con
// `paths.origin` (research R9). Esta prueba fija que ese valor es el origen público de producción y que
// coincide con `vars.PUBLIC_ORIGIN` de wrangler.jsonc, del que Better Auth toma `baseURL`.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), 'utf8');
const PRODUCTION_ORIGIN = 'https://avances.astel.mx';

describe('origen público', () => {
	it('paths.origin de vite.config.ts es el origen de producción', () => {
		const config = read('../vite.config.ts');
		expect(config).toMatch(/const PUBLIC_ORIGIN = 'https:\/\/avances\.astel\.mx';/);
		expect(config).toMatch(/paths:\s*\{[^}]*origin:\s*PUBLIC_ORIGIN/);
	});

	it('coincide con vars.PUBLIC_ORIGIN de wrangler.jsonc', () => {
		const wrangler = read('../wrangler.jsonc');
		const match = /"PUBLIC_ORIGIN":\s*"([^"]+)"/.exec(wrangler);
		expect(match?.[1]).toBe(PRODUCTION_ORIGIN);
	});
});
