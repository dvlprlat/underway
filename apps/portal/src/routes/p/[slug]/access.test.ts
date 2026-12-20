// Prueba de frontera de acceso para TODAS las rutas de `/p/[slug]` (FR-070, T158, T023).
// Descubre automáticamente cada `+page.server.ts` dentro de esta carpeta: ninguna puede olvidar
// `requireProjectMember`, `Cache-Control: private, no-store` ni el aislamiento por proyecto.
import { isHttpError, isRedirect } from '@sveltejs/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '#lib/server/auth/types.js';
import {
	SAMPLE_STATES,
	sampleConfig,
	setProjectConfig,
	setSpecState
} from '#lib/server/project-view-fixtures.js';
import {
	addMember,
	fillTestEnv,
	insertClient,
	insertProject,
	insertUser,
	type UserFixture
} from '#lib/server/testing/access-fixtures.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import * as layoutModule from './+layout.server.js';

interface PageServerModule {
	load: (event: unknown) => Promise<Record<string, unknown>>;
}

const modules = import.meta.glob<PageServerModule>(['./+page.server.ts', './*/+page.server.ts'], {
	eager: true
});

const routes = Object.entries(modules)
	.map(([file, mod]) => {
		const sub = file.replace(/^\.\//, '').replace(/\/?\+page\.server\.ts$/, '');
		return { file, suffix: sub ? `/${sub}` : '', load: mod.load };
	})
	.sort((a, b) => a.file.localeCompare(b.file));

const RECEIVED_AT = new Date('2026-12-09T20:05:00Z');
const asUser = (u: UserFixture): AuthUser => ({ id: u.id, email: u.email, isAdmin: u.isAdmin });

async function invoke(
	loadFn: PageServerModule['load'],
	user: AuthUser | null,
	slug: string,
	suffix: string
) {
	const setHeaders = vi.fn();
	const event = {
		url: new URL(`https://avances.astel.mx/p/${slug}${suffix}`),
		params: { slug },
		locals: { user, session: null, authUnavailable: false },
		setHeaders
	};
	try {
		const data = await loadFn(event);
		return { ok: true as const, data, setHeaders };
	} catch (error) {
		if (isRedirect(error)) {
			return { ok: false as const, redirect: [error.status, error.location] as const, setHeaders };
		}
		if (isHttpError(error)) {
			return {
				ok: false as const,
				error: [error.status, error.body.message] as const,
				setHeaders
			};
		}
		throw error;
	}
}

describe('frontera de acceso en todas las rutas de /p/[slug] (FR-070, T158)', () => {
	const mailbox = createMailbox();
	let d1: TestD1;
	let member: AuthUser;
	let admin: AuthUser;

	beforeAll(async () => {
		d1 = await createTestD1();
		const client = await insertClient(d1.db, { slug: 'ejemplo', name: 'Cliente de ejemplo' });
		const demo = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'demo',
			name: 'Proyecto demo'
		});
		await insertProject(d1.db, { clientId: client.id, slug: 'ajeno', name: 'Proyecto ajeno' });

		const person = await insertUser(d1.db, { email: 'cliente@example.com' });
		member = asUser(person);
		admin = asUser(await insertUser(d1.db, { email: 'admin@example.com', isAdmin: true }));
		await addMember(d1.db, demo.id, person.id);

		await setProjectConfig(d1.db, demo.id, sampleConfig('demo'), RECEIVED_AT);
		for (const state of SAMPLE_STATES) {
			await setSpecState(d1.db, demo.id, { ...state, updatedAt: RECEIVED_AT });
		}
	}, 30_000);

	afterAll(() => d1.dispose());
	beforeEach(() => fillTestEnv({ db: d1.db, mailbox }));

	it('+layout.server.ts solo exporta csr = false y no define load', () => {
		expect(layoutModule.csr).toBe(false);
		expect('load' in layoutModule).toBe(false);
	});

	it('descubre al menos una ruta en /p/[slug]', () => {
		expect(routes.length).toBeGreaterThanOrEqual(1);
	});

	describe.each(routes)('ruta $file', ({ suffix, load }) => {
		it('sin sesión redirige 303 a /login con redirectTo', async () => {
			const res = await invoke(load, null, 'demo', suffix);
			expect(res.ok).toBe(false);
			if (!res.ok) {
				expect(res.redirect).toEqual([
					303,
					`/login?redirectTo=${encodeURIComponent(`/p/demo${suffix}`)}`
				]);
			}
		});

		it('proyecto ajeno, inexistente y slug inválido responden exactamente el mismo 404', async () => {
			const ajeno = await invoke(load, member, 'ajeno', suffix);
			const inexistente = await invoke(load, member, 'no-existe', suffix);
			const invalido = await invoke(load, member, 'No_Valido!', suffix);

			expect(ajeno.ok).toBe(false);
			expect(inexistente.ok).toBe(false);
			expect(invalido.ok).toBe(false);
			if (!ajeno.ok && !inexistente.ok && !invalido.ok) {
				expect(ajeno.error).toEqual([404, 'Not found']);
				expect(inexistente.error).toEqual(ajeno.error);
				expect(invalido.error).toEqual(ajeno.error);
			}
		});

		it('miembro accede con Cache-Control private, no-store y sin isAdmin; admin recibe isAdmin: true', async () => {
			const asMember = await invoke(load, member, 'demo', suffix);
			expect(asMember.ok).toBe(true);
			if (asMember.ok) {
				expect(asMember.setHeaders).toHaveBeenCalledWith({ 'cache-control': 'private, no-store' });
				expect('isAdmin' in asMember.data).toBe(false);
			}

			const asAdmin = await invoke(load, admin, 'ajeno', suffix);
			expect(asAdmin.ok).toBe(true);
			if (asAdmin.ok) {
				expect(asAdmin.data.isAdmin).toBe(true);
			}
		});
	});
});
