import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getDb, type Db } from '../db/index.js';
import { createTestD1, type TestD1 } from '../testing/d1.js';
import {
	INVITE_ADMIN,
	refundRateLimit,
	SEND_OTP_EMAIL,
	SEND_OTP_IP,
	VERIFY_OTP_IP,
	consumeRateLimit,
	emailRateKey,
	UNKNOWN_ADDRESS,
	ipRateKey,
	rateLimitAddress
} from './rate-limit.js';

const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 8, 12, 0, 0);

describe('consumeRateLimit sobre rate_limit (D1)', () => {
	let d1: TestD1;
	let db: Db;
	let n = 0;
	/** Clave nueva por prueba, para que no se afecten entre sí. */
	const freshKey = () => `avances:test:${(n += 1)}|send-otp`;

	beforeAll(async () => {
		d1 = await createTestD1();
		db = getDb(d1.db);
	});
	afterAll(() => d1.dispose());
	afterEach(() => {
		vi.useRealTimers();
	});

	const at = (ms: number) => vi.setSystemTime(T0 + ms);
	const row = (key: string) =>
		d1.db
			.prepare('SELECT count, last_request FROM rate_limit WHERE key = ?')
			.bind(key)
			.first<{ count: number; last_request: number }>();

	it('permite hasta el máximo y rechaza el siguiente dentro de la ventana', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const key = freshKey();
		at(0);
		for (let i = 0; i < 3; i += 1) {
			expect((await consumeRateLimit(db, key, SEND_OTP_IP)).allowed).toBe(true);
		}
		const fourth = await consumeRateLimit(db, key, SEND_OTP_IP);
		expect(fourth.allowed).toBe(false);
		expect(fourth.retryAfter).toBe(60);
		expect(await row(key)).toEqual({ count: 3, last_request: T0 });
	});

	it('la ventana cuenta desde la última solicitud permitida (regla de 3600 s)', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const key = freshKey();
		for (const minute of [0, 20, 40]) {
			at(minute * MIN);
			expect((await consumeRateLimit(db, key, SEND_OTP_EMAIL)).allowed).toBe(true);
		}
		at(61 * MIN);
		const blocked = await consumeRateLimit(db, key, SEND_OTP_EMAIL);
		expect(blocked.allowed).toBe(false);
		expect(blocked.retryAfter).toBe(39 * 60);
		// El rechazo no mueve la ventana.
		expect(await row(key)).toEqual({ count: 3, last_request: T0 + 40 * MIN });

		at(101 * MIN);
		expect((await consumeRateLimit(db, key, SEND_OTP_EMAIL)).allowed).toBe(true);
		expect(await row(key)).toEqual({ count: 1, last_request: T0 + 101 * MIN });
	});

	it('dos claves no se afectan', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		at(0);
		const a = freshKey();
		const b = freshKey();
		for (let i = 0; i < 3; i += 1) await consumeRateLimit(db, a, SEND_OTP_IP);
		expect((await consumeRateLimit(db, a, SEND_OTP_IP)).allowed).toBe(false);
		expect((await consumeRateLimit(db, b, SEND_OTP_IP)).allowed).toBe(true);
	});

	it('dos primeras solicitudes simultáneas de una clave nueva cuentan las dos y ninguna lanza', async () => {
		const key = freshKey();
		const results = await Promise.all([
			consumeRateLimit(db, key, VERIFY_OTP_IP),
			consumeRateLimit(db, key, VERIFY_OTP_IP)
		]);
		expect(results.map((r) => r.allowed)).toEqual([true, true]);
		expect((await row(key))?.count).toBe(2);
	});

	it('al reiniciar una ventana borra en segundo plano las filas avances:* de más de una hora, y solo esas', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		at(0);
		const old = freshKey();
		const reused = freshKey();
		const other = 'better-auth-key|/sign-in/email-otp';
		await consumeRateLimit(db, old, SEND_OTP_IP);
		await consumeRateLimit(db, reused, SEND_OTP_IP);
		await d1.db
			.prepare("INSERT INTO rate_limit (id, key, count, last_request) VALUES ('x', ?, 1, ?)")
			.bind(other, T0)
			.run();
		at(61 * MIN);
		const background: Promise<unknown>[] = [];
		await consumeRateLimit(db, reused, SEND_OTP_IP, { waitUntil: (p) => background.push(p) });
		expect(background).toHaveLength(1);
		await Promise.all(background);
		expect(await row(old)).toBeNull();
		expect(await row(reused)).toEqual({ count: 1, last_request: T0 + 61 * MIN });
		expect(await row(other)).not.toBeNull();
	});

	describe('ventana fija: 30 invitaciones por hora (spec 012, FR-031)', () => {
		it('empieza en el primer envío y no se mueve al sumar', async () => {
			vi.useFakeTimers({ toFake: ['Date'] });
			const key = freshKey();
			for (let minute = 0; minute < 30; minute += 1) {
				at(minute * MIN);
				expect((await consumeRateLimit(db, key, INVITE_ADMIN)).allowed).toBe(true);
			}
			at(59 * MIN);
			expect(await consumeRateLimit(db, key, INVITE_ADMIN)).toEqual({
				allowed: false,
				retryAfter: 60,
				until: T0 + 60 * MIN
			});
			expect(await row(key)).toEqual({ count: 30, last_request: T0 });

			at(60 * MIN);
			expect((await consumeRateLimit(db, key, INVITE_ADMIN)).allowed).toBe(true);
			expect(await row(key)).toEqual({ count: 1, last_request: T0 + 60 * MIN });
		});

		it('una invitación cada 50 minutos nunca se bloquea', async () => {
			vi.useFakeTimers({ toFake: ['Date'] });
			const key = freshKey();
			for (let i = 0; i < 40; i += 1) {
				at(i * 50 * MIN);
				expect((await consumeRateLimit(db, key, INVITE_ADMIN)).allowed, `envío ${i + 1}`).toBe(
					true
				);
			}
		});

		it('con un solo cupo libre y varias a la vez, entra una', async () => {
			const key = freshKey();
			for (let i = 0; i < 29; i += 1) await consumeRateLimit(db, key, INVITE_ADMIN);
			const results = await Promise.all(
				Array.from({ length: 5 }, () => consumeRateLimit(db, key, INVITE_ADMIN))
			);
			expect(results.filter((r) => r.allowed)).toHaveLength(1);
			expect((await row(key))?.count).toBe(30);
		});

		it('la poda no borra una ventana todavía abierta', async () => {
			vi.useFakeTimers({ toFake: ['Date'] });
			const key = freshKey();
			const other = freshKey();
			at(-120 * MIN);
			await consumeRateLimit(db, other, SEND_OTP_IP);
			at(0);
			await consumeRateLimit(db, key, INVITE_ADMIN);
			at(59 * MIN);
			await consumeRateLimit(db, key, INVITE_ADMIN);
			// Reiniciar un contador vencido dispara la poda.
			await consumeRateLimit(db, other, SEND_OTP_IP);
			expect(await row(key)).toEqual({ count: 2, last_request: T0 });
		});

		it('devolver un envío baja la cuenta sin mover la ventana; el último borra el contador', async () => {
			vi.useFakeTimers({ toFake: ['Date'] });
			const key = freshKey();
			at(0);
			await consumeRateLimit(db, key, INVITE_ADMIN);
			at(10 * MIN);
			await consumeRateLimit(db, key, INVITE_ADMIN);
			await refundRateLimit(db, key);
			expect(await row(key)).toEqual({ count: 1, last_request: T0 });
			await refundRateLimit(db, key);
			expect(await row(key)).toBeNull();
			await refundRateLimit(db, key);
			expect(await row(key)).toBeNull();
		});
	});
});

describe('claves', () => {
	it('llevan el prefijo avances:', async () => {
		expect(ipRateKey('203.0.113.7', 'send-otp')).toBe('avances:ip:203.0.113.7|send-otp');
		expect(ipRateKey('203.0.113.7', 'verify-otp')).toBe('avances:ip:203.0.113.7|verify-otp');
		expect(await emailRateKey('secreto', 'ana@example.com')).toMatch(
			/^avances:email:[0-9a-f]{64}\|send-otp$/
		);
	});

	it('con IPv6 la clave usa el prefijo /64', () => {
		const a = ipRateKey('2001:db8:85a3:1:aaaa:bbbb:cccc:1', 'send-otp');
		const b = ipRateKey('2001:0DB8:85a3:0001::ffff', 'send-otp');
		const other = ipRateKey('2001:db8:85a3:2::1', 'send-otp');
		expect(a).toBe('avances:ip:2001:db8:85a3:1::/64|send-otp');
		expect(b).toBe(a);
		expect(other).toBe('avances:ip:2001:db8:85a3:2::/64|send-otp');
		expect(other).not.toBe(a);
		expect(ipRateKey('::1', 'verify-otp')).toBe('avances:ip:0:0:0:0::/64|verify-otp');
		expect(ipRateKey('fe80::1%eth0', 'send-otp')).toBe('avances:ip:fe80:0:0:0::/64|send-otp');
	});

	it('una IPv4 mapeada en IPv6 cuenta como la IPv4', () => {
		expect(ipRateKey('::ffff:203.0.113.7', 'send-otp')).toBe(ipRateKey('203.0.113.7', 'send-otp'));
	});

	it('sin IP la clave usa unknown', () => {
		for (const missing of ['', '   ', null, undefined]) {
			expect(ipRateKey(missing, 'send-otp')).toBe('avances:ip:unknown|send-otp');
		}
		expect(rateLimitAddress('')).toBe(UNKNOWN_ADDRESS);
	});

	it('la clave por correo no contiene el correo y cambia con otro secreto (HMAC)', async () => {
		const a = await emailRateKey('secreto-uno', 'ana@example.com');
		const b = await emailRateKey('secreto-dos', 'ana@example.com');
		const c = await emailRateKey('secreto-uno', 'beto@example.com');
		expect(a).not.toContain('ana');
		expect(a).not.toContain('example');
		expect(a).not.toBe(b);
		expect(a).not.toBe(c);
		expect(await emailRateKey('secreto-uno', 'ana@example.com')).toBe(a);
	});
});
