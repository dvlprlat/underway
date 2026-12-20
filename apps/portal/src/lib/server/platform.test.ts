// `getGithubDeps` (spec 009) con el sustituto de `cloudflare:workers` de las pruebas.
import { afterEach, describe, expect, it } from 'vitest';
import { env, flushWaitUntil, resetTestEnv } from '#lib/server/testing/cloudflare-workers.js';
import { getGithubDeps } from './platform.js';

afterEach(() => resetTestEnv());

const GITHUB = {
	GITHUB_APP_CLIENT_ID: 'Iv23prueba',
	GITHUB_APP_SLUG: 'avances-prueba',
	GITHUB_APP_PRIVATE_KEY: 'llave-de-prueba',
	GITHUB_WEBHOOK_SECRET: 'secreto-de-prueba'
};

describe('getGithubDeps', () => {
	it('sin las piezas de GitHub, config es null', () => {
		Object.assign(env, { DB: {} as D1Database, GITHUB_APP_CLIENT_ID: '', GITHUB_APP_SLUG: '' });
		expect(getGithubDeps().config).toBeNull();
	});

	it('con las cuatro piezas, config llena y waitUntil del Worker', async () => {
		Object.assign(env, { DB: {} as D1Database, ...GITHUB });
		const deps = getGithubDeps();
		expect(deps.config).toMatchObject({ clientId: 'Iv23prueba', slug: 'avances-prueba' });
		expect(typeof deps.now()).toBe('number');
		let ran = false;
		deps.waitUntil(
			Promise.resolve().then(() => {
				ran = true;
			})
		);
		await flushWaitUntil();
		expect(ran).toBe(true);
	});
});
