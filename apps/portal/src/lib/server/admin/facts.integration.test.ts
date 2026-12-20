// Datos de cada proyecto para la administración (spec 012, data-model.md `ProjectFacts`).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getDb, type Db } from '#lib/server/db/index.js';
import { sampleConfig, setProjectConfig, setSpecState } from '#lib/server/project-view-fixtures.js';
import { findProjectAccess } from '#lib/server/projects.js';
import { loadReportHeader } from '#lib/server/report.js';
import {
	addMember,
	insertClient,
	insertProject,
	insertUser
} from '#lib/server/testing/access-fixtures.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { projectNotices } from './attention.js';
import { loadProjectFacts } from './facts.js';
import { resetAdminTables } from './test-fixtures.js';

const NOW = new Date('2026-12-19T18:00:00Z');

describe('loadProjectFacts', () => {
	let d1: TestD1;
	let db: Db;
	let clientId: string;
	const queries: string[] = [];
	let batches = 0;

	beforeAll(async () => {
		d1 = await createTestD1();
		// La misma base, anotando cada consulta y cada tanda.
		db = getDb(
			new Proxy(d1.db, {
				get(target, property) {
					const value = Reflect.get(target, property) as unknown;
					if (typeof value !== 'function') return value;
					return (...args: unknown[]) => {
						if (property === 'prepare') queries.push(String(args[0]));
						if (property === 'batch') batches += 1;
						return (value as (...a: unknown[]) => unknown).apply(target, args);
					};
				}
			})
		);
	});

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await d1.db.exec('DELETE FROM github_connections');
		await resetAdminTables(d1.db);
		clientId = (await insertClient(d1.db, { slug: 'cafe', name: 'Café' })).id;
		queries.length = 0;
		batches = 0;
	});

	const project = async (slug: string, status: 'active' | 'finished' = 'active') =>
		(await insertProject(d1.db, { clientId, slug, name: slug, status })).id;

	const factsOf = async (projectId: string, now = NOW) => {
		const [facts] = await loadProjectFacts(db, now, { projectId });
		return facts;
	};

	const addKey = (projectId: string, id: string, createdAt: number, revokedAt: number | null) =>
		d1.db
			.prepare(
				`INSERT INTO ingest_tokens (id, project_id, token_hash, prefix, created_at, revoked_at)
				 VALUES (?, ?, ?, 'avn_aa', ?, ?)`
			)
			.bind(id, projectId, `h-${id}`, createdAt, revokedAt)
			.run();

	const connect = (projectId: string, repoId: number, columns: Record<string, unknown> = {}) => {
		const row = {
			id: `c-${repoId}`,
			project_id: projectId,
			repo_id: repoId,
			owner_id: 1,
			installation_id: 1,
			repo_full_name: `org/repo-${repoId}`,
			status: 'active',
			connected_at: 1000,
			...columns
		};
		return d1.db
			.prepare(
				`INSERT INTO github_connections (${Object.keys(row).join(', ')})
				 VALUES (${Object.keys(row)
						.map(() => '?')
						.join(', ')})`
			)
			.bind(...Object.values(row))
			.run();
	};

	const invite = async (projectId: string, email: string, at: number, entered = false) => {
		const user = await insertUser(d1.db, { email, isAdmin: email.startsWith('admin') });
		await addMember(d1.db, projectId, user.id);
		await d1.db
			.prepare('UPDATE project_members SET created_at = ? WHERE user_id = ?')
			.bind(at, user.id)
			.run();
		if (entered) {
			await d1.db.prepare('UPDATE user SET email_verified = 1 WHERE id = ?').bind(user.id).run();
		}
	};

	it('un proyecto recién creado', async () => {
		const id = await project('demo');
		expect(await factsOf(id)).toEqual({
			id,
			slug: 'demo',
			name: 'demo',
			clientName: 'Café',
			status: 'active',
			closedAt: null,
			createdAt: new Date(Date.UTC(2026, 11, 1)),
			progress: null,
			lastUpdatedAt: null,
			people: { total: 0, clients: 0, entered: 0, firstInvitedAt: null },
			activeKeys: { count: 0, firstCreatedAt: null },
			connection: null
		});
	});

	it('el porcentaje y la última actualización son los del reporte del cliente', async () => {
		const id = await project('demo');
		await setProjectConfig(d1.db, id, sampleConfig('demo'), new Date('2026-12-10T10:00:00Z'));
		await setSpecState(d1.db, id, {
			specId: '001-base',
			status: 'done',
			total: 3,
			done: 3,
			updatedAt: new Date('2026-12-12T10:00:00Z')
		});
		await setSpecState(d1.db, id, {
			specId: '002-catalogo',
			status: 'in_progress',
			total: 7,
			done: 2,
			updatedAt: new Date('2026-12-14T10:00:00Z')
		});
		const admin = await insertUser(d1.db, { email: 'admin@example.com', isAdmin: true });
		const access = await findProjectAccess(db, admin, 'demo');
		const header = await loadReportHeader(db, access!, admin);
		expect(header.kind).toBe('ready');
		const facts = await factsOf(id);
		if (header.kind === 'ready') {
			expect(facts?.progress).toEqual(header.progress);
			expect(facts?.progress?.percent).toBe(50);
			expect(facts?.lastUpdatedAt).toEqual(header.lastUpdatedAt);
			expect(facts?.lastUpdatedAt).toEqual(new Date('2026-12-14T10:00:00Z'));
		}
	});

	it('una configuración ilegible cuenta como si no hubiera avance', async () => {
		const id = await project('demo');
		await d1.db
			.prepare("UPDATE projects SET config_json = '{', config_received_at = 1 WHERE id = ?")
			.bind(id)
			.run();
		expect(await factsOf(id)).toMatchObject({ progress: null, lastUpdatedAt: null });
	});

	it('personas: los administradores cuentan en el total, no como clientes', async () => {
		const id = await project('demo');
		await invite(id, 'admin@example.com', 100, true);
		expect((await factsOf(id)).people).toEqual({
			total: 1,
			clients: 0,
			entered: 0,
			firstInvitedAt: null
		});
		await invite(id, 'b@example.com', 3000);
		await invite(id, 'a@example.com', 2000, true);
		expect((await factsOf(id)).people).toEqual({
			total: 3,
			clients: 2,
			entered: 1,
			firstInvitedAt: new Date(2000)
		});
	});

	it('llaves: solo las vigentes, con la creación de la más antigua', async () => {
		const id = await project('demo');
		await addKey(id, 'revocada', 100, 500);
		expect((await factsOf(id)).activeKeys).toEqual({ count: 0, firstCreatedAt: null });
		await addKey(id, 'nueva', 3000, null);
		await addKey(id, 'vieja', 2000, null);
		expect((await factsOf(id)).activeKeys).toEqual({ count: 2, firstCreatedAt: new Date(2000) });
	});

	it('conexión: el error guardado, y una lectura de más de 45 s como "timeout"', async () => {
		const id = await project('demo');
		const started = NOW.getTime() - 45_000;
		await connect(id, 1, {
			read_started_at: started,
			last_error_code: 'config_missing',
			last_error_detail: '{"a":1}',
			last_error_at: 5000,
			last_read_at: 4000
		});
		expect((await factsOf(id)).connection).toEqual({
			repoFullName: 'org/repo-1',
			status: 'active',
			error: { code: 'config_missing', detail: { a: 1 }, at: new Date(5000) },
			lastErrorAt: new Date(5000),
			connectedAt: new Date(1000),
			lastReadAt: new Date(4000)
		});
		// Un milisegundo más y la lectura en curso se da por cortada.
		const later = await factsOf(id, new Date(NOW.getTime() + 1));
		expect(later.connection?.error).toEqual({
			code: 'timeout',
			detail: null,
			at: new Date(started)
		});
	});

	it('un error de lectura sin fecha también es "read_failed", desde que se conectó', async () => {
		const id = await project('demo');
		await connect(id, 1, { last_error_code: 'config_missing' });
		const facts = await factsOf(id);
		expect(facts.connection?.error).toEqual({
			code: 'config_missing',
			detail: null,
			at: new Date(1000)
		});
		expect(projectNotices(facts, NOW)).toContainEqual({
			kind: 'read_failed',
			since: new Date(1000)
		});
	});

	it('el inicio y la página del proyecto dan los mismos avisos para el mismo proyecto', async () => {
		const failing = await project('fallando');
		await connect(failing, 1, { last_error_code: 'config_missing', last_error_at: 5000 });
		await invite(failing, 'a@example.com', 1000);
		const cut = await project('cortada');
		await connect(cut, 2, { read_started_at: NOW.getTime() - 60_000 });
		const empty = await project('vacia');

		const home = await loadProjectFacts(db, NOW, { status: 'active' });
		for (const id of [failing, cut, empty]) {
			const fromHome = home.find((facts) => facts.id === id)!;
			const fromProject = await factsOf(id);
			expect(projectNotices(fromProject, NOW)).toEqual(projectNotices(fromHome, NOW));
		}
		expect(home.map((facts) => projectNotices(facts, NOW).map((n) => n.kind))).toEqual([
			['read_failed', 'no_people'],
			['read_failed', 'not_entered'],
			['no_source', 'no_people']
		]);
	});

	it('filtra por estado sin mezclar datos de otro proyecto', async () => {
		const a = await project('a');
		const b = await project('b', 'finished');
		await addKey(a, 'ka', 1, null);
		await addKey(b, 'kb1', 2, null);
		await addKey(b, 'kb2', 3, null);
		await connect(b, 2);
		await invite(a, 'a@example.com', 100);
		await setProjectConfig(d1.db, b, sampleConfig('b'), new Date(1000));

		const active = await loadProjectFacts(db, NOW, { status: 'active' });
		expect(active.map((f) => f.slug)).toEqual(['a']);
		expect(active[0]).toMatchObject({
			progress: null,
			people: { total: 1 },
			activeKeys: { count: 1 },
			connection: null
		});
		const finished = await loadProjectFacts(db, NOW, { status: 'finished' });
		expect(finished.map((f) => f.slug)).toEqual(['b']);
		expect(finished[0]).toMatchObject({
			people: { total: 0 },
			activeKeys: { count: 2 },
			connection: { repoFullName: 'org/repo-2' }
		});
		expect(await loadProjectFacts(db, NOW, { projectId: 'no-existe' })).toEqual([]);
	});

	it('100 proyectos activos de 33 partes: una sola tanda, sin items_json ni snapshots', async () => {
		const specs = Array.from({ length: 33 }, (_, i) => `${String(i + 1).padStart(3, '0')}-parte`);
		const config = JSON.stringify({
			proyecto: 'p',
			etapas: [{ nombre: 'Una', specs: specs.map((id) => ({ id, titulo: id })) }]
		});
		const statements: D1PreparedStatement[] = [];
		for (let n = 0; n < 100; n += 1) {
			const id = `p-${String(n).padStart(3, '0')}`;
			statements.push(
				d1.db
					.prepare(
						`INSERT INTO projects (id, client_id, slug, name, status, config_json, config_received_at, created_at)
						 VALUES (?, ?, ?, ?, 'active', ?, 1, 1)`
					)
					.bind(id, clientId, id, id, config),
				d1.db
					.prepare(
						`INSERT INTO spec_states (project_id, spec_id, status, tasks_total, tasks_done, items_json, updated_at)
						 SELECT ?, value, 'in_progress', 10, 5, '["secreto"]', 2 FROM json_each(?)`
					)
					.bind(id, JSON.stringify(specs))
			);
		}
		await d1.db.batch(statements);
		queries.length = 0;
		batches = 0;

		const facts = await loadProjectFacts(db, NOW, { status: 'active' });
		expect(facts).toHaveLength(100);
		expect(facts.every((f) => f.progress?.total === 330 && f.progress.percent === 50)).toBe(true);
		expect(batches).toBe(1);
		expect(queries).toHaveLength(5);
		expect(queries.join('\n')).not.toMatch(/items_json|snapshots/);
		expect(JSON.stringify(facts)).not.toContain('secreto');
	});
});
