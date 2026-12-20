// `/` redirige al proyecto único, lista varios o explica que no hay ninguno (T050, FR-018, T32).
import { isRedirect, type RequestEvent } from '@sveltejs/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import {
	addMember,
	fillTestEnv,
	insertClient,
	insertProject,
	insertUser,
	type UserFixture
} from '#lib/server/testing/access-fixtures.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import type { AuthUser } from '#lib/server/auth/types.js';
import { load } from './+page.server.js';

const asUser = (u: UserFixture): AuthUser => ({ id: u.id, email: u.email, isAdmin: u.isAdmin });

function event(user: AuthUser | null) {
	return {
		url: new URL('https://avances.astel.mx/'),
		locals: { user, session: null, authUnavailable: false }
	} as unknown as Parameters<typeof load>[0] & RequestEvent;
}

async function outcome(user: AuthUser | null): Promise<unknown> {
	try {
		return { data: await load(event(user)) };
	} catch (error) {
		if (isRedirect(error)) return { redirect: [error.status, error.location] };
		throw error;
	}
}

describe('load de /', () => {
	const mailbox = createMailbox();

	describe('con varios proyectos en el portal', () => {
		let d1: TestD1;
		let none: UserFixture;
		let one: UserFixture;
		let two: UserFixture;
		let admin: UserFixture;

		beforeAll(async () => {
			d1 = await createTestD1();
			const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
			const a = await insertProject(d1.db, { clientId: client.id, slug: 'alfa', name: 'Alfa' });
			const b = await insertProject(d1.db, { clientId: client.id, slug: 'beta', name: 'Beta' });
			none = await insertUser(d1.db, { email: 'cero@example.com' });
			one = await insertUser(d1.db, { email: 'uno@example.com' });
			two = await insertUser(d1.db, { email: 'dos@example.com' });
			admin = await insertUser(d1.db, { email: 'admin@example.com', isAdmin: true });
			await addMember(d1.db, a.id, one.id);
			await addMember(d1.db, a.id, two.id);
			await addMember(d1.db, b.id, two.id);
		});
		afterAll(() => d1.dispose());
		beforeEach(() => fillTestEnv({ db: d1.db, mailbox }));

		it('sin sesión redirige a /login', async () => {
			expect(await outcome(null)).toEqual({ redirect: [303, '/login'] });
		});

		it('con un proyecto redirige con 303 a su página', async () => {
			expect(await outcome(asUser(one))).toEqual({ redirect: [303, '/p/alfa'] });
		});

		it('con varios devuelve la lista con nombre, cliente y avance', async () => {
			expect(await outcome(asUser(two))).toEqual({
				data: {
					projects: [
						{ slug: 'alfa', name: 'Alfa', clientName: 'Cliente', progress: null },
						{ slug: 'beta', name: 'Beta', clientName: 'Cliente', progress: null }
					]
				}
			});
		});

		it('con ninguno devuelve la lista vacía', async () => {
			expect(await outcome(asUser(none))).toEqual({ data: { projects: [] } });
		});

		it('un admin sin membresías ve todos los proyectos y recibe isAdmin', async () => {
			expect(await outcome(asUser(admin))).toMatchObject({
				data: { projects: [{ slug: 'alfa' }, { slug: 'beta' }], isAdmin: true }
			});
		});

		it('un viewer (con 0 y con 2 proyectos) no recibe el campo isAdmin (T84)', async () => {
			const withTwo = (await outcome(asUser(two))) as { data: Record<string, unknown> };
			const withNone = (await outcome(asUser(none))) as { data: Record<string, unknown> };
			expect('isAdmin' in withTwo.data).toBe(false);
			expect('isAdmin' in withNone.data).toBe(false);
		});
	});

	describe('con un solo proyecto en el portal', () => {
		let d1: TestD1;
		let admin: UserFixture;

		beforeAll(async () => {
			d1 = await createTestD1();
			const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
			await insertProject(d1.db, { clientId: client.id, slug: 'unico', name: 'Único' });
			admin = await insertUser(d1.db, { email: 'admin@example.com', isAdmin: true });
		});
		afterAll(() => d1.dispose());
		beforeEach(() => fillTestEnv({ db: d1.db, mailbox }));

		it('un admin llega directo a él', async () => {
			expect(await outcome(asUser(admin))).toEqual({ redirect: [303, '/p/unico'] });
		});
	});
});
