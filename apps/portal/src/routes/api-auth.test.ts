// El handler HTTP de Better Auth no se monta: /api/auth/* no existe en el portal (decisión T34).
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../', import.meta.url));

function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = `${dir}/${name}`;
		if (name === 'paraglide' || name === 'node_modules') return [];
		if (statSync(path).isDirectory()) return sourceFiles(path);
		return /\.(ts|js|svelte)$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
	});
}

describe('/api/auth/*', () => {
	it('no hay rutas bajo src/routes/api/auth (get-session, send-verification-otp, …)', () => {
		expect(existsSync(`${SRC}routes/api/auth`)).toBe(false);
	});

	it('hooks.server.ts no monta el handler de Better Auth', () => {
		const hooks = readFileSync(`${SRC}hooks.server.ts`, 'utf8');
		expect(hooks).not.toMatch(/svelteKitHandler|\.handler\s*\(/);
	});

	it('ningún archivo del portal llama a svelteKitHandler ni a auth.handler', () => {
		for (const file of sourceFiles(SRC.replace(/\/$/, ''))) {
			const code = readFileSync(file, 'utf8');
			expect(code, file).not.toMatch(/svelteKitHandler|better-auth\/svelte-kit|auth\.handler\s*\(/);
		}
	});
});
