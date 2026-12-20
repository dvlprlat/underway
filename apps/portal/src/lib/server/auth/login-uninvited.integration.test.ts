// US2: un correo no invitado no recibe nada y no se entera de que no existe (T034).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestD1, type TestD1 } from '../testing/d1.js';
import { countRows, insertUser } from '../testing/access-fixtures.js';
import { flushWaitUntil, resetTestEnv } from '../testing/cloudflare-workers.js';
import { createMailbox } from '../testing/mailbox.js';
import {
	createLoginHarness,
	formHeaders,
	nextIp,
	type LoginHarness
} from '../testing/login-helpers.js';
import { requestCode, verifyCode } from './login.js';

describe('US2 · correo no invitado', () => {
	let d1: TestD1;
	let h: LoginHarness;
	const mailbox = createMailbox();
	const INVITED = 'invitada@example.com';
	const STRANGER = 'nadie@example.com';

	beforeAll(async () => {
		d1 = await createTestD1();
		h = createLoginHarness(d1.db, mailbox);
		await insertUser(d1.db, { email: INVITED });
	});
	afterAll(() => d1.dispose());
	beforeEach(async () => {
		// El envío del código va en waitUntil: se espera el de la prueba anterior antes de vaciar el
		// buzón, o llega tarde y aparece en la siguiente (resetTestEnv descarta sin esperar).
		await flushWaitUntil();
		resetTestEnv();
		mailbox.clear();
	});

	const request = (email: string) => {
		const ip = nextIp();
		return requestCode({ ...h, email, ip, headers: formHeaders(ip) });
	};
	const verify = (email: string, code: string) => {
		const ip = nextIp();
		return verifyCode({ ...h, email, code, ip, headers: formHeaders(ip) });
	};

	it('pedir código da el mismo resultado para invitado y no invitado', async () => {
		const invited = await request(INVITED);
		const stranger = await request(STRANGER);
		expect(invited).toEqual({ status: 'ok', email: INVITED });
		expect(stranger).toEqual({ status: 'ok', email: STRANGER });
	});

	it('el no invitado no genera correo ni filas en user ni en verification', async () => {
		const usersBefore = await countRows(d1.db, 'user');
		await request(STRANGER);
		await flushWaitUntil();
		expect(mailbox.messagesTo(STRANGER)).toEqual([]);
		expect(mailbox.messages).toEqual([]);
		expect(await countRows(d1.db, 'user')).toBe(usersBefore);
		const pending = await d1.db
			.prepare('SELECT count(*) AS n FROM verification WHERE identifier LIKE ?')
			.bind(`%${STRANGER}%`)
			.first<{ n: number }>();
		expect(pending?.n).toBe(0);
	});

	it('verificar cualquier código como no invitado da invalid_code, igual que un código incorrecto de un invitado', async () => {
		await request(INVITED);
		await request(STRANGER);
		await flushWaitUntil();
		const right = mailbox.lastCodeFor(INVITED) ?? '';
		const wrong = right === '111111' ? '222222' : '111111';
		expect(await verify(INVITED, wrong)).toEqual({ status: 'invalid_code' });
		expect(await verify(STRANGER, wrong)).toEqual({ status: 'invalid_code' });
		expect(await verify(STRANGER, right)).toEqual({ status: 'invalid_code' });
		expect(await countRows(d1.db, 'session')).toBe(0);
	});

	it('tras 4 intentos el no invitado sigue viendo invalid_code, igual que el invitado (T35)', async () => {
		await request(INVITED);
		await request(STRANGER);
		await flushWaitUntil();
		const right = mailbox.lastCodeFor(INVITED) ?? '';
		const wrong = right === '111111' ? '222222' : '111111';
		const invited = [];
		const stranger = [];
		for (let i = 0; i < 3; i += 1) {
			invited.push(await verify(INVITED, wrong));
			stranger.push(await verify(STRANGER, wrong));
		}
		// Cuarto intento: el invitado escribe el código correcto, pero ya agotó sus 3 intentos.
		invited.push(await verify(INVITED, right));
		stranger.push(await verify(STRANGER, right));
		expect(invited).toEqual(Array(4).fill({ status: 'invalid_code' }));
		expect(stranger).toEqual(invited);
		expect(await countRows(d1.db, 'session')).toBe(0);
		expect(await countRows(d1.db, 'user')).toBe(1);
	});
});
