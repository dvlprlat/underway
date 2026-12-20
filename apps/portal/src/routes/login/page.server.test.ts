// Las actions de /login responden igual para correos invitados y no invitados (T035, FR-003).
import { isActionFailure, type Cookies, type RequestEvent } from '@sveltejs/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { fillTestEnv, insertUser } from '#lib/server/testing/access-fixtures.js';
import { flushWaitUntil } from '#lib/server/testing/cloudflare-workers.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import { formHeaders, nextIp } from '#lib/server/testing/login-helpers.js';
import { actions } from './+page.server.js';

type ActionName = keyof typeof actions;

function actionEvent(
	action: ActionName,
	fields: Record<string, string>,
	ip: string | null = nextIp()
) {
	const url = new URL(`https://avances.astel.mx/login?/${action}`);
	const request = new Request(url, {
		method: 'POST',
		headers: formHeaders(ip ?? ''),
		body: new URLSearchParams(fields)
	});
	return {
		url,
		request,
		getClientAddress: () => {
			if (ip === null) throw new Error('sin dirección');
			return ip;
		},
		cookies: { set: vi.fn() } as unknown as Cookies,
		locals: { user: null, session: null, authUnavailable: false }
	} as unknown as RequestEvent;
}

/** Resultado de la action como `{ status, data }`, con el correo reemplazado para comparar. */
async function run(action: ActionName, fields: Record<string, string>) {
	const result: unknown = await actions[action](
		actionEvent(action, fields) as Parameters<(typeof actions)[ActionName]>[0]
	);
	const [status, data] = isActionFailure(result) ? [result.status, result.data] : [200, result];
	const json = JSON.stringify(data).replaceAll(fields.email ?? '', '<correo>');
	return { status, data: JSON.parse(json) as unknown };
}

describe('/login · respuestas idénticas', () => {
	let d1: TestD1;
	const mailbox = createMailbox();
	const INVITED = 'invitada@example.com';
	const STRANGER = 'nadie@example.com';

	beforeAll(async () => {
		d1 = await createTestD1();
		await insertUser(d1.db, { email: INVITED });
	});
	afterAll(() => d1.dispose());
	beforeEach(() => {
		fillTestEnv({ db: d1.db, mailbox });
		mailbox.clear();
	});

	it('solicitar: mismo status y datos para invitado y no invitado', async () => {
		const invited = await run('solicitar', { email: INVITED, redirectTo: '/p/demo' });
		const stranger = await run('solicitar', { email: STRANGER, redirectTo: '/p/demo' });
		expect(invited).toEqual({
			status: 200,
			data: { step: 'code', email: '<correo>', redirectTo: '/p/demo' }
		});
		expect(stranger).toEqual(invited);
		await flushWaitUntil();
		expect(mailbox.messagesTo(INVITED)).toHaveLength(1);
		expect(mailbox.messagesTo(STRANGER)).toHaveLength(0);
	});

	it('verificar con código incorrecto: mismo 400 y datos para invitado y no invitado', async () => {
		await run('solicitar', { email: INVITED, redirectTo: '/' });
		await flushWaitUntil();
		const wrong = mailbox.lastCodeFor(INVITED) === '111111' ? '222222' : '111111';
		const invited = await run('verificar', { email: INVITED, code: wrong, redirectTo: '/' });
		const stranger = await run('verificar', { email: STRANGER, code: wrong, redirectTo: '/' });
		expect(invited).toEqual({
			status: 400,
			data: { step: 'code', email: '<correo>', redirectTo: '/', error: 'invalid_code' }
		});
		expect(stranger).toEqual(invited);
	});

	it('solicitar pasado el tope por correo: mismo 429 y datos para invitado y no invitado', async () => {
		const results = [];
		for (const email of [INVITED, STRANGER]) {
			for (let i = 0; i < 3; i += 1) await run('solicitar', { email, redirectTo: '/' });
			results.push(await run('solicitar', { email, redirectTo: '/' }));
		}
		expect(results[0]).toEqual({
			status: 429,
			data: { step: 'code', email: '<correo>', redirectTo: '/', error: 'rate_limited' }
		});
		expect(results[1]).toEqual(results[0]);
	});

	it('sin IP del cliente cuenta con la clave unknown', async () => {
		const result: unknown = await actions.solicitar(
			actionEvent(
				'solicitar',
				{ email: 'sin-ip@example.com', redirectTo: '/' },
				null
			) as Parameters<(typeof actions)['solicitar']>[0]
		);
		expect(result).toMatchObject({ step: 'code' });
		const row = await d1.db
			.prepare("SELECT count FROM rate_limit WHERE key = 'avances:ip:unknown|send-otp'")
			.first<{ count: number }>();
		expect(row?.count).toBe(1);
	});

	it('solicitar con correo inválido: 400 en el paso 1', async () => {
		const result = await run('solicitar', { email: 'no-es-correo', redirectTo: '/' });
		expect(result).toEqual({
			status: 400,
			data: { step: 'email', email: '<correo>', redirectTo: '/', error: 'invalid_email' }
		});
	});

	it('redirectTo externo se reemplaza por /', async () => {
		const result = await run('solicitar', { email: INVITED, redirectTo: '//evil.com' });
		expect(result.data).toMatchObject({ redirectTo: '/' });
	});
});
