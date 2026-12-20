// US1: una persona invitada entra con un código que recibe por correo (T024).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestD1, type TestD1 } from '../testing/d1.js';
import { countRows, insertUser } from '../testing/access-fixtures.js';
import { flushWaitUntil, pendingWaitUntil, resetTestEnv } from '../testing/cloudflare-workers.js';
import { createMailbox } from '../testing/mailbox.js';
import {
	cookieHeaderFrom,
	createLoginHarness,
	formHeaders,
	nextIp,
	type LoginHarness
} from '../testing/login-helpers.js';
import type { Auth } from './index.js';
import { VERIFY_FAILURE_MIN_MS, requestCode, signOut, verifyCode } from './login.js';

const DAY = 24 * 60 * 60 * 1000;

describe('US1 · entrar con código', () => {
	let d1: TestD1;
	let h: LoginHarness;
	const mailbox = createMailbox();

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

	/** Pide un código, lo lee del buzón y lo verifica; devuelve la cookie de sesión. */
	async function signIn(email: string): Promise<string> {
		const ip = nextIp();
		const requested = await requestCode({ ...h, email, ip, headers: formHeaders(ip) });
		expect(requested).toEqual({ status: 'ok', email: email.trim().toLowerCase() });
		await flushWaitUntil();
		const code = mailbox.lastCodeFor(email);
		expect(code).toMatch(/^\d{6}$/);
		const verified = await verifyCode({
			...h,
			email,
			code: code ?? '',
			ip,
			headers: formHeaders(ip)
		});
		if (verified.status !== 'ok') throw new Error(`no entró: ${verified.status}`);
		return cookieHeaderFrom(verified.headers);
	}

	it('una persona invitada pide código y el envío va por waitUntil, sin bloquear la respuesta', async () => {
		await insertUser(d1.db, { email: 'ana@example.com' });
		const ip = nextIp();
		const result = await requestCode({
			...h,
			email: 'ana@example.com',
			ip,
			headers: formHeaders(ip)
		});
		expect(result).toEqual({ status: 'ok', email: 'ana@example.com' });
		expect(pendingWaitUntil().length).toBeGreaterThan(0);
		await flushWaitUntil();
		const [message] = mailbox.messagesTo('ana@example.com');
		expect(mailbox.messagesTo('ana@example.com')).toHaveLength(1);
		expect(message?.subject).toMatch(/^Tu código de acceso: \d{6}$/);
		expect(message?.from).toEqual({ name: 'Underway', email: 'avances@astel.mx' });
		expect(message?.text).toContain('10 minutos');
		expect(message?.html).toContain(mailbox.lastCodeFor('ana@example.com'));
	});

	it('con el código correcto crea la sesión y la cookie llega HttpOnly, Secure y SameSite=Lax', async () => {
		const user = await insertUser(d1.db, { email: 'beto@example.com' });
		const ip = nextIp();
		await requestCode({ ...h, email: 'beto@example.com', ip, headers: formHeaders(ip) });
		await flushWaitUntil();
		const code = mailbox.lastCodeFor('beto@example.com') ?? '';
		const result = await verifyCode({
			...h,
			email: 'beto@example.com',
			code: `${code.slice(0, 3)} ${code.slice(3)}`,
			ip,
			headers: formHeaders(ip)
		});
		expect(result.status).toBe('ok');
		if (result.status !== 'ok') return;
		const sessionCookie = result.headers
			.getSetCookie()
			.find((line) => line.startsWith('__Secure-better-auth.session_token='));
		expect(sessionCookie).toBeDefined();
		expect(sessionCookie).toMatch(/;\s*HttpOnly/i);
		expect(sessionCookie).toMatch(/;\s*Secure/i);
		expect(sessionCookie).toMatch(/;\s*SameSite=Lax/i);
		expect(sessionCookie).toMatch(/;\s*Max-Age=2592000/i);

		const session = await d1.db
			.prepare('SELECT ip_address FROM session WHERE user_id = ?')
			.bind(user.id)
			.first<{ ip_address: string }>();
		expect(session?.ip_address).toBe(ip);

		const read = await h.auth.api.getSession({
			headers: new Headers({ cookie: cookieHeaderFrom(result.headers) })
		});
		expect(read?.user.email).toBe('beto@example.com');
	});

	it('el correo con mayúsculas y espacios se trata como el mismo', async () => {
		await insertUser(d1.db, { email: 'carla@example.com' });
		const cookie = await signIn('  Carla@Example.COM ');
		const read = await h.auth.api.getSession({ headers: new Headers({ cookie }) });
		expect(read?.user.email).toBe('carla@example.com');
		expect(await countRows(d1.db, 'user')).toBeGreaterThan(0);
		const dupes = await d1.db
			.prepare("SELECT count(*) AS n FROM user WHERE lower(email) = 'carla@example.com'")
			.first<{ n: number }>();
		expect(dupes?.n).toBe(1);
	});

	it('email_verified pasa a verdadero la primera vez que entra', async () => {
		const user = await insertUser(d1.db, { email: 'dora@example.com' });
		await signIn('dora@example.com');
		const row = await d1.db
			.prepare('SELECT email_verified FROM user WHERE id = ?')
			.bind(user.id)
			.first<{ email_verified: number }>();
		expect(row?.email_verified).toBe(1);
	});

	it('la sesión sigue válida el día 29 y vence el día 31 (dos sesiones del mismo día)', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const start = Date.UTC(2026, 11, 8, 12, 0, 0);
		vi.setSystemTime(start);
		await insertUser(d1.db, { email: 'eva@example.com' });
		// Consultar una sesión la renueva (updateAge de 1 día): cada sesión se consulta una sola vez.
		const sessionA = await signIn('eva@example.com');
		const sessionB = await signIn('eva@example.com');

		vi.setSystemTime(start + 29 * DAY);
		const day29 = await h.auth.api.getSession({ headers: new Headers({ cookie: sessionA }) });
		expect(day29?.user.email).toBe('eva@example.com');

		vi.setSystemTime(start + 31 * DAY);
		const day31 = await h.auth.api.getSession({ headers: new Headers({ cookie: sessionB }) });
		expect(day31).toBeNull();
	});

	it('signOut invalida la sesión en el servidor y borra las cookies', async () => {
		const user = await insertUser(d1.db, { email: 'fer@example.com' });
		const cookie = await signIn('fer@example.com');
		const headers = await signOut({ auth: h.auth, headers: formHeaders(nextIp(), cookie) });
		const cleared = headers.getSetCookie().find((l) => l.includes('better-auth.session_token='));
		expect(cleared).toMatch(/Max-Age=0/i);
		const sessions = await d1.db
			.prepare('SELECT count(*) AS n FROM session WHERE user_id = ?')
			.bind(user.id)
			.first<{ n: number }>();
		expect(sessions?.n).toBe(0);
		expect(await h.auth.api.getSession({ headers: new Headers({ cookie }) })).toBeNull();
	});

	it('la solicitud a la librería va a waitUntil y la respuesta no la espera (tiempos, R2)', async () => {
		let release: () => void = () => {};
		const pending = new Promise<{ success: boolean }>((resolve) => {
			release = () => resolve({ success: true });
		});
		const sendVerificationOTP = vi.fn(() => pending);
		const auth = { api: { sendVerificationOTP } } as unknown as Auth;
		const ip = nextIp();
		const result = await requestCode({
			...h,
			auth,
			email: 'lenta@example.com',
			ip,
			headers: formHeaders(ip)
		});
		expect(result).toEqual({ status: 'ok', email: 'lenta@example.com' });
		expect(sendVerificationOTP).toHaveBeenCalledOnce();
		const background = pendingWaitUntil();
		expect(background.length).toBeGreaterThan(0);
		let settled = false;
		void Promise.all(background).then(() => {
			settled = true;
		});
		await Promise.resolve();
		expect(settled).toBe(false);
		release();
		await flushWaitUntil();
		expect(settled).toBe(true);
	});

	it('un error de la librería en segundo plano se registra sin datos de la persona y no rompe la respuesta', async () => {
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		const auth = {
			api: {
				sendVerificationOTP: () => Promise.reject(new Error('D1 caída para roto@example.com'))
			}
		} as unknown as Auth;
		const ip = nextIp();
		const result = await requestCode({
			...h,
			auth,
			email: 'roto@example.com',
			ip,
			headers: formHeaders(ip)
		});
		expect(result.status).toBe('ok');
		const settled = await flushWaitUntil();
		expect(settled.every((r) => r.status === 'fulfilled')).toBe(true);
		expect(spy).toHaveBeenCalled();
		expect(JSON.stringify(spy.mock.calls)).not.toContain('roto@example.com');
		spy.mockRestore();
	});

	it('una verificación fallida tarda al menos el mínimo, invitado o no', async () => {
		await insertUser(d1.db, { email: 'tiempo@example.com' });
		const ip = nextIp();
		await requestCode({ ...h, email: 'tiempo@example.com', ip, headers: formHeaders(ip) });
		await flushWaitUntil();
		const code = mailbox.lastCodeFor('tiempo@example.com') ?? '';
		const wrong = code === '111111' ? '222222' : '111111';
		const timed = async (email: string, attempt: string) => {
			const vip = nextIp();
			const start = performance.now();
			const result = await verifyCode({
				...h,
				email,
				code: attempt,
				ip: vip,
				headers: formHeaders(vip)
			});
			return { status: result.status, ms: performance.now() - start };
		};
		const invited = await timed('tiempo@example.com', wrong);
		const stranger = await timed('nadie-tiempo@example.com', wrong);
		const malformed = await timed('nadie-tiempo@example.com', '12');
		for (const r of [invited, stranger, malformed]) {
			expect(r.status).toBe('invalid_code');
			expect(r.ms).toBeGreaterThanOrEqual(VERIFY_FAILURE_MIN_MS - 5);
		}
		const ok = await timed('tiempo@example.com', code);
		expect(ok.status).toBe('ok');
	});

	it('acepta las cabeceras de un formulario con cookie y origen propio (formCsrfMiddleware)', async () => {
		await insertUser(d1.db, { email: 'gil@example.com' });
		const ip = nextIp();
		const headers = formHeaders(ip, 'otra=cookie');
		const result = await requestCode({ ...h, email: 'gil@example.com', ip, headers });
		expect(result.status).toBe('ok');
		await flushWaitUntil();
		expect(mailbox.messagesTo('gil@example.com')).toHaveLength(1);
	});
});
