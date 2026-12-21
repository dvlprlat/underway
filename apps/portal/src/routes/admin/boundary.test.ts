// Frontera de TODAS las páginas y acciones de `/admin` (spec 012, contracts/rutas.md "Pruebas de
// frontera"; FR-050 a FR-055, SC-006). Descubre los archivos, así que una ruta o una acción nueva sin
// guardia o sin contrato rompe la prueba.
import { isActionFailure, isHttpError, isRedirect, type Action } from '@sveltejs/kit';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminPageEvent, adminUser, resetAdminTables } from '#lib/server/admin/test-fixtures.js';
import { requireProjectMember } from '#lib/server/auth/guards.js';
import type { AuthUser } from '#lib/server/auth/types.js';
import type { FakeGithub } from '#lib/server/github/fake-github.js';
import {
	fakeWithRepo,
	REPO_ID,
	resetGithubTables,
	seedConnection,
	WEBHOOK_SECRET
} from '#lib/server/github/test-fixtures.js';
import { setSpecState } from '#lib/server/project-view-fixtures.js';
import {
	addMember,
	fillTestEnv,
	insertClient,
	insertProject,
	insertUser
} from '#lib/server/testing/access-fixtures.js';
import { env } from '#lib/server/testing/cloudflare-workers.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import { load as layoutLoad } from './+layout.server.js';
import { ADMIN_ROUTES, type AdminAction, type AdminRoute, type SeedIds } from './route-table.js';

interface PageModule {
	load?: (event: never) => unknown;
	actions?: Record<string, Action>;
}

const MODULES = import.meta.glob<PageModule>('./**/+page.server.ts', { eager: true });

/** `./proyectos/[slug]/+page.server.ts` → `/admin/proyectos/[slug]`. */
const PAGES = new Map(
	Object.entries(MODULES).map(([file, module]) => [
		`/admin${file.slice(1, -'/+page.server.ts'.length)}`,
		module
	])
);

const TABLES = [
	'clients',
	'projects',
	'user',
	'project_members',
	'ingest_tokens',
	'spec_states',
	'snapshots',
	'events',
	'project_days',
	'github_installations',
	'github_repositories',
	'github_connections',
	'github_deliveries',
	'project_notifications',
	'notification_optouts',
	'notification_global_optouts',
	'notification_runs',
	'notification_deliveries',
	'rate_limit'
];

const SECRET_PROJECT = 'Proyecto secreto';

describe('frontera de /admin', () => {
	let d1: TestD1;
	const mailbox = createMailbox();
	let gh: FakeGithub;
	let ids: SeedIds;
	/** Objetos que son de `otro`, no de `demo`. */
	let foreign: SeedIds;
	let member: AuthUser;

	beforeAll(async () => {
		d1 = await createTestD1();
	});

	afterAll(() => d1.dispose());

	const resetState = async () => {
		await resetGithubTables(d1.db);
		await resetAdminTables(d1.db);
		await d1.db.exec('DELETE FROM rate_limit');
		const client = await insertClient(d1.db, { slug: 'ejemplo', name: 'Cliente secreto' });
		const projectIds: Record<string, string> = {};
		const seed = async (slug: string, name: string, email: string, specId: string) => {
			const project = await insertProject(d1.db, { clientId: client.id, slug, name });
			projectIds[slug] = project.id;
			const user = await insertUser(d1.db, { email });
			await addMember(d1.db, project.id, user.id);
			await d1.db
				.prepare(
					`INSERT INTO ingest_tokens (id, project_id, token_hash, prefix, created_at)
					 VALUES (?, ?, ?, 'avn_aa', 1)`
				)
				.bind(`llave-${slug}`, project.id, `hash-${slug}`)
				.run();
			await setSpecState(d1.db, project.id, {
				specId,
				status: 'done',
				total: 1,
				done: 1,
				updatedAt: new Date(1)
			});
			return { user, ids: { specId, tokenId: `llave-${slug}`, member: email } };
		};
		const demo = await seed('demo', SECRET_PROJECT, 'cliente@example.com', '001-base');
		const other = await seed('otro', 'Otro', 'de-otro@example.com', '002-otro');
		member = demo.user;
		const common = { repoId: String(REPO_ID), clientSlug: 'ejemplo' };
		ids = { ...common, ...demo.ids };
		foreign = { ...common, ...other.ids };

		fillTestEnv({ db: d1.db, mailbox });
		mailbox.clear();
		// App de GitHub configurada y una conexión: las acciones de 009 harían algo si no se frenaran.
		({ gh } = fakeWithRepo());
		Object.assign(env, {
			GITHUB_APP_CLIENT_ID: gh.clientId,
			GITHUB_APP_SLUG: 'avances-prueba',
			GITHUB_APP_PRIVATE_KEY: gh.privateKeyPem,
			GITHUB_WEBHOOK_SECRET: WEBHOOK_SECRET
		});
		vi.stubGlobal('fetch', gh.fetch);
		await seedConnection(d1.db, projectIds.demo);
	};

	beforeEach(resetState);

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	/** Todas las filas, para comprobar que algo no escribió. */
	async function snapshot(): Promise<Record<string, unknown[]>> {
		const results = await d1.db.batch(
			TABLES.map((table) => d1.db.prepare(`SELECT * FROM "${table}"`))
		);
		return Object.fromEntries(TABLES.map((table, i) => [table, results[i].results]));
	}

	const pathOf = (route: string, slug = 'demo') => route.replace('[slug]', slug);
	const paramsOf = (route: string, slug = 'demo'): Record<string, string> =>
		route.includes('[slug]') ? { slug } : {};

	function actionOf(route: string, name: string): Action {
		const action = PAGES.get(route)?.actions?.[name];
		if (!action) throw new Error(`no existe ${route}?/${name}`);
		return action;
	}

	/** Ejecuta una acción y devuelve lo que respondió o lo que lanzó. */
	async function run(
		route: string,
		name: string,
		user: AuthUser | null,
		fields: Record<string, string>,
		slug = 'demo'
	): Promise<{ result?: unknown; thrown?: unknown }> {
		const event = adminPageEvent({
			user,
			path: pathOf(route, slug),
			params: paramsOf(route, slug),
			action: name,
			fields
		});
		try {
			return { result: await actionOf(route, name)(event) };
		} catch (thrown) {
			return { thrown };
		}
	}

	async function load(route: string, user: AuthUser | null, slug = 'demo') {
		const module = PAGES.get(route);
		const event = adminPageEvent({
			user,
			path: pathOf(route, slug),
			params: paramsOf(route, slug)
		});
		try {
			return { result: await module?.load?.(event as never) };
		} catch (thrown) {
			return { thrown };
		}
	}

	const everyAction = (): [AdminRoute, AdminAction][] =>
		ADMIN_ROUTES.flatMap((page) =>
			page.actions.map((action): [AdminRoute, AdminAction] => [page, action])
		);

	/** El 404 que da un proyecto inexistente a cualquiera (FR-016 de 002). */
	async function notFound(user: AuthUser): Promise<{ status: number; body: unknown }> {
		const event = adminPageEvent({ user, path: '/p/no-existe' });
		const thrown = await requireProjectMember(event, 'no-existe').then(
			() => null,
			(error: unknown) => error
		);
		if (!isHttpError(thrown)) throw new Error('se esperaba un 404');
		return { status: thrown.status, body: thrown.body };
	}

	it('las páginas y acciones que existen son exactamente las de la tabla (FR-050)', () => {
		const found = [...PAGES]
			.map(([route, module]) => [route, Object.keys(module.actions ?? {}).sort()])
			.sort();
		const expected = ADMIN_ROUTES.map((page) => [
			page.route,
			page.actions.map((action) => action.name).sort()
		]).sort();
		expect(found).toEqual(expected);
		// Todas tienen `load`: sin él, la página no comprobaría nada al verla.
		for (const [route, module] of PAGES) expect(typeof module.load, route).toBe('function');
	});

	it('sin +server ni páginas sin +page.server.ts: nada de /admin se sirve sin guardia', () => {
		// Un `+server` no pasa por `load` ni por `adminAction`, y las pruebas de abajo no lo verían.
		expect(
			Object.keys(import.meta.glob(['./**/+server.ts', './**/+server.js', './**/+page.server.js']))
		).toEqual([]);
		const components = Object.keys(import.meta.glob('./**/+page*.svelte'));
		expect(components.length).toBeGreaterThan(0);
		for (const component of components) {
			const folder = component.slice(0, component.lastIndexOf('/'));
			expect(Object.keys(MODULES), component).toContain(`${folder}/+page.server.ts`);
		}
	});

	it('sin +layout.svelte ni +error.svelte: el 404 no se distingue del de fuera de /admin', () => {
		expect(Object.keys(import.meta.glob('./**/+{layout,error}.svelte'))).toEqual([]);
	});

	it('un cliente recibe el 404 de una página inexistente en cada load y acción, sin efectos', async () => {
		const reference = await notFound(member);
		const before = await snapshot();
		const check = (label: string, { result, thrown }: { result?: unknown; thrown?: unknown }) => {
			expect(result, label).toBeUndefined();
			expect(isHttpError(thrown), label).toBe(true);
			if (isHttpError(thrown)) {
				expect({ status: thrown.status, body: thrown.body }, label).toEqual(reference);
				expect(JSON.stringify(thrown), label).not.toMatch(/secreto|demo/);
			}
		};

		check(
			'+layout.server.ts',
			await (async () => {
				try {
					return { result: await layoutLoad(adminPageEvent({ user: member }) as never) };
				} catch (thrown) {
					return { thrown };
				}
			})()
		);
		for (const route of PAGES.keys()) {
			check(`load ${route}`, await load(route, member));
		}
		for (const [{ route }, action] of everyAction()) {
			const fields = { ...action.fields(ids), confirmar: 'si' };
			check(`${route}?/${action.name}`, await run(route, action.name, member, fields));
		}

		expect(await snapshot()).toEqual(before);
		expect(mailbox.messages).toEqual([]);
		expect(gh.requests).toEqual([]);
	});

	it('sin sesión, 303 a /login sin efectos', async () => {
		const before = await snapshot();
		const check = (route: string, label: string, { thrown }: { thrown?: unknown }) => {
			expect(isRedirect(thrown), label).toBe(true);
			if (isRedirect(thrown)) {
				expect(thrown.status, label).toBe(303);
				expect(thrown.location, label).toBe(
					`/login?redirectTo=${encodeURIComponent(pathOf(route))}`
				);
			}
		};
		for (const route of PAGES.keys()) check(route, `load ${route}`, await load(route, null));
		for (const [{ route }, action] of everyAction()) {
			const fields = { ...action.fields(ids), confirmar: 'si' };
			check(route, `${route}?/${action.name}`, await run(route, action.name, null, fields));
		}
		expect(await snapshot()).toEqual(before);
		expect(mailbox.messages).toEqual([]);
		expect(gh.requests).toEqual([]);
	});

	it('con un proyecto que no existe, ninguna acción de proyecto cambia nada', async () => {
		const admin = await adminUser(d1.db);
		const reference = await notFound(member);
		for (const route of PAGES.keys()) {
			if (!route.includes('[slug]')) continue;
			const { thrown } = await load(route, admin, 'no-existe');
			expect(isHttpError(thrown), route).toBe(true);
			if (isHttpError(thrown)) {
				expect({ status: thrown.status, body: thrown.body }, route).toEqual(reference);
			}
		}

		const before = await snapshot();
		for (const [{ route }, action] of everyAction()) {
			if (!route.includes('[slug]')) continue;
			for (const confirmar of ['si', '']) {
				const label = `${route}?/${action.name} confirmar=${confirmar}`;
				const fields = { ...action.fields(ids), confirmar };
				const { result } = await run(route, action.name, admin, fields, 'no-existe');
				expect(isActionFailure(result), label).toBe(true);
				if (isActionFailure(result)) expect(result.status, label).toBe(404);
			}
		}
		expect(await snapshot()).toEqual(before);
		expect(mailbox.messages).toEqual([]);
		expect(gh.requests).toEqual([]);
	});

	it('ninguna acción cambia quién es administrador, con ningún campo (T82, FR-054)', async () => {
		const admin = await adminUser(d1.db);
		const flags = async () =>
			(await d1.db.prepare('SELECT email, is_admin FROM user ORDER BY email').all()).results;
		const before = await flags();
		for (const [{ route }, action] of everyAction()) {
			await run(route, action.name, admin, {
				...action.fields(ids),
				confirmar: 'si',
				isAdmin: 'true',
				is_admin: '1',
				admin: 'true'
			});
		}
		// Puede haber personas nuevas (invitar), ninguna administradora.
		const after = await flags();
		expect(after).toEqual(expect.arrayContaining(before));
		expect(after.filter((row) => row.is_admin)).toEqual(before.filter((row) => row.is_admin));
	});

	it('las acciones que cortan algo no cambian nada sin confirmar=si, y con él sí (T81, FR-051)', async () => {
		let admin = await adminUser(d1.db);
		const confirmed = everyAction().filter(([, action]) => action.confirm);
		expect([...new Set(confirmed.map(([, action]) => action.name))].sort()).toEqual([
			'desconectarRepo',
			'quitarMiembro',
			'reiniciarSpec',
			'revocarToken'
		]);
		const executed = new Set<string>();
		for (const [{ route }, action] of confirmed) {
			if (executed.has(action.name)) {
				await resetState();
				admin = await adminUser(d1.db);
			}
			executed.add(action.name);
			const label = `${route}?/${action.name}`;
			for (const confirmar of [undefined, 'no', 'SI']) {
				const before = await snapshot();
				const fields = { ...action.fields(ids), ...(confirmar ? { confirmar } : {}) };
				const { result } = await run(route, action.name, admin, fields);
				expect(result, label).toHaveProperty('confirm');
				expect(await snapshot(), label).toEqual(before);
			}
			const before = await snapshot();
			await run(route, action.name, admin, { ...action.fields(ids), confirmar: 'si' });
			expect(await snapshot(), `${label} confirmada`).not.toEqual(before);
		}
		expect(mailbox.messages).toEqual([]);
	}, 15_000);

	it('con un objeto de otro proyecto, error y nada cambia', async () => {
		const admin = await adminUser(d1.db);
		const before = await snapshot();
		const withObject = everyAction().filter(([{ route }, action]) => {
			const fields = action.fields(ids);
			const others = action.fields(foreign);
			return route.includes('[slug]') && JSON.stringify(fields) !== JSON.stringify(others);
		});
		expect([...new Set(withObject.map(([, action]) => action.name))].sort()).toEqual([
			'quitarMiembro',
			'reenviarInvitacion',
			'reiniciarSpec',
			'revocarToken'
		]);
		for (const [{ route }, action] of withObject) {
			for (const confirmar of ['si', '']) {
				const label = `${route}?/${action.name} confirmar=${confirmar}`;
				const fields = { ...action.fields(foreign), confirmar };
				const { result } = await run(route, action.name, admin, fields);
				expect(isActionFailure(result), label).toBe(true);
				if (isActionFailure(result)) expect(result.status, label).toBe(404);
			}
		}
		expect(await snapshot()).toEqual(before);
	});

	it('solo la respuesta de generarToken lleva la llave: ni loads ni registros (FR-053)', async () => {
		const logged: string[] = [];
		for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
			vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
				logged.push(args.map(String).join(' '));
			});
		}
		const admin = await adminUser(d1.db);
		const generators = everyAction().filter(([, action]) => action.name === 'generarToken');
		expect(generators.length).toBeGreaterThan(0);
		const keys: string[] = [];
		for (const [{ route }] of generators) {
			const { result } = await run(route, 'generarToken', admin, {});
			const key = /avn_[A-Za-z0-9_-]{20,}/.exec(JSON.stringify(result))?.[0];
			expect(key, route).toBeDefined();
			keys.push(key!);
		}

		const seen: string[] = [];
		for (const route of PAGES.keys()) {
			const { result } = await load(route, admin);
			expect(result, route).toBeDefined();
			seen.push(JSON.stringify(result));
		}
		for (const [{ route }, action] of everyAction()) {
			if (action.name === 'generarToken') continue;
			const response = await run(route, action.name, admin, {
				...action.fields(ids),
				confirmar: 'si'
			});
			seen.push(JSON.stringify(response));
		}

		expect(logged.length).toBeGreaterThan(0);
		for (const key of keys) {
			expect(seen.join('\n')).not.toContain(key);
			expect(logged.join('\n')).not.toContain(key);
		}
		// Tampoco quedan en los registros los correos ni lo escrito (FR-055).
		expect(logged.join('\n')).not.toMatch(/@example\.com|Otro nombre|Proyecto nuevo/);
	});
});
