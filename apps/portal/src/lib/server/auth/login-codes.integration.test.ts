// US3: los códigos equivocados, vencidos, usados o reemplazados no abren la puerta (T038).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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

describe('US3 · códigos que no sirven', () => {
	let d1: TestD1;
	let h: LoginHarness;
	const mailbox = createMailbox();
	let n = 0;

	beforeAll(async () => {
		d1 = await createTestD1();
		h = createLoginHarness(d1.db, mailbox);
	});
	afterAll(() => d1.dispose());
	beforeEach(async () => {
		// El envío del código va en waitUntil: se espera el de la prueba anterior antes de vaciar el
		// buzón, o llega tarde y aparece en la siguiente (resetTestEnv descarta sin esperar).
		await flushWaitUntil();
		resetTestEnv();
		mailbox.clear();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	/** Persona invitada nueva por prueba (los límites por correo no se mezclan). */
	async function invited(): Promise<string> {
		n += 1;
		const email = `codigo${n}@example.com`;
		await insertUser(d1.db, { email });
		return email;
	}
	async function newCode(email: string): Promise<string> {
		const ip = nextIp();
		await requestCode({ ...h, email, ip, headers: formHeaders(ip) });
		await flushWaitUntil();
		const code = mailbox.lastCodeFor(email);
		if (!code) throw new Error('sin código');
		return code;
	}
	const verify = (email: string, code: string) => {
		const ip = nextIp();
		return verifyCode({ ...h, email, code, ip, headers: formHeaders(ip) });
	};
	const otherThan = (code: string) => (code === '111111' ? '222222' : '111111');

	it('un código vencido (10 minutos y 1 segundo) no sirve', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const start = Date.UTC(2026, 11, 8, 12, 0, 0);
		vi.setSystemTime(start);
		const email = await invited();
		const code = await newCode(email);
		vi.setSystemTime(start + 10 * 60_000 + 1_000);
		expect(await verify(email, code)).toEqual({ status: 'invalid_code' });
	});

	it('un código vigente a los 9 minutos sí sirve', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const start = Date.UTC(2026, 11, 8, 13, 0, 0);
		vi.setSystemTime(start);
		const email = await invited();
		const code = await newCode(email);
		vi.setSystemTime(start + 9 * 60_000);
		expect((await verify(email, code)).status).toBe('ok');
	});

	it('un código ya usado no sirve otra vez', async () => {
		const email = await invited();
		const code = await newCode(email);
		expect((await verify(email, code)).status).toBe('ok');
		const sessions = await countRows(d1.db, 'session');
		expect(await verify(email, code)).toEqual({ status: 'invalid_code' });
		expect(await countRows(d1.db, 'session')).toBe(sessions);
	});

	it('tras 3 fallos el código correcto ya no sirve', async () => {
		const email = await invited();
		const code = await newCode(email);
		for (let i = 0; i < 3; i += 1) {
			expect(await verify(email, otherThan(code))).toEqual({ status: 'invalid_code' });
		}
		const sessions = await countRows(d1.db, 'session');
		expect(await verify(email, code)).toEqual({ status: 'invalid_code' });
		expect(await countRows(d1.db, 'session')).toBe(sessions);
	});

	it('pedir otro código invalida el anterior', async () => {
		const email = await invited();
		const first = await newCode(email);
		let second = await newCode(email);
		// En el caso improbable de que se repita, se pide un tercero (el límite por correo es 3).
		if (second === first) second = await newCode(email);
		expect(second).not.toBe(first);
		expect(await verify(email, first)).toEqual({ status: 'invalid_code' });
		expect((await verify(email, second)).status).toBe('ok');
	});

	it('un código que no tiene 6 dígitos no consume intentos', async () => {
		const email = await invited();
		const code = await newCode(email);
		for (const bad of ['12345', '1234567', 'abcdef', '']) {
			expect(await verify(email, bad)).toEqual({ status: 'invalid_code' });
		}
		expect((await verify(email, code)).status).toBe('ok');
	});

	it('ningún caso fallido crea sesión y verification no guarda el código en claro', async () => {
		const email = await invited();
		const code = await newCode(email);
		const row = await d1.db
			.prepare('SELECT value FROM verification WHERE identifier = ?')
			.bind(`sign-in-otp-${email}`)
			.first<{ value: string }>();
		expect(row).not.toBeNull();
		expect(row?.value).not.toContain(code);
		const user = await d1.db
			.prepare('SELECT id FROM user WHERE email = ?')
			.bind(email)
			.first<{ id: string }>();
		const sessions = await d1.db
			.prepare('SELECT count(*) AS n FROM session WHERE user_id = ?')
			.bind(user?.id)
			.first<{ n: number }>();
		expect(sessions?.n).toBe(0);
	});
});
