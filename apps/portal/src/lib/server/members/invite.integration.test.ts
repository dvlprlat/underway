// US6: invitar a una persona a un proyecto (T053, research R4, decisión T31).
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb, type Db } from '../db/index.js';
import { createSendEmail } from '../email/send.js';
import { createTestD1, type TestD1 } from '../testing/d1.js';
import {
	TEST_MAIL_FROM,
	TEST_ORIGIN,
	countRows,
	insertClient,
	insertProject,
	insertUser,
	addMember
} from '../testing/access-fixtures.js';
import { flushWaitUntil, resetTestEnv } from '../testing/cloudflare-workers.js';
import { createMailbox } from '../testing/mailbox.js';
import { createLoginHarness, formHeaders, nextIp } from '../testing/login-helpers.js';
import { requestCode, verifyCode } from '../auth/login.js';
import { InviteError, consumeInviteLimit, inviteMember, resendInvite } from './invite.js';

describe('US6 · inviteMember', () => {
	let d1: TestD1;
	let db: Db;
	const mailbox = createMailbox();
	const deps = () => ({
		db,
		sendEmail: createSendEmail(mailbox, TEST_MAIL_FROM),
		origin: TEST_ORIGIN
	});

	beforeAll(async () => {
		d1 = await createTestD1();
		db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'ejemplo', name: 'Cliente <b>X</b>' });
		await insertProject(d1.db, { clientId: client.id, slug: 'demo', name: 'Demo' });
		await insertProject(d1.db, { clientId: client.id, slug: 'otro', name: 'Otro' });
	});
	afterAll(() => d1.dispose());
	beforeEach(() => {
		resetTestEnv();
		mailbox.clear();
		mailbox.failing = false;
	});

	const userRow = (email: string) =>
		d1.db
			.prepare('SELECT id, name, email, email_verified, is_admin FROM user WHERE email = ?')
			.bind(email)
			.first<{
				id: string;
				name: string;
				email: string;
				email_verified: number;
				is_admin: number;
			}>();
	const membership = (userId: string, slug: string) =>
		d1.db
			.prepare(
				'SELECT pm.created_at FROM project_members pm JOIN projects p ON p.id = pm.project_id WHERE pm.user_id = ? AND p.slug = ?'
			)
			.bind(userId, slug)
			.first<{ created_at: number }>();

	it('un correo nuevo crea la persona y la membresía, y recibe el aviso', async () => {
		const before = Date.now();
		const result = await inviteMember(deps(), 'demo', '  Nueva@Example.com ');
		const row = await userRow('nueva@example.com');
		expect(row).toEqual({
			id: result.userId,
			name: '',
			email: 'nueva@example.com',
			email_verified: 0,
			is_admin: 0
		});
		expect(result).toEqual({
			userId: row?.id,
			userCreated: true,
			membershipCreated: true,
			notified: true
		});
		const member = await membership(result.userId, 'demo');
		expect(member?.created_at).toBeGreaterThanOrEqual(before);
		const [message] = mailbox.messagesTo('nueva@example.com');
		expect(mailbox.messages).toHaveLength(1);
		expect(message?.subject).toBe('Te invitaron a ver el avance de Demo');
		expect(message?.text).toContain('https://avances.astel.mx/login');
		expect(message?.html).toContain('Cliente &lt;b&gt;X&lt;/b&gt;');
		expect(message?.text).not.toMatch(/\b\d{6}\b/);
	});

	it('con logo de marca (T184) el aviso lo lleva arriba; sin él, igual que siempre', async () => {
		const logo = { url: `${TEST_ORIGIN}/marca/logo-correo.png?v=0a1b2c3d`, height: 40 };
		await inviteMember({ ...deps(), brandName: 'Taller Sol', logo }, 'demo', 'conlogo@example.com');
		await inviteMember({ ...deps(), brandName: 'Taller Sol' }, 'demo', 'sinlogo@example.com');
		const withLogo = mailbox.messagesTo('conlogo@example.com')[0];
		const without = mailbox.messagesTo('sinlogo@example.com')[0];
		expect(withLogo?.html).toContain(
			`<img src="${logo.url}" alt="Taller Sol" width="140" height="40"`
		);
		expect(without?.html).not.toContain('<img');
		expect(withLogo?.text).toBe(without?.text);
	});

	it('un correo existente invitado a otro proyecto no se duplica y recibe el aviso del nuevo', async () => {
		const first = await inviteMember(deps(), 'demo', 'existente@example.com');
		mailbox.clear();
		const users = await countRows(d1.db, 'user');
		const second = await inviteMember(deps(), 'otro', 'EXISTENTE@example.com');
		expect(second).toEqual({
			userId: first.userId,
			userCreated: false,
			membershipCreated: true,
			notified: true
		});
		expect(await countRows(d1.db, 'user')).toBe(users);
		expect(await membership(first.userId, 'demo')).not.toBeNull();
		expect(await membership(first.userId, 'otro')).not.toBeNull();
		expect(mailbox.messages.map((m) => m.subject)).toEqual([
			'Te invitaron a ver el avance de Otro'
		]);
	});

	it('repetir la invitación no falla, no duplica nada y no envía otro aviso', async () => {
		const first = await inviteMember(deps(), 'demo', 'repetida@example.com');
		mailbox.clear();
		const users = await countRows(d1.db, 'user');
		const members = await countRows(d1.db, 'project_members');
		const again = await inviteMember(deps(), 'demo', 'repetida@example.com');
		expect(again).toEqual({
			userId: first.userId,
			userCreated: false,
			membershipCreated: false,
			notified: false
		});
		expect(await countRows(d1.db, 'user')).toBe(users);
		expect(await countRows(d1.db, 'project_members')).toBe(members);
		expect(mailbox.messages).toEqual([]);
	});

	it.each([
		['un proyecto inexistente', 'no-existe', 'alguien@example.com', 'project_not_found'],
		['un slug inválido', '../demo', 'alguien@example.com', 'project_not_found'],
		['un correo inválido', 'demo', 'no-es-correo', 'invalid_email']
	])('%s falla con InviteError y no escribe nada', async (_case, slug, email, code) => {
		const users = await countRows(d1.db, 'user');
		const members = await countRows(d1.db, 'project_members');
		const error = await inviteMember(deps(), slug, email).catch((e: unknown) => e);
		expect(error).toBeInstanceOf(InviteError);
		expect((error as InviteError).code).toBe(code);
		expect(await countRows(d1.db, 'user')).toBe(users);
		expect(await countRows(d1.db, 'project_members')).toBe(members);
		expect(mailbox.messages).toEqual([]);
	});

	it('si el aviso falla, la membresía queda y el resultado dice que no se envió', async () => {
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		mailbox.failing = true;
		const result = await inviteMember(deps(), 'demo', 'sin-aviso@example.com');
		expect(result).toMatchObject({ userCreated: true, membershipCreated: true, notified: false });
		expect(await membership(result.userId, 'demo')).not.toBeNull();
		// El registro del error no lleva el correo completo.
		expect(JSON.stringify(spy.mock.calls)).not.toContain('sin-aviso@example.com');
		spy.mockRestore();
	});

	it('el invitado nuevo pide código y entra', async () => {
		await inviteMember(deps(), 'demo', 'recien@example.com');
		const h = createLoginHarness(d1.db, mailbox);
		const ip = nextIp();
		expect(
			(await requestCode({ ...h, email: 'recien@example.com', ip, headers: formHeaders(ip) }))
				.status
		).toBe('ok');
		await flushWaitUntil();
		const code = mailbox.lastCodeFor('recien@example.com') ?? '';
		const verified = await verifyCode({
			...h,
			email: 'recien@example.com',
			code,
			ip,
			headers: formHeaders(ip)
		});
		expect(verified.status).toBe('ok');
		expect((await userRow('recien@example.com'))?.email_verified).toBe(1);
	});

	it('un admin existente invitado conserva is_admin', async () => {
		await insertUser(d1.db, { email: 'jefa@example.com', isAdmin: true });
		const result = await inviteMember(deps(), 'demo', 'jefa@example.com');
		expect(result.userCreated).toBe(false);
		expect((await userRow('jefa@example.com'))?.is_admin).toBe(1);
	});
});

describe('spec 012 · resendInvite (volver a invitar)', () => {
	let d1: TestD1;
	let db: Db;
	let demoId: string;
	let otroId: string;
	const mailbox = createMailbox();
	const deps = () => ({
		db,
		sendEmail: createSendEmail(mailbox, TEST_MAIL_FROM),
		origin: TEST_ORIGIN
	});

	beforeAll(async () => {
		d1 = await createTestD1();
		db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'ejemplo', name: 'Ejemplo' });
		demoId = (await insertProject(d1.db, { clientId: client.id, slug: 'demo', name: 'Demo' })).id;
		otroId = (await insertProject(d1.db, { clientId: client.id, slug: 'otro', name: 'Otro' })).id;
	});
	afterAll(() => d1.dispose());
	beforeEach(async () => {
		resetTestEnv();
		mailbox.clear();
		mailbox.failing = false;
		await d1.db.batch(
			['rate_limit', 'project_members', 'user'].map((table) =>
				d1.db.prepare(`DELETE FROM ${table}`)
			)
		);
	});

	async function member(email: string, projectId = demoId, entered = false) {
		const user = await insertUser(d1.db, { email });
		await addMember(d1.db, projectId, user.id);
		if (entered) {
			await d1.db.prepare('UPDATE user SET email_verified = 1 WHERE id = ?').bind(user.id).run();
		}
		return user;
	}
	const resend = (email: string, adminId = 'admin-1', projectSlug = 'demo') =>
		resendInvite(deps(), { adminId, projectSlug, email });
	const rejection = async (promise: Promise<unknown>) => {
		const error = await promise.then(
			(result) => result,
			(reason: unknown) => reason
		);
		expect(error).toBeInstanceOf(InviteError);
		const { code, detail } = error as InviteError;
		return { code, detail };
	};
	const limits = async () =>
		(
			await d1.db
				.prepare('SELECT key, count FROM rate_limit ORDER BY key')
				.all<{ key: string; count: number }>()
		).results;
	/** Deja pasar una hora para todos los contadores. */
	const passAnHour = () =>
		d1.db.prepare('UPDATE rate_limit SET last_request = last_request - 3600000').run();
	const snapshot = async () => ({
		users: (await d1.db.prepare('SELECT * FROM user ORDER BY id').all()).results,
		members: (await d1.db.prepare('SELECT * FROM project_members ORDER BY user_id').all()).results
	});

	it('envía el mismo correo de la invitación, sin tocar cuentas ni accesos', async () => {
		await inviteMember(deps(), 'demo', 'ana@example.com');
		const [first] = mailbox.messagesTo('ana@example.com');
		const before = await snapshot();

		await expect(resend('  ANA@example.com ')).resolves.toEqual({
			email: 'ana@example.com',
			sent: true
		});
		const messages = mailbox.messagesTo('ana@example.com');
		expect(messages).toHaveLength(2);
		expect(messages[1]).toEqual(first);
		expect(messages[1]?.text).not.toMatch(/\b\d{6}\b/);
		expect(await snapshot()).toEqual(before);
	});

	it('solo a quien tiene acceso a ese proyecto y no ha entrado; si no, ni correo ni contador', async () => {
		await member('entro@example.com', demoId, true);
		await member('de-otro@example.com', otroId);
		await insertUser(d1.db, { email: 'sin-acceso@example.com' });

		expect(await rejection(resend('entro@example.com'))).toEqual({
			code: 'member_already_entered',
			detail: { email: 'entro@example.com' }
		});
		for (const email of ['de-otro@example.com', 'sin-acceso@example.com', 'nadie@example.com']) {
			expect(await rejection(resend(email))).toEqual({ code: 'member_not_found', detail: {} });
		}
		expect(await rejection(resend('x@example.com', 'admin-1', 'no-existe'))).toMatchObject({
			code: 'project_not_found'
		});
		expect(await rejection(resend('x@example.com', 'admin-1', '../demo'))).toMatchObject({
			code: 'project_not_found'
		});
		expect(await rejection(resend('no-es-correo'))).toMatchObject({ code: 'invalid_email' });
		expect(mailbox.messages).toEqual([]);
		expect(await limits()).toEqual([]);
	});

	it('el segundo intento en la hora no envía y dice desde cuándo; pasada la hora, sí', async () => {
		await member('ana@example.com');
		const before = Date.now();
		await resend('ana@example.com');
		const { code, detail } = await rejection(resend('ana@example.com'));
		expect(code).toBe('invite_rate_limited');
		expect(detail.limit).toBe('person');
		const at = detail.retryAt?.getTime() ?? 0;
		expect(at % 60_000).toBe(0);
		expect(at).toBeGreaterThanOrEqual(before + 3_600_000);
		expect(at).toBeLessThan(Date.now() + 3_660_000);
		expect(mailbox.messages).toHaveLength(1);
		// El rechazo no gasta la cuota del administrador.
		expect((await limits()).map((row) => row.count)).toEqual([1, 1]);

		await passAnHour();
		await expect(resend('ana@example.com')).resolves.toMatchObject({ sent: true });
		expect(mailbox.messages).toHaveLength(2);
	});

	it('el límite es por persona y proyecto', async () => {
		const user = await member('ana@example.com');
		await addMember(d1.db, otroId, user.id);
		await member('beto@example.com');
		await resend('ana@example.com');
		await resend('ana@example.com', 'admin-1', 'otro');
		await resend('beto@example.com');
		expect(mailbox.messages).toHaveLength(3);
	});

	it('dos reenvíos a la vez: sale un solo correo', async () => {
		await member('ana@example.com');
		const results = await Promise.allSettled([
			resend('ana@example.com'),
			resend('ana@example.com', 'admin-2')
		]);
		expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
		expect(mailbox.messages).toHaveLength(1);
	});

	it('30 correos por hora por administrador, contando las altas; la persona 31 no queda bloqueada', async () => {
		for (let i = 0; i < 31; i += 1) await member(`p${i}@example.com`);
		// Diez altas y veinte reenvíos.
		for (let i = 0; i < 10; i += 1) await consumeInviteLimit(db, 'admin-1');
		for (let i = 0; i < 20; i += 1) await resend(`p${i}@example.com`);
		expect(mailbox.messages).toHaveLength(20);

		const { code, detail } = await rejection(resend('p30@example.com'));
		expect([code, detail.limit]).toEqual(['invite_rate_limited', 'admin']);
		expect(detail.retryAt?.getTime()).toBeGreaterThan(Date.now());
		expect(await rejection(consumeInviteLimit(db, 'admin-1'))).toMatchObject({
			code: 'invite_rate_limited'
		});
		expect(mailbox.messages).toHaveLength(20);
		// Otro administrador no está limitado, y la persona no quedó marcada por el rechazo.
		await expect(resend('p30@example.com', 'admin-2')).resolves.toMatchObject({ sent: true });
	});

	it('si el correo falla se puede reintentar de inmediato, y el registro no lleva el correo', async () => {
		await member('falla@example.com');
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		mailbox.failing = true;
		await expect(resend('falla@example.com')).resolves.toEqual({
			email: 'falla@example.com',
			sent: false
		});
		expect(spy).toHaveBeenCalledTimes(1);
		expect(spy.mock.calls.flat().map(String).join(' ')).not.toMatch(/falla@|@example/);
		spy.mockRestore();
		// No salió ningún correo: tampoco cuenta para el administrador.
		expect(await limits()).toEqual([]);

		mailbox.failing = false;
		await expect(resend('falla@example.com')).resolves.toMatchObject({ sent: true });
	});

	it('ninguna clave de límite lleva el correo', async () => {
		const user = await member('secreta@example.com');
		await resend('secreta@example.com', 'admin-1');
		expect((await limits()).map((row) => row.key)).toEqual([
			'avances:invite-admin:admin-1',
			`avances:invite:${demoId}:${user.id}`
		]);
	});

	it.each(['alta', 'reenvío'])(
		'un correo que falla (%s) no deja en los registros ni el correo ni su dominio (FR-055)',
		async (path) => {
			if (path === 'reenvío') await member('ana@empresa-privada.com');
			const failing = {
				...deps(),
				sendEmail: () => Promise.reject(new Error('rechazado: ana@empresa-privada.com'))
			};
			const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
			try {
				if (path === 'alta') await inviteMember(failing, 'demo', 'ana@empresa-privada.com');
				else {
					await resendInvite(failing, {
						adminId: 'admin-1',
						projectSlug: 'demo',
						email: 'ana@empresa-privada.com'
					});
				}
				expect(spy).toHaveBeenCalledTimes(1);
				const logged = spy.mock.calls.flat().map(String).join(' ');
				expect(logged).toContain('rechazado: <correo>');
				expect(logged).not.toMatch(/empresa-privada|ana@|\*\*\*/);
			} finally {
				spy.mockRestore();
			}
		}
	);
});
