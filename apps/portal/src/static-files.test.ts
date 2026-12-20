import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), 'utf8');

describe('archivos estáticos', () => {
	it('robots.txt prohíbe todo', () => {
		expect(read('../static/robots.txt')).toBe('User-agent: *\nDisallow: /\n');
	});

	it('_headers aplica las tres cabeceras a todos los archivos estáticos', () => {
		// adapter-cloudflare 9 lee `_headers` de la raíz del proyecto (no de static/) y lo copia a la
		// salida, agregando sus reglas para /_app/*.
		const lines = read('../_headers')
			.split('\n')
			.map((l) => l.trim())
			.filter((l) => l && !l.startsWith('#'));
		expect(lines).toEqual([
			'/*',
			'X-Robots-Tag: noindex',
			'Referrer-Policy: same-origin',
			'X-Content-Type-Options: nosniff'
		]);
	});
});
