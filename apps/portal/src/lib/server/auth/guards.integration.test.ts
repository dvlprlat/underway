// US4: cada persona solo ve sus proyectos; administración solo para admins (T042).
import { isHttpError, isRedirect, type RequestEvent } from '@sveltejs/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestD1, type TestD1 } from '../testing/d1.js';
import {
	addMember,
	fillTestEnv,
	insertClient,
	insertProject,
	insertUser,
	removeMember,
	type Fixture,
	type UserFixture
} from '../testing/access-fixtures.js';
import { env } from '../testing/cloudflare-workers.js';
import { createMailbox } from '../testing/mailbox.js';
import { requireAdmin, requireProjectMember } from './guards.js';
import type { AuthUser } from './types.js';

function event(user: AuthUser | null, path = '/p/x'): RequestEvent {
	return {
		url: new URL(`https://avances.astel.mx${path}`),
		locals: { user, session: null, authUnavailable: false }
	} as unknown as RequestEvent;
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
	try {
		await promise;
	} catch (error) {
		return error;
	}
	throw new Error('no lanzó');
}

function asUser(u: UserFixture): AuthUser {
	return { id: u.id, email: u.email, isAdmin: u.isAdmin };
}

describe('US4 · aislamiento', () => {
	let d1: TestD1;
	const mailbox = createMailbox();
	let ana: UserFixture;
	let admin: UserFixture;
	let alpha: Fixture;

	beforeAll(async () => {
		d1 = await createTestD1();
		const client = await insertClient(d1.db, { slug: 'cliente-a', name: 'Cliente A' });
		const other = await insertClient(d1.db, { slug: 'cliente-b', name: 'Cliente B' });
		alpha = await insertProject(d1.db, { clientId: client.id, slug: 'alfa', name: 'Alfa' });
		await insertProject(d1.db, { clientId: other.id, slug: 'beta', name: 'Beta' });
		await insertProject(d1.db, {
			clientId: other.id,
			slug: 'cerrado',
			name: 'Cerrado',
			status: 'finished'
		});
		ana = await insertUser(d1.db, { email: 'ana@example.com' });
		admin = await insertUser(d1.db, { email: 'admin@example.com', isAdmin: true });
		await addMember(d1.db, alpha.id, ana.id);
	});
	afterAll(() => d1.dispose());
	beforeEach(() => {
		fillTestEnv({ db: d1.db, mailbox });
	});

	it('un miembro ve su proyecto con el nombre del cliente', async () => {
		const project = await requireProjectMember(event(asUser(ana)), 'alfa');
		expect(project).toEqual({
			id: alpha.id,
			slug: 'alfa',
			name: 'Alfa',
			status: 'active',
			closedAt: null,
			clientName: 'Cliente A'
		});
	});

	it('el 404 de un proyecto ajeno y el de uno inexistente son idénticos y no contienen el slug', async () => {
		const foreign = await rejection(requireProjectMember(event(asUser(ana)), 'beta'));
		const missing = await rejection(requireProjectMember(event(asUser(ana)), 'no-existe'));
		expect(isHttpError(foreign)).toBe(true);
		expect(isHttpError(missing)).toBe(true);
		if (!isHttpError(foreign) || !isHttpError(missing)) return;
		expect(foreign.status).toBe(404);
		expect(missing.status).toBe(404);
		expect(foreign.body).toEqual(missing.body);
		expect(JSON.stringify(foreign.body)).not.toContain('beta');
		expect(JSON.stringify(missing.body)).not.toContain('no-existe');
	});

	it('un slug con formato inválido da el mismo 404 sin consultar la base', async () => {
		let queries = 0;
		const counting = new Proxy(d1.db, {
			get(target, prop, receiver) {
				if (prop === 'prepare' || prop === 'batch' || prop === 'exec') queries += 1;
				const value: unknown = Reflect.get(target, prop, receiver);
				return typeof value === 'function'
					? (value as (...a: unknown[]) => unknown).bind(target)
					: value;
			}
		});
		env.DB = counting;
		const reference = await rejection(requireProjectMember(event(asUser(ana)), 'no-existe'));
		queries = 0;
		for (const slug of ['Beta', '../beta', 'beta/x', '', '-x', 'a'.repeat(200)]) {
			const error = await rejection(requireProjectMember(event(asUser(ana)), slug));
			expect(isHttpError(error) && error.status).toBe(404);
			expect(isHttpError(error) && isHttpError(reference) && error.body).toEqual(
				isHttpError(reference) && reference.body
			);
		}
		expect(queries).toBe(0);
	});

	it('un admin que no es miembro ve cualquier proyecto existente, también uno terminado', async () => {
		expect((await requireProjectMember(event(asUser(admin)), 'beta')).name).toBe('Beta');
		const closed = await requireProjectMember(event(asUser(admin)), 'cerrado');
		expect(closed.status).toBe('finished');
		const missing = await rejection(requireProjectMember(event(asUser(admin)), 'no-existe'));
		expect(isHttpError(missing) && missing.status).toBe(404);
	});

	it('al quitar la membresía, la siguiente llamada responde 404', async () => {
		const bruno = await insertUser(d1.db, { email: 'bruno@example.com' });
		await addMember(d1.db, alpha.id, bruno.id);
		expect((await requireProjectMember(event(asUser(bruno)), 'alfa')).slug).toBe('alfa');
		await removeMember(d1.db, alpha.id, bruno.id);
		const error = await rejection(requireProjectMember(event(asUser(bruno)), 'alfa'));
		expect(isHttpError(error) && error.status).toBe(404);
	});

	it('requireProjectMember sin sesión redirige a /login recordando la ruta', async () => {
		const error = await rejection(requireProjectMember(event(null, '/p/alfa'), 'alfa'));
		expect(isRedirect(error) && error.location).toBe('/login?redirectTo=%2Fp%2Falfa');
	});

	it('requireAdmin: sin sesión redirige a /login; con sesión no admin responde 404; admin pasa', () => {
		let error: unknown;
		try {
			requireAdmin(event(null, '/admin'));
		} catch (e) {
			error = e;
		}
		expect(isRedirect(error) && [error.status, error.location]).toEqual([
			303,
			'/login?redirectTo=%2Fadmin'
		]);
		try {
			requireAdmin(event(asUser(ana), '/admin'));
		} catch (e) {
			error = e;
		}
		expect(isHttpError(error) && error.status).toBe(404);
		expect(requireAdmin(event(asUser(admin), '/admin'))).toEqual(asUser(admin));
	});
});
