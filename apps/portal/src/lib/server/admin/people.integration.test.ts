// Pruebas de integración de administradores y miembros (US1, US3, US8).
import { newId } from '@avances/core';
import { requestCode, verifyCode } from '#lib/server/auth/login.js';
import { clients, projectMembers, projects, user } from '#lib/server/db/schema.js';
import { findProjectAccess, listProjectsForUser } from '#lib/server/projects.js';
import { flushWaitUntil } from '#lib/server/testing/cloudflare-workers.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import {
	cookieHeaderFrom,
	createLoginHarness,
	formHeaders,
	nextIp
} from '#lib/server/testing/login-helpers.js';
import { createMailbox, type Mailbox } from '#lib/server/testing/mailbox.js';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { grantAdmin, listAdmins, revokeAdmin } from './admins.js';
import { createClient } from './clients.js';
import { AdminError } from './errors.js';
import { addMember, listMembers, removeMember } from './members.js';
import { createProject } from './projects.js';
import { adminDeps, countAllRows, resetAdminTables } from './test-fixtures.js';

let d1: TestD1;
let mailbox: Mailbox;

beforeAll(async () => {
	d1 = await createTestD1();
	mailbox = createMailbox();
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

beforeEach(async () => {
	await flushWaitUntil();
	await resetAdminTables(d1.db);
	mailbox.clear();
	mailbox.failing = false;
});

describe('administradores (US1)', () => {
	it('da de alta a un correo nuevo con is_admin = true, sin verificar, sin nombre y sin correo (US1.1, US1.6)', async () => {
		const deps = adminDeps(d1, mailbox);
		const res = await grantAdmin(deps, 'admin@example.com');
		expect(res).toEqual({
			user: { email: 'admin@example.com', isAdmin: true },
			userCreated: true,
			changed: true
		});

		const [row] = await deps.db.select().from(user).where(eq(user.email, 'admin@example.com'));
		expect(row).toBeDefined();
		expect(row?.isAdmin).toBe(true);
		expect(row?.emailVerified).toBe(false);
		expect(row?.name).toBe('');
		expect(mailbox.messages).toHaveLength(0);
	});

	it('normaliza mayúsculas y espacios y repetir no duplica (US1.5)', async () => {
		const deps = adminDeps(d1, mailbox);
		const first = await grantAdmin(deps, '  Ana@Example.COM  ');
		expect(first).toEqual({
			user: { email: 'ana@example.com', isAdmin: true },
			userCreated: true,
			changed: true
		});

		const second = await grantAdmin(deps, 'ana@example.com');
		expect(second).toEqual({
			user: { email: 'ana@example.com', isAdmin: true },
			userCreated: false,
			changed: false
		});

		const rows = await deps.db.select().from(user);
		expect(rows).toHaveLength(1);
	});

	it('promueve una cuenta existente conservando sus membresías (US1.3)', async () => {
		const deps = adminDeps(d1, mailbox);
		const now = deps.now();
		const clientId = newId();
		const projectId = newId();
		const userId = newId();
		await deps.db
			.insert(clients)
			.values({ id: clientId, slug: 'c1', name: 'Cliente 1', createdAt: now });
		await deps.db.insert(projects).values({
			id: projectId,
			clientId,
			slug: 'p1',
			name: 'Proyecto 1',
			status: 'active',
			createdAt: now
		});
		await deps.db.insert(user).values({
			id: userId,
			name: '',
			email: 'cliente@example.com',
			emailVerified: true,
			isAdmin: false
		});
		await deps.db.insert(projectMembers).values({ projectId, userId, createdAt: now });

		const res = await grantAdmin(deps, 'cliente@example.com');
		expect(res).toEqual({
			user: { email: 'cliente@example.com', isAdmin: true },
			userCreated: false,
			changed: true
		});

		const users = await deps.db.select().from(user);
		expect(users).toHaveLength(1);
		expect(users[0]?.id).toBe(userId);
		const members = await deps.db.select().from(projectMembers);
		expect(members).toHaveLength(1);
	});

	it('rechaza correo inválido con AdminError(invalid_email)', async () => {
		const deps = adminDeps(d1, mailbox);
		await expect(grantAdmin(deps, 'no-es-correo')).rejects.toThrow(AdminError);
		await expect(grantAdmin(deps, 'no-es-correo')).rejects.toMatchObject({ code: 'invalid_email' });
	});

	it('el admin recién creado pide código y entra con Better Auth real (US1.2)', async () => {
		const deps = adminDeps(d1, mailbox);
		await grantAdmin(deps, 'dueno@example.com');

		const h = createLoginHarness(d1.db, mailbox);
		const ip = nextIp();
		const reqRes = await requestCode({
			...h,
			email: 'dueno@example.com',
			ip,
			headers: formHeaders(ip)
		});
		expect(reqRes.status).toBe('ok');
		await flushWaitUntil();

		const code = mailbox.lastCodeFor('dueno@example.com');
		expect(code).toMatch(/^\d{6}$/);

		const verRes = await verifyCode({
			...h,
			email: 'dueno@example.com',
			code: code!,
			ip,
			headers: formHeaders(ip)
		});
		expect(verRes.status).toBe('ok');
		if (verRes.status !== 'ok') throw new Error('login fallido');

		const cookie = cookieHeaderFrom(verRes.headers);
		const session = await h.auth.api.getSession({ headers: new Headers({ cookie }) });
		expect(session?.user.email).toBe('dueno@example.com');
		expect(session?.user.isAdmin).toBe(true);
	});

	it('quitar el permiso surte efecto en la siguiente lectura de sesión y oculta proyectos ajenos (US1.4, R11)', async () => {
		const deps = adminDeps(d1, mailbox);
		const now = deps.now();
		const clientId = newId();
		await deps.db
			.insert(clients)
			.values({ id: clientId, slug: 'c1', name: 'Cliente 1', createdAt: now });
		await deps.db.insert(projects).values({
			id: newId(),
			clientId,
			slug: 'ajeno',
			name: 'Ajeno',
			status: 'active',
			createdAt: now
		});

		await grantAdmin(deps, 'exadmin@example.com');
		const h = createLoginHarness(d1.db, mailbox);
		const ip = nextIp();
		await requestCode({ ...h, email: 'exadmin@example.com', ip, headers: formHeaders(ip) });
		await flushWaitUntil();
		const code = mailbox.lastCodeFor('exadmin@example.com')!;
		const verRes = await verifyCode({
			...h,
			email: 'exadmin@example.com',
			code,
			ip,
			headers: formHeaders(ip)
		});
		if (verRes.status !== 'ok') throw new Error('login fallido');
		const cookie = cookieHeaderFrom(verRes.headers);

		// Mientras es admin ve el proyecto ajeno.
		const before = await h.auth.api.getSession({ headers: new Headers({ cookie }) });
		expect(before?.user.isAdmin).toBe(true);
		expect(
			await listProjectsForUser(deps.db, {
				id: before!.user.id,
				email: before!.user.email,
				isAdmin: Boolean(before!.user.isAdmin)
			})
		).toHaveLength(1);

		// Al revocar, la siguiente lectura de sesión ya trae isAdmin: false.
		const revoked = await revokeAdmin(deps, 'exadmin@example.com');
		expect(revoked).toEqual({
			user: { email: 'exadmin@example.com', isAdmin: false },
			changed: true
		});

		// Repetir revocación devuelve changed: false.
		const again = await revokeAdmin(deps, 'exadmin@example.com');
		expect(again).toEqual({
			user: { email: 'exadmin@example.com', isAdmin: false },
			changed: false
		});

		const after = await h.auth.api.getSession({ headers: new Headers({ cookie }) });
		expect(after?.user.isAdmin).toBe(false);
		expect(
			await listProjectsForUser(deps.db, {
				id: after!.user.id,
				email: after!.user.email,
				isAdmin: Boolean(after!.user.isAdmin)
			})
		).toHaveLength(0);
	});

	it('revokeAdmin de un correo inexistente lanza user_not_found', async () => {
		const deps = adminDeps(d1, mailbox);
		await expect(revokeAdmin(deps, 'nadie@example.com')).rejects.toMatchObject({
			code: 'user_not_found'
		});
	});

	it('listAdmins devuelve solo administradores ordenados por correo con verified (007 T049)', async () => {
		const deps = adminDeps(d1, mailbox);
		await grantAdmin(deps, 'zeta@example.com');
		await grantAdmin(deps, 'alfa@example.com');
		await d1.db
			.prepare(
				"INSERT INTO user (id, name, email, email_verified, is_admin) VALUES ('v1', '', 'viewer@example.com', 1, 0)"
			)
			.run();
		await d1.db
			.prepare("UPDATE user SET email_verified = 1 WHERE email = 'alfa@example.com'")
			.run();

		const admins = await listAdmins(deps);
		expect(admins).toEqual([
			{ email: 'alfa@example.com', verified: true },
			{ email: 'zeta@example.com', verified: false }
		]);
	});
});

describe('miembros (US3)', () => {
	it('invita a un correo nuevo, crea cuenta no admin y envía aviso; repetir no reenvía (US3.1, US3.2)', async () => {
		const deps = adminDeps(d1, mailbox);
		await createClient(deps, { slug: 'ejemplo', name: 'Ejemplo S.A.' });
		await createProject(deps, { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' });

		const first = await addMember(deps, 'tienda', '  Cliente@Example.com ');
		expect(first).toEqual({
			email: 'cliente@example.com',
			userCreated: true,
			membershipCreated: true,
			notified: true
		});
		expect(mailbox.messagesTo('cliente@example.com')).toHaveLength(1);

		const [row] = await deps.db.select().from(user).where(eq(user.email, 'cliente@example.com'));
		expect(row?.isAdmin).toBe(false);

		const second = await addMember(deps, 'tienda', 'cliente@example.com');
		expect(second).toEqual({
			email: 'cliente@example.com',
			userCreated: false,
			membershipCreated: false,
			notified: false
		});
		expect(mailbox.messagesTo('cliente@example.com')).toHaveLength(1);
	});

	it('si falla el envío del aviso, la membresía queda creada con notified: false (US3.3)', async () => {
		const deps = adminDeps(d1, mailbox);
		await createClient(deps, { slug: 'ejemplo', name: 'Ejemplo S.A.' });
		await createProject(deps, { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' });

		mailbox.failing = true;
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			const res = await addMember(deps, 'tienda', 'sinaviso@example.com');
			expect(res).toEqual({
				email: 'sinaviso@example.com',
				userCreated: true,
				membershipCreated: true,
				notified: false
			});
		} finally {
			errorSpy.mockRestore();
		}
	});

	it('proyecto inexistente o correo inválido fallan sin escribir nada (US3.4)', async () => {
		const deps = adminDeps(d1, mailbox);
		await createClient(deps, { slug: 'ejemplo', name: 'Ejemplo' });
		await createProject(deps, { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' });
		const before = await countAllRows(d1.db);

		await expect(addMember(deps, 'no-existe', 'ana@example.com')).rejects.toMatchObject({
			code: 'project_not_found'
		});
		await expect(addMember(deps, 'tienda', 'invalido')).rejects.toMatchObject({
			code: 'invalid_email'
		});
		expect(await countAllRows(d1.db)).toEqual(before);
	});

	it('quitar a un miembro revoca su acceso al proyecto pero conserva su cuenta (US3.5, US3.6)', async () => {
		const deps = adminDeps(d1, mailbox);
		await createClient(deps, { slug: 'ejemplo', name: 'Ejemplo' });
		await createProject(deps, { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' });
		await addMember(deps, 'tienda', 'miembro@example.com');

		const [row] = await deps.db.select().from(user).where(eq(user.email, 'miembro@example.com'));
		expect(row).toBeDefined();
		expect(
			await findProjectAccess(deps.db, { id: row.id, email: row.email, isAdmin: false }, 'tienda')
		).not.toBeNull();

		await removeMember(deps, 'tienda', 'Miembro@Example.com');

		expect(
			await findProjectAccess(deps.db, { id: row.id, email: row.email, isAdmin: false }, 'tienda')
		).toBeNull();
		const [stillThere] = await deps.db
			.select()
			.from(user)
			.where(eq(user.email, 'miembro@example.com'));
		expect(stillThere).toBeDefined();

		await expect(removeMember(deps, 'tienda', 'miembro@example.com')).rejects.toMatchObject({
			code: 'member_not_found'
		});
		await expect(removeMember(deps, 'no-existe', 'miembro@example.com')).rejects.toMatchObject({
			code: 'project_not_found'
		});
	});

	it('listMembers ordena por correo, expone isAdmin y verified, y falla si el proyecto no existe (US8.2, US8.4)', async () => {
		const deps = adminDeps(d1, mailbox);
		await createClient(deps, { slug: 'ejemplo', name: 'Ejemplo' });
		await createProject(deps, { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' });

		await addMember(deps, 'tienda', 'zoe@example.com');
		await grantAdmin(deps, 'ana@example.com');
		await addMember(deps, 'tienda', 'ana@example.com');

		const members = await listMembers(deps, 'tienda');
		expect(members.map((m) => m.email)).toEqual(['ana@example.com', 'zoe@example.com']);
		expect(members[0]).toMatchObject({ email: 'ana@example.com', isAdmin: true, verified: false });
		expect(members[1]).toMatchObject({ email: 'zoe@example.com', isAdmin: false, verified: false });

		await expect(listMembers(deps, 'no-existe')).rejects.toMatchObject({
			code: 'project_not_found'
		});
	});
});
