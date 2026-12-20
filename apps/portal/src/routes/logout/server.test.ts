// /logout solo acepta POST (decisión T38) y cierra la sesión en el servidor (T026).
import { isRedirect, type Cookies, type RequestEvent } from '@sveltejs/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { fillTestEnv, insertUser } from '#lib/server/testing/access-fixtures.js';
import { flushWaitUntil } from '#lib/server/testing/cloudflare-workers.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import {
	cookieHeaderFrom,
	createLoginHarness,
	formHeaders,
	nextIp
} from '#lib/server/testing/login-helpers.js';
import { requestCode, verifyCode } from '#lib/server/auth/login.js';
import * as logout from './+server.js';

function postEvent(cookie?: string) {
	const set = vi.fn();
	const url = new URL('https://avances.astel.mx/logout');
	const event = {
		url,
		request: new Request(url, { method: 'POST', headers: formHeaders(nextIp(), cookie) }),
		cookies: { set } as unknown as Cookies,
		locals: { user: null, session: null, authUnavailable: false }
	} as unknown as RequestEvent;
	return { event, set };
}

async function callPost(event: RequestEvent): Promise<unknown> {
	try {
		await logout.POST(event as Parameters<typeof logout.POST>[0]);
	} catch (error) {
		return error;
	}
	throw new Error('POST no redirigió');
}

describe('/logout', () => {
	let d1: TestD1;
	const mailbox = createMailbox();

	beforeAll(async () => {
		d1 = await createTestD1();
	});
	afterAll(() => d1.dispose());
	beforeEach(() => {
		fillTestEnv({ db: d1.db, mailbox });
	});

	it('el módulo exporta solo POST: SvelteKit responde 405 a un GET', () => {
		expect(Object.keys(logout)).toEqual(['POST']);
	});

	it('POST sin sesión redirige con 303 a /login', async () => {
		const { event } = postEvent();
		const error = await callPost(event);
		expect(isRedirect(error) && [error.status, error.location]).toEqual([303, '/login']);
	});

	it('POST con sesión la borra de D1, borra las cookies y redirige a /login', async () => {
		const user = await insertUser(d1.db, { email: 'salir@example.com' });
		const h = createLoginHarness(d1.db, mailbox);
		const ip = nextIp();
		await requestCode({ ...h, email: 'salir@example.com', ip, headers: formHeaders(ip) });
		await flushWaitUntil();
		const verified = await verifyCode({
			...h,
			email: 'salir@example.com',
			code: mailbox.lastCodeFor('salir@example.com') ?? '',
			ip,
			headers: formHeaders(ip)
		});
		if (verified.status !== 'ok') throw new Error('no entró');
		const cookie = cookieHeaderFrom(verified.headers);

		const { event, set } = postEvent(cookie);
		const error = await callPost(event);
		expect(isRedirect(error) && [error.status, error.location]).toEqual([303, '/login']);

		const sessions = await d1.db
			.prepare('SELECT count(*) AS n FROM session WHERE user_id = ?')
			.bind(user.id)
			.first<{ n: number }>();
		expect(sessions?.n).toBe(0);
		expect(set).toHaveBeenCalledWith(
			'__Secure-better-auth.session_token',
			'',
			expect.objectContaining({ maxAge: 0, path: '/' })
		);
	});
});
