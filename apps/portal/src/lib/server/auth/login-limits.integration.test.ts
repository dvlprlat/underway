// US3: límites por IP y por correo del login (T039, decisiones T30 y T34).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestD1, type TestD1 } from '../testing/d1.js';
import { insertUser } from '../testing/access-fixtures.js';
import { flushWaitUntil, resetTestEnv } from '../testing/cloudflare-workers.js';
import { createMailbox } from '../testing/mailbox.js';
import {
	createLoginHarness,
	formHeaders,
	nextIp,
	type LoginHarness
} from '../testing/login-helpers.js';
import { requestCode, verifyCode } from './login.js';

describe('US3 · límites del login', () => {
	let d1: TestD1;
	let h: LoginHarness;
	const mailbox = createMailbox();

	beforeAll(async () => {
		d1 = await createTestD1();
		h = createLoginHarness(d1.db, mailbox);
		await insertUser(d1.db, { email: 'limite@example.com' });
	});
	afterAll(() => d1.dispose());
	beforeEach(async () => {
		// El envío del código va en waitUntil: se espera el de la prueba anterior antes de vaciar el
		// buzón, o llega tarde y aparece en la siguiente (resetTestEnv descarta sin esperar).
		await flushWaitUntil();
		resetTestEnv();
		mailbox.clear();
	});

	const request = (email: string, ip = nextIp()) =>
		requestCode({ ...h, email, ip, headers: formHeaders(ip) });
	const verify = (email: string, code: string, ip = nextIp()) =>
		verifyCode({ ...h, email, code, ip, headers: formHeaders(ip) });

	it('la cuarta solicitud del mismo correo en una hora, desde IPs distintas, se rechaza y no envía correo', async () => {
		for (let i = 0; i < 3; i += 1) {
			expect((await request('limite@example.com')).status).toBe('ok');
		}
		await flushWaitUntil();
		expect(mailbox.messagesTo('limite@example.com')).toHaveLength(3);
		mailbox.clear();
		expect(await request('limite@example.com')).toEqual({
			status: 'rate_limited',
			email: 'limite@example.com'
		});
		await flushWaitUntil();
		expect(mailbox.messages).toEqual([]);
	});

	it('el tope por correo cuenta igual para un correo no invitado, con el mismo resultado', async () => {
		for (let i = 0; i < 3; i += 1) {
			expect((await request('desconocido@example.com')).status).toBe('ok');
		}
		expect(await request('desconocido@example.com')).toEqual({
			status: 'rate_limited',
			email: 'desconocido@example.com'
		});
	});

	it('el correo se normaliza antes de contar', async () => {
		for (const variant of ['otra@example.com', ' OTRA@example.com', 'Otra@Example.com ']) {
			expect((await request(variant)).status).toBe('ok');
		}
		expect((await request('otra@EXAMPLE.com')).status).toBe('rate_limited');
	});

	it('la cuarta solicitud desde la misma IP en 60 s se rechaza', async () => {
		const ip = nextIp();
		for (let i = 0; i < 3; i += 1) {
			expect((await request(`ip${i}@example.com`, ip)).status).toBe('ok');
		}
		expect((await request('ip3@example.com', ip)).status).toBe('rate_limited');
	});

	it('si la IP ya está rechazada no se consume el contador del correo', async () => {
		const ip = nextIp();
		for (let i = 0; i < 3; i += 1) await request(`relleno${i}@example.com`, ip);
		expect((await request('intacto@example.com', ip)).status).toBe('rate_limited');
		// El correo conserva sus 3 solicitudes desde otras redes.
		for (let i = 0; i < 3; i += 1) {
			expect((await request('intacto@example.com')).status).toBe('ok');
		}
		expect((await request('intacto@example.com')).status).toBe('rate_limited');
	});

	it('la sexta verificación desde la misma IP en 60 s se rechaza', async () => {
		const ip = nextIp();
		for (let i = 0; i < 5; i += 1) {
			expect(await verify(`v${i}@example.com`, '123456', ip)).toEqual({ status: 'invalid_code' });
		}
		expect(await verify('v5@example.com', '123456', ip)).toEqual({ status: 'rate_limited' });
	});

	it('una verificación rechazada por límite no consume un intento del código', async () => {
		await insertUser(d1.db, { email: 'paciente@example.com' });
		expect((await request('paciente@example.com')).status).toBe('ok');
		await flushWaitUntil();
		const code = mailbox.lastCodeFor('paciente@example.com') ?? '';
		const ip = nextIp();
		for (let i = 0; i < 5; i += 1) await verify(`x${i}@example.com`, '000000', ip);
		expect(await verify('paciente@example.com', code, ip)).toEqual({ status: 'rate_limited' });
		expect((await verify('paciente@example.com', code)).status).toBe('ok');
	});
});
