// Acuerdo A2: en Vitest, `cloudflare:workers` resuelve al módulo falso por el alias de vite.config.ts.
import { env, waitUntil } from 'cloudflare:workers';
import { afterEach, describe, expect, it } from 'vitest';
import * as fake from './cloudflare-workers.js';

afterEach(() => {
	fake.resetTestEnv();
});

describe('alias de cloudflare:workers en pruebas', () => {
	it('env es el mismo objeto mutable del módulo falso', () => {
		expect(env).toBe(fake.env);
		(fake.env as unknown as Record<string, unknown>).PUBLIC_ORIGIN = 'http://prueba';
		expect(env.PUBLIC_ORIGIN).toBe('http://prueba');
	});

	it('waitUntil guarda las promesas para esperarlas después', async () => {
		let done = false;
		waitUntil(
			Promise.resolve().then(() => {
				done = true;
			})
		);
		expect(fake.pendingWaitUntil()).toHaveLength(1);
		await fake.flushWaitUntil();
		expect(done).toBe(true);
		expect(fake.pendingWaitUntil()).toHaveLength(0);
	});
});
