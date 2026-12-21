// Alta de cliente y proyecto juntos, y corregir la dirección (spec 012, contracts/direccion.md; SC-007).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb, type Db } from '#lib/server/db/index.js';
import { projectNotifications, projects } from '#lib/server/db/schema.js';
import { eq } from 'drizzle-orm';
import {
	addMember,
	insertClient,
	insertProject,
	insertUser
} from '#lib/server/testing/access-fixtures.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { AdminError } from './errors.js';
import {
	changeProjectSlug,
	createProjectWithClient,
	type CreateProjectWithClientInput
} from './onboarding.js';
import { createProject } from './projects.js';
import { resetAdminTables } from './test-fixtures.js';

const NOW = new Date('2026-12-19T18:00:00Z');

/**
 * La misma base, pero `before` corre entre la lectura y la primera escritura: otra alta que entra en
 * medio. Cada vuelta del servicio hace un `batch` de lectura y uno de escritura.
 */
function racing(db: Db, before: () => Promise<unknown>): Db {
	let calls = 0;
	return new Proxy(db, {
		get(target, property, receiver) {
			if (property !== 'batch') return Reflect.get(target, property, receiver) as unknown;
			return async (statements: Parameters<Db['batch']>[0]) => {
				calls += 1;
				if (calls === 2) await before();
				return target.batch(statements);
			};
		}
	});
}

describe('createProjectWithClient', () => {
	let d1: TestD1;
	let db: Db;

	beforeAll(async () => {
		d1 = await createTestD1();
		db = getDb(d1.db);
	});

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await d1.db.exec('DROP TRIGGER IF EXISTS falla_provocada');
		await d1.db.exec('DELETE FROM github_connections');
		await resetAdminTables(d1.db);
	});

	const create = (input: CreateProjectWithClientInput, base: Db = db) =>
		createProjectWithClient({ db: base, now: () => NOW }, input);

	const failure = async (input: CreateProjectWithClientInput, base: Db = db) => {
		const error = await create(input, base).then(
			(result) => result,
			(reason: unknown) => reason
		);
		expect(error).toBeInstanceOf(AdminError);
		const { code, detail } = error as AdminError;
		return { code, detail };
	};

	const rows = async () => {
		const clientRows = await d1.db
			.prepare('SELECT slug, name, created_at FROM clients ORDER BY slug')
			.all<{ slug: string; name: string; created_at: number }>();
		const projectRows = await d1.db
			.prepare(
				`SELECT p.slug, p.name, p.status, c.slug AS client, p.created_at, p.config_json, p.closed_at
				 FROM projects p JOIN clients c ON c.id = p.client_id ORDER BY p.slug`
			)
			.all<{
				slug: string;
				name: string;
				status: string;
				client: string;
				created_at: number;
				config_json: string | null;
				closed_at: number | null;
			}>();
		return { clients: clientRows.results, projects: projectRows.results };
	};
	const slugs = async () => {
		const all = await rows();
		return {
			clients: all.clients.map((c) => c.slug),
			projects: all.projects.map((p) => `${p.client}/${p.slug}`).sort()
		};
	};

	/** Proyecto ya en uso: con una llave, aunque esté revocada. */
	const inUse = async (projectId: string) => {
		await d1.db
			.prepare(
				`INSERT INTO ingest_tokens (id, project_id, token_hash, prefix, created_at, revoked_at)
				 VALUES (?, ?, ?, 'avn_aa', 1, 2)`
			)
			.bind(`t-${projectId}`, projectId, `h-${projectId}`)
			.run();
	};

	const seedCafe = async () => {
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café Tres Ríos' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'sitio-web',
			name: 'Sitio web'
		});
		return { client, project };
	};

	it('cliente nuevo: crea los dos, con las direcciones que salen de los nombres', async () => {
		await expect(
			create({ client: { newName: '  Café Tres Ríos ' }, name: ' Tienda en línea ' })
		).resolves.toEqual({ kind: 'created', slug: 'tienda-en-linea' });
		expect(await rows()).toEqual({
			clients: [{ slug: 'cafe-tres-rios', name: 'Café Tres Ríos', created_at: NOW.getTime() }],
			projects: [
				{
					slug: 'tienda-en-linea',
					name: 'Tienda en línea',
					status: 'active',
					client: 'cafe-tres-rios',
					created_at: NOW.getTime(),
					config_json: null,
					closed_at: null
				}
			]
		});
	});

	it('cliente existente: solo crea el proyecto', async () => {
		await seedCafe();
		await expect(create({ client: { slug: 'cafe' }, name: 'Tienda' })).resolves.toEqual({
			kind: 'created',
			slug: 'tienda'
		});
		expect(await slugs()).toEqual({
			clients: ['cafe'],
			projects: ['cafe/sitio-web', 'cafe/tienda']
		});
	});

	it('cliente sin nombre utilizable: identificador "cliente", y "cliente-2" para el siguiente', async () => {
		await create({ client: { newName: '日本' }, name: 'Uno' });
		await create({ client: { newName: '中国' }, name: 'Dos' });
		expect((await slugs()).clients).toEqual(['cliente', 'cliente-2']);
	});

	it('dirección ocupada salida del nombre: con el cliente, luego -2', async () => {
		await seedCafe();
		await create({ client: { newName: 'Norte' }, name: 'Sitio web' });
		await create({ client: { newName: 'Sur' }, name: 'Sitio web', slug: '' });
		await insertProject(d1.db, {
			clientId: (await insertClient(d1.db, { slug: 'x', name: 'X' })).id,
			slug: 'sitio-web-este',
			name: 'Otro'
		});
		await create({ client: { newName: 'Este' }, name: 'Sitio web' });
		expect((await slugs()).projects).toEqual([
			'cafe/sitio-web',
			'este/sitio-web-2',
			'norte/sitio-web-norte',
			'sur/sitio-web-sur',
			'x/sitio-web-este'
		]);
	});

	it('dirección escrita a mano y libre: se usa tal cual', async () => {
		await seedCafe();
		await expect(
			create({ client: { slug: 'cafe' }, name: 'Tienda', slug: 'mi-tienda' })
		).resolves.toEqual({ kind: 'created', slug: 'mi-tienda' });
	});

	it('cada error no escribe nada', async () => {
		const { project } = await seedCafe();
		await inUse(project.id);
		const before = await rows();

		expect(await failure({ client: { slug: 'no-existe' }, name: 'Tienda' })).toEqual({
			code: 'client_not_found',
			detail: {}
		});
		expect(await failure({ client: { slug: '../x' }, name: 'Tienda' })).toMatchObject({
			code: 'client_not_found'
		});
		// El mismo cliente sin contar acentos ni mayúsculas.
		expect(await failure({ client: { newName: 'cafe TRES rios' }, name: 'Tienda' })).toEqual({
			code: 'client_name_exists',
			detail: { name: 'Café Tres Ríos' }
		});
		expect(await failure({ client: { newName: 'cafe tres rios' }, name: 'Sitio Web' })).toEqual({
			code: 'client_name_exists',
			detail: { name: 'Café Tres Ríos' }
		});
		expect(await failure({ client: { slug: 'cafe' }, name: 'sitio  WEB' })).toEqual({
			code: 'project_name_exists',
			detail: { clientName: 'Café Tres Ríos', name: 'Sitio web', projectSlug: 'sitio-web' }
		});
		expect(await failure({ client: { slug: 'cafe' }, name: '日本語' })).toEqual({
			code: 'slug_unusable',
			detail: {}
		});
		expect(await failure({ client: { slug: 'cafe' }, name: 'Tienda', slug: 'Mi Tienda' })).toEqual({
			code: 'slug_unusable',
			detail: { suggestion: 'mi-tienda' }
		});
		expect(await failure({ client: { slug: 'cafe' }, name: 'Tienda', slug: '¡!' })).toEqual({
			code: 'slug_unusable',
			detail: {}
		});
		expect(await failure({ client: { slug: 'cafe' }, name: 'Tienda', slug: 'sitio-web' })).toEqual({
			code: 'project_exists',
			detail: { suggestion: 'sitio-web-cafe' }
		});
		for (const input of [
			{ client: { slug: 'cafe' }, name: '  ' },
			{ client: { slug: 'cafe' }, name: 'a'.repeat(121) },
			{ client: { newName: '' }, name: 'Tienda' },
			{ client: { newName: 'dos\nrenglones' }, name: 'Tienda' }
		]) {
			expect(await failure(input)).toMatchObject({ code: 'invalid_body' });
		}
		expect(await rows()).toEqual(before);
	});

	it('todos los candidatos ocupados: se pide escribirla', async () => {
		const client = await insertClient(d1.db, { slug: 'x', name: 'X' });
		for (const slug of [
			'demo',
			'demo-x',
			...Array.from({ length: 19 }, (_, i) => `demo-${i + 2}`)
		]) {
			await insertProject(d1.db, { clientId: client.id, slug, name: slug });
		}
		await insertClient(d1.db, { slug: 'y', name: 'Y' });
		await insertProject(d1.db, { clientId: client.id, slug: 'demo-y', name: 'demo-y' });
		expect(await failure({ client: { slug: 'y' }, name: 'Demo' })).toMatchObject({
			code: 'slug_unusable'
		});
	});

	it('repetir un alta sin estrenar la continúa sin escribir, con cliente nuevo o existente', async () => {
		await create({ client: { newName: 'Norte' }, name: 'Tienda' });
		const before = await rows();
		await expect(create({ client: { newName: 'norte' }, name: 'TIENDA' })).resolves.toEqual({
			kind: 'resumed',
			slug: 'tienda'
		});
		await expect(
			create({ client: { slug: 'norte' }, name: 'Tienda', slug: 'tienda' })
		).resolves.toEqual({ kind: 'resumed', slug: 'tienda' });
		// Una dirección escrita distinta no se usa, y el resultado lo dice (para avisar en pantalla).
		await expect(
			create({ client: { slug: 'norte' }, name: 'Tienda', slug: 'otra' })
		).resolves.toEqual({ kind: 'resumed', slug: 'tienda', ignoredSlug: 'otra' });
		expect(await rows()).toEqual(before);
	});

	it.each([
		['símbolos', 'App C++', 'App C#'],
		['otro alfabeto', 'Proyecto 東京', 'Proyecto 大阪'],
		['marcas que no son acentos', 'Aula がっこう', 'Aula かっこう'],
		['breve cirílica', 'Plaza Май', 'Plaza Маи'],
		['más de 60 caracteres', `${'Portal '.repeat(10)}norte`, `${'Portal '.repeat(10)}sur`]
	])(
		'dos nombres distintos no son el mismo (%s), ni en proyectos ni en clientes',
		async (_c, a, b) => {
			await create({ client: { newName: `Cliente ${a}` }, name: a });
			await expect(
				create({ client: { slug: (await slugs()).clients[0] }, name: b })
			).resolves.toMatchObject({ kind: 'created' });
			await expect(create({ client: { newName: `Cliente ${b}` }, name: a })).resolves.toMatchObject(
				{
					kind: 'created'
				}
			);
			const all = await rows();
			expect(all.clients).toHaveLength(2);
			expect(all.projects).toHaveLength(3);
		}
	);

	it('acentos, mayúsculas y espacios repetidos no cambian el nombre', async () => {
		await create({ client: { newName: 'Peña   Ríos' }, name: 'Tienda en línea' });
		await expect(
			create({ client: { newName: 'pena rios' }, name: '  TIENDA   EN LINEA ' })
		).resolves.toMatchObject({ kind: 'resumed', slug: 'tienda-en-linea' });
		// La misma letra escrita en una o en dos partes.
		await expect(
			create({ client: { newName: 'Peña Ríos'.normalize('NFD') }, name: 'Tienda en línea' })
		).resolves.toMatchObject({ kind: 'resumed' });
		expect((await rows()).projects).toHaveLength(1);
	});

	// `snapshots` no tiene índice por proyecto: revisar todos los proyectos recorre todos los envíos.
	it('solo mira si están sin estrenar los proyectos de ese cliente con ese nombre', async () => {
		await seedCafe();
		await create({ client: { newName: 'Norte' }, name: 'Sitio web' });
		const sent: string[] = [];
		const base = getDb(
			new Proxy(d1.db, {
				get(target, property) {
					if (property === 'prepare') {
						return (query: string) => {
							sent.push(query);
							return target.prepare(query);
						};
					}
					const value = Reflect.get(target, property) as unknown;
					return typeof value === 'function'
						? (value as (...args: unknown[]) => unknown).bind(target)
						: value;
				}
			})
		);
		const onSnapshots = () => sent.filter((query) => query.includes('snapshots'));

		await create({ client: { slug: 'cafe' }, name: 'Tienda' }, base);
		await create({ client: { newName: 'Sur' }, name: 'Sitio web' }, base);
		expect(sent.length).toBeGreaterThan(0);
		expect(onSnapshots()).toEqual([]);

		await expect(create({ client: { slug: 'cafe' }, name: 'tienda' }, base)).resolves.toMatchObject(
			{ kind: 'resumed' }
		);
		expect(onSnapshots()).toHaveLength(1);
		expect(onSnapshots()[0]).toContain('"projects"."id" in (?)');
	});

	it('un proyecto terminado no se retoma, aunque nadie lo haya usado', async () => {
		await create({ client: { newName: 'Norte' }, name: 'Tienda' });
		await d1.db.exec("UPDATE projects SET status = 'finished', closed_at = 1");
		const before = await rows();

		expect(await failure({ client: { slug: 'norte' }, name: 'Tienda' })).toEqual({
			code: 'project_name_exists',
			detail: { clientName: 'Norte', name: 'Tienda', projectSlug: 'tienda' }
		});
		expect(await failure({ client: { newName: 'Norte' }, name: 'Tienda' })).toEqual({
			code: 'client_name_exists',
			detail: { name: 'Norte' }
		});
		expect(await rows()).toEqual(before);
	});

	it('el mismo nombre en otro cliente no estorba', async () => {
		await seedCafe();
		await expect(create({ client: { newName: 'Norte' }, name: 'Sitio web' })).resolves.toEqual({
			kind: 'created',
			slug: 'sitio-web-norte'
		});
	});

	it.each([
		['con cliente nuevo', { newName: 'Norte' }],
		['con cliente existente', { slug: 'cafe' }]
	])('dos altas iguales a la vez (%s): un solo proyecto', async (_case, client) => {
		await seedCafe();
		const results = await Promise.all([
			create({ client, name: 'Tienda' }),
			create({ client, name: 'Tienda' })
		]);
		expect(results.map((r) => r.kind).sort()).toEqual(['created', 'resumed']);
		expect(results.map((r) => r.slug)).toEqual(['tienda', 'tienda']);
		const all = await rows();
		expect(all.projects.filter((p) => p.name === 'Tienda')).toHaveLength(1);
		expect(all.clients.filter((c) => c.name === 'Norte').length).toBeLessThanOrEqual(1);
		expect(all.clients).toHaveLength('newName' in client ? 2 : 1);
	});

	it('choque de dirección por carrera: reintenta con la siguiente y el cliente no queda suelto', async () => {
		const other = await insertClient(d1.db, { slug: 'x', name: 'X' });
		const base = racing(db, () =>
			insertProject(d1.db, { clientId: other.id, slug: 'tienda', name: 'Ajeno' })
		);
		await expect(create({ client: { newName: 'Norte' }, name: 'Tienda' }, base)).resolves.toEqual({
			kind: 'created',
			slug: 'tienda-norte'
		});
		expect(await slugs()).toEqual({
			clients: ['norte', 'x'],
			projects: ['norte/tienda-norte', 'x/tienda']
		});
	});

	it('dirección escrita a mano que se ocupa en medio: error con propuesta y nada suelto', async () => {
		const other = await insertClient(d1.db, { slug: 'x', name: 'X' });
		const base = racing(db, () =>
			insertProject(d1.db, { clientId: other.id, slug: 'mia', name: 'Ajeno' })
		);
		expect(
			await failure({ client: { newName: 'Norte' }, name: 'Tienda', slug: 'mia' }, base)
		).toEqual({ code: 'project_exists', detail: { suggestion: 'mia-norte' } });
		expect(await slugs()).toEqual({ clients: ['x'], projects: ['x/mia'] });
	});

	// Sin la condición del `INSERT` del cliente entrarían dos clientes "Norte".
	it('el mismo cliente creado en medio con otro identificador: no se duplica', async () => {
		const base = racing(db, () => insertClient(d1.db, { slug: 'norte-cli', name: 'NORTE' }));
		expect(await failure({ client: { newName: 'Norte' }, name: 'Tienda' }, base)).toEqual({
			code: 'client_name_exists',
			detail: { name: 'NORTE' }
		});
		expect(await slugs()).toEqual({ clients: ['norte-cli'], projects: [] });
	});

	// Sin la condición del `INSERT` del proyecto quedarían dos "Tienda" del mismo cliente.
	it('el mismo proyecto creado en medio con otra dirección: se continúa, no se duplica', async () => {
		const { client } = await seedCafe();
		const base = racing(db, () =>
			insertProject(d1.db, { clientId: client.id, slug: 'tienda-cafe', name: 'Tienda' })
		);
		await expect(create({ client: { slug: 'cafe' }, name: 'Tienda' }, base)).resolves.toEqual({
			kind: 'resumed',
			slug: 'tienda-cafe'
		});
		expect((await slugs()).projects).toEqual(['cafe/sitio-web', 'cafe/tienda-cafe']);
	});

	it('si otra alta gana siempre, se rinde tras 3 reintentos sin escribir', async () => {
		await seedCafe();
		let calls = 0;
		let reads = 0;
		const base = new Proxy(db, {
			get(target, property, receiver) {
				if (property !== 'batch') return Reflect.get(target, property, receiver) as unknown;
				return async (statements: Parameters<Db['batch']>[0]) => {
					calls += 1;
					if (calls % 2 === 1) reads += 1;
					else
						await insertProject(d1.db, {
							clientId: (await d1.db.prepare('SELECT id FROM clients').first<{ id: string }>())!.id,
							slug: `ruido-${reads}`,
							name: `Ruido ${reads}`
						});
					return target.batch(statements);
				};
			}
		});
		expect(await failure({ client: { slug: 'cafe' }, name: 'Tienda' }, base)).toMatchObject({
			code: 'project_exists'
		});
		expect(reads).toBe(4);
		expect((await rows()).projects.map((p) => p.name)).not.toContain('Tienda');
	});

	it('50 altas con fallas provocadas: nunca queda un cliente sin su proyecto (SC-007)', async () => {
		// La base rechaza el proyecto después de haber insertado el cliente en el mismo `batch`.
		await d1.db.exec(
			"CREATE TRIGGER falla_provocada BEFORE INSERT ON projects WHEN NEW.name LIKE 'Falla%' BEGIN SELECT RAISE(ABORT, 'falla provocada'); END"
		);
		const inputs: CreateProjectWithClientInput[] = Array.from({ length: 50 }, (_, i) => {
			const client = { newName: `Cliente ${i}` };
			switch (i % 5) {
				case 0:
					return { client, name: `Falla ${i}` };
				case 1:
					return { client, name: `Tienda ${i}`, slug: 'Mala Dirección' };
				case 2:
					return { client, name: '日本語' };
				case 3:
					// Todas quieren la misma dirección escrita: solo una gana.
					return { client, name: `Tienda ${i}`, slug: 'la-misma' };
				default:
					return { client, name: 'Sitio web' };
			}
		});
		const results = [];
		for (let i = 0; i < inputs.length; i += 5) {
			results.push(...(await Promise.allSettled(inputs.slice(i, i + 5).map((x) => create(x)))));
		}
		expect(results.filter((r) => r.status === 'rejected').length).toBeGreaterThanOrEqual(30);
		expect(results.filter((r) => r.status === 'fulfilled').length).toBeGreaterThan(0);

		const orphans = await d1.db
			.prepare(
				'SELECT c.slug FROM clients c WHERE NOT EXISTS (SELECT 1 FROM projects p WHERE p.client_id = c.id)'
			)
			.all();
		expect(orphans.results).toEqual([]);
		const all = await rows();
		expect(all.clients).toHaveLength(all.projects.length);
		expect(all.projects.map((p) => p.name).some((n) => n.startsWith('Falla'))).toBe(false);
	});
});

/** La misma D1, pero `before` corre justo antes de cada `UPDATE`: lo que entra al mismo tiempo. */
function beforeUpdate(base: D1Database, before: () => Promise<unknown>): D1Database {
	const bound = <T extends object>(target: T, property: string | symbol): unknown => {
		const value = Reflect.get(target, property) as unknown;
		return typeof value === 'function'
			? (value as (...args: unknown[]) => unknown).bind(target)
			: value;
	};
	const statement = (inner: D1PreparedStatement): D1PreparedStatement =>
		new Proxy(inner, {
			get(target, property) {
				if (property === 'bind') {
					return (...values: unknown[]) => statement(target.bind(...values));
				}
				const value = bound(target, property);
				if (property !== 'all' && property !== 'run' && property !== 'raw') return value;
				return async (...args: unknown[]) => {
					await before();
					return (value as (...a: unknown[]) => unknown)(...args);
				};
			}
		});
	return new Proxy(base, {
		get(target, property) {
			if (property !== 'prepare') return bound(target, property);
			return (query: string) =>
				/^\s*update/i.test(query) ? statement(target.prepare(query)) : target.prepare(query);
		}
	});
}

describe('changeProjectSlug (contracts/direccion.md, data-model.md "Sin estrenar")', () => {
	let d1: TestD1;
	let db: Db;
	let projectId: string;

	beforeAll(async () => {
		d1 = await createTestD1();
		db = getDb(d1.db);
	});

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await d1.db.exec('DELETE FROM github_connections');
		await resetAdminTables(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		projectId = (
			await insertProject(d1.db, { clientId: client.id, slug: 'tienda', name: 'Tienda' })
		).id;
		await insertProject(d1.db, { clientId: client.id, slug: 'ocupada', name: 'Ocupada' });
	});

	const change = (input: { slug: string; name?: string }, from = 'tienda', base: Db = db) =>
		changeProjectSlug({ db: base }, from, input);

	const project = () =>
		d1.db
			.prepare('SELECT slug, name FROM projects WHERE id = ?')
			.bind(projectId)
			.first<{ slug: string; name: string }>();

	const failure = async (promise: Promise<unknown>) => {
		const error = await promise.then(
			(result) => result,
			(reason: unknown) => reason
		);
		expect(error).toBeInstanceOf(AdminError);
		const { code, detail } = error as AdminError;
		return { code, detail };
	};

	const addToken = (revokedAt: number | null) =>
		d1.db
			.prepare(
				`INSERT INTO ingest_tokens (id, project_id, token_hash, prefix, created_at, revoked_at)
				 VALUES ('t1', ?, 'h1', 'avn_aa', 1, ?)`
			)
			.bind(projectId, revokedAt)
			.run();

	const addConnection = () =>
		d1.db
			.prepare(
				`INSERT INTO github_connections
				 (id, project_id, repo_id, owner_id, installation_id, repo_full_name, status, connected_at)
				 VALUES ('c1', ?, 1, 2, 3, 'org/repo', 'active', 1)`
			)
			.bind(projectId)
			.run();

	it('sin estrenar: cambia la dirección y, si llega, el nombre en la misma escritura', async () => {
		await expect(change({ slug: 'nueva' })).resolves.toEqual({ slug: 'nueva', changed: true });
		expect(await project()).toEqual({ slug: 'nueva', name: 'Tienda' });
		await expect(change({ slug: 'otra', name: ' Mi tienda ' }, 'nueva')).resolves.toEqual({
			slug: 'otra',
			changed: true
		});
		expect(await project()).toEqual({ slug: 'otra', name: 'Mi tienda' });
	});

	it.each([
		[
			'avance recibido',
			() =>
				d1.db.prepare("UPDATE projects SET config_json = '{}' WHERE id = ?").bind(projectId).run()
		],
		[
			'una persona con acceso',
			async () => addMember(d1.db, projectId, (await insertUser(d1.db, { email: 'a@b.mx' })).id)
		],
		['un repo conectado', addConnection],
		['una llave vigente', () => addToken(null)],
		['una llave revocada', () => addToken(2)],
		[
			'un envío guardado',
			() =>
				d1.db
					.prepare(
						`INSERT INTO snapshots (id, project_id, branch, "commit", received_at, payload_json)
						 VALUES ('s1', ?, 'main', 'abc', 1, '{}')`
					)
					.bind(projectId)
					.run()
		]
	])('con %s queda fija y no cambia nada', async (_case, use) => {
		await use();
		expect(await failure(change({ slug: 'nueva', name: 'Otro nombre' }))).toEqual({
			code: 'slug_locked',
			detail: {}
		});
		expect(await project()).toEqual({ slug: 'tienda', name: 'Tienda' });
	});

	it.each([
		['un repo conectado', addConnection],
		['una llave', () => addToken(null)]
	])('%s que llega al mismo tiempo la deja fija', async (_case, use) => {
		const base = getDb(beforeUpdate(d1.db, use));
		expect(await failure(change({ slug: 'nueva' }, 'tienda', base))).toMatchObject({
			code: 'slug_locked'
		});
		expect(await project()).toEqual({ slug: 'tienda', name: 'Tienda' });
	});

	it('ocupada: propone la siguiente libre', async () => {
		expect(await failure(change({ slug: 'ocupada', name: 'Otro' }))).toEqual({
			code: 'project_exists',
			detail: { suggestion: 'ocupada-2' }
		});
		expect(await project()).toEqual({ slug: 'tienda', name: 'Tienda' });
	});

	it('inválida: propone la que sale de lo escrito; nombre inválido: no escribe', async () => {
		expect(await failure(change({ slug: 'Mi Dirección' }))).toEqual({
			code: 'slug_unusable',
			detail: { suggestion: 'mi-direccion' }
		});
		expect(await failure(change({ slug: '' }))).toMatchObject({ code: 'slug_unusable' });
		expect(await failure(change({ slug: 'nueva', name: ' ' }))).toMatchObject({
			code: 'invalid_body'
		});
		expect(await project()).toEqual({ slug: 'tienda', name: 'Tienda' });
	});

	it('un proyecto que no existe', async () => {
		for (const [to, from] of [
			['nueva', 'no-existe'],
			['no-existe', 'no-existe'],
			['nueva', '../x']
		]) {
			expect(await failure(change({ slug: to }, from))).toMatchObject({
				code: 'project_not_found'
			});
		}
	});

	it('la misma dirección no cambia nada, pero el nombre sí, aunque ya esté en uso', async () => {
		await addToken(null);
		await expect(change({ slug: 'tienda' })).resolves.toEqual({ slug: 'tienda', changed: false });
		await expect(change({ slug: 'tienda', name: 'Nuevo nombre' })).resolves.toEqual({
			slug: 'tienda',
			changed: false
		});
		expect(await project()).toEqual({ slug: 'tienda', name: 'Nuevo nombre' });
	});

	it('alta guiada enciende correos con línea base vacía; /api/admin (createProject) los deja sin fila (T022)', async () => {
		const admin = await insertUser(d1.db, { email: 'admin@example.com', isAdmin: true });
		const createdGuided = await createProjectWithClient(
			{ db, now: () => NOW },
			{ client: { newName: 'Café Tres Ríos' }, name: 'Tienda guiada', changedBy: admin.id }
		);
		expect(createdGuided.kind).toBe('created');
		const [guidedProj] = await db
			.select({ id: projects.id })
			.from(projects)
			.where(eq(projects.slug, createdGuided.slug));
		expect(guidedProj).toBeDefined();

		const [guidedNotif] = await db
			.select()
			.from(projectNotifications)
			.where(eq(projectNotifications.projectId, guidedProj.id));
		expect(guidedNotif).toMatchObject({
			projectId: guidedProj.id,
			enabled: true,
			changedBy: admin.id,
			baselineJson: null,
			baselineDay: null
		});

		// Un proyecto creado por el servicio de /api/admin no tiene fila (apagado, FR-008).
		const apiCreated = await createProject(
			{ db, now: () => NOW },
			{ clientSlug: 'cafe-tres-rios', slug: 'tienda-api', name: 'Tienda API' }
		);
		const [apiProj] = await db
			.select({ id: projects.id })
			.from(projects)
			.where(eq(projects.slug, apiCreated.slug));
		const apiNotif = await db
			.select()
			.from(projectNotifications)
			.where(eq(projectNotifications.projectId, apiProj.id));
		expect(apiNotif).toEqual([]);
	});
});
