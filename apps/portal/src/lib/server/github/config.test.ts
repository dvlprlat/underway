import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { installUrl, readGithubAppConfig } from './config.js';

const FULL = {
	GITHUB_APP_CLIENT_ID: 'Iv23prueba',
	GITHUB_APP_SLUG: 'avances-prueba',
	GITHUB_APP_PRIVATE_KEY: '-----BEGIN RSA PRIVATE KEY-----\nAAA\n-----END RSA PRIVATE KEY-----',
	GITHUB_WEBHOOK_SECRET: 'secreto-de-prueba'
};

describe('readGithubAppConfig', () => {
	it('con las cuatro piezas devuelve la configuración', () => {
		expect(readGithubAppConfig(FULL)).toEqual({
			clientId: 'Iv23prueba',
			slug: 'avances-prueba',
			privateKey: FULL.GITHUB_APP_PRIVATE_KEY,
			webhookSecret: 'secreto-de-prueba'
		});
	});

	it.each(Object.keys(FULL))('sin %s devuelve null', (key) => {
		const env: Record<string, unknown> = { ...FULL };
		delete env[key];
		expect(readGithubAppConfig(env)).toBeNull();
	});

	it.each(Object.keys(FULL))('con %s vacía o solo espacios devuelve null', (key) => {
		expect(readGithubAppConfig({ ...FULL, [key]: '' })).toBeNull();
		expect(readGithubAppConfig({ ...FULL, [key]: '  \n' })).toBeNull();
	});

	it('ignora valores que no son texto', () => {
		expect(readGithubAppConfig({ ...FULL, GITHUB_APP_SLUG: 7 })).toBeNull();
	});

	it('quita espacios y saltos de línea al borde (un secreto pegado con salto final)', () => {
		const config = readGithubAppConfig({ ...FULL, GITHUB_WEBHOOK_SECRET: 'abc\n' });
		expect(config?.webhookSecret).toBe('abc');
	});

	it('no deja ver las secretas al serializar o inspeccionar', () => {
		const config = readGithubAppConfig(FULL);
		expect(JSON.stringify(config)).not.toContain('secreto-de-prueba');
		expect(JSON.stringify(config)).not.toContain('PRIVATE KEY');
		expect(inspect(config)).not.toContain('secreto-de-prueba');
		expect(inspect(config)).not.toContain('PRIVATE KEY');
	});
});

describe('installUrl', () => {
	it('arma el enlace de instalación con el nombre corto y state opcional', () => {
		expect(installUrl({ slug: 'avances-astel' })).toBe(
			'https://github.com/apps/avances-astel/installations/new'
		);
		expect(installUrl({ slug: 'avances-astel' }, 'tienda-en-linea')).toBe(
			'https://github.com/apps/avances-astel/installations/new?state=tienda-en-linea'
		);
	});
});
