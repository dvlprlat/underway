// `readRepo` contra la D1 del arnés y el falso de GitHub (T016, T017). Ninguna falla escribe avance.
import { createHmac } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import {
	countIngestRows,
	resetIngestTables,
	seedIngestFixtures,
	type IngestFixtures
} from '#lib/server/ingest/test-fixtures.js';
import type { FakeFiles, FakeGithub, FakeRepo } from './fake-github.js';
import { readRepo } from './read-repo.js';
import type { PushRef } from './reader.js';
import { handleGithubWebhook } from './webhook.js';
import {
	avancesYml,
	fakeWithRepo,
	githubDeps,
	resetGithubTables,
	seedConnection,
	testClock,
	WEBHOOK_SECRET
} from './test-fixtures.js';

let d1: TestD1;
let fx: IngestFixtures;
let gh: FakeGithub;
let repo: FakeRepo;
let clock: ReturnType<typeof testClock>;
let connectionId: string;

beforeAll(async () => {
	d1 = await createTestD1();
	fx = await seedIngestFixtures(d1.db);
}, 30_000);
afterAll(() => d1.dispose());
beforeEach(async () => {
	await resetIngestTables(d1.db);
	await resetGithubTables(d1.db);
	({ gh, repo } = fakeWithRepo());
	clock = testClock();
	connectionId = await seedConnection(d1.db, fx.demo.projectId);
});
afterEach(() => {
	expect(gh.violations).toEqual([]);
});

const all = async <T>(sql: string, ...params: unknown[]) =>
	(
		await d1.db
			.prepare(sql)
			.bind(...params)
			.all<T>()
	).results;

interface ConnectionRow {
	status: string;
	needs_full_read: number;
	read_started_at: number | null;
	last_attempt_at: number | null;
	last_read_at: number | null;
	last_read_branch: string | null;
	last_read_commit: string | null;
	last_error_code: string | null;
	last_error_detail: string | null;
	last_error_at: number | null;
	repo_full_name: string;
	default_branch: string | null;
}

const connection = async () =>
	(await all<ConnectionRow>('SELECT * FROM github_connections WHERE id = ?', connectionId))[0];

const read = () => readRepo(githubDeps(d1.db, gh, clock), { id: connectionId }, { kind: 'full' });

const GOOD: FakeFiles = {
	'.avances.yml': avancesYml('demo', [{ id: '001-a' }, { id: '002-b' }]),
	'specs/001-a/spec.md': '# A',
	'specs/001-a/plan.md': '# plan',
	'specs/001-a/tasks.md': '- [x] T001 Primera\n- [ ] T002 Segunda\n',
	'specs/002-b/spec.md': '# B',
	'src/app.ts': 'código que no se lee'
};

describe('readRepo completo', () => {
	it('lectura correcta: guarda los specs con origen github y deja la conexión al día', async () => {
		const sha = repo.commit(GOOD);
		const result = await read();
		expect(result).toEqual({ ok: true, saved: true, updatedSpecs: ['001-a', '002-b'], events: 2 });

		const states = await all<{ spec_id: string; status: string; tasks_total: number }>(
			'SELECT spec_id, status, tasks_total FROM spec_states ORDER BY spec_id'
		);
		expect(states).toEqual([
			{ spec_id: '001-a', status: 'in_progress', tasks_total: 2 },
			{ spec_id: '002-b', status: 'defining', tasks_total: 0 }
		]);
		const snapshots = await all<{ source: string; branch: string; commit: string }>(
			'SELECT source, branch, "commit" FROM snapshots'
		);
		expect(snapshots).toEqual([{ source: 'github', branch: 'main', commit: sha }]);

		expect(await connection()).toMatchObject({
			status: 'active',
			needs_full_read: 0,
			read_started_at: null,
			last_attempt_at: clock.now(),
			last_read_at: clock.now(),
			last_read_branch: 'main',
			last_read_commit: sha,
			last_error_code: null,
			default_branch: 'main'
		});
		// El token de instalación se pidió limitado al repo y a lectura.
		expect(gh.issuedTokens.map((t) => [t.repositoryIds, t.permissions])).toEqual([
			[[77], { contents: 'read', metadata: 'read' }]
		]);
		// Solo se bajaron .avances.yml y el tasks.md que existe.
		expect(gh.blobRequests(77).sort()).toEqual(['.avances.yml', 'specs/001-a/tasks.md']);
		// El camino con token no se tocó.
		const tokens = await all<{ last_used_at: number | null }>(
			'SELECT last_used_at FROM ingest_tokens'
		);
		expect(tokens.every((t) => t.last_used_at === null)).toBe(true);
	});

	async function expectFailure(code: string, detail?: unknown) {
		const before = await countIngestRows(d1.db);
		const result = await read();
		expect(result).toMatchObject({ ok: false, code });
		expect(await countIngestRows(d1.db)).toEqual(before);
		const row = await connection();
		expect(row).toMatchObject({
			last_error_code: code,
			last_error_at: clock.now(),
			needs_full_read: 1,
			read_started_at: null
		});
		if (detail !== undefined) expect(JSON.parse(row.last_error_detail ?? 'null')).toEqual(detail);
		return row;
	}

	it('config_missing', async () => {
		repo.commit({ 'specs/001-a/tasks.md': '- [ ] T001 X' });
		await expectFailure('config_missing');
	});

	it('config_invalid con las líneas de error', async () => {
		repo.commit({ ...GOOD, '.avances.yml': 'proyecto: demo\netapas: [1\n' });
		await expectFailure('config_invalid', {
			errors: ['.avances.yml línea 3, columna 1: sangría incorrecta']
		});
	});

	it('coverage_missing con las carpetas sin entrada', async () => {
		repo.commit({ ...GOOD, 'specs/003-c/tasks.md': '- [ ] T001 X' });
		await expectFailure('coverage_missing', { specs: ['003-c'] });
	});

	it('project_mismatch', async () => {
		repo.commit({
			...GOOD,
			'.avances.yml': avancesYml('otro', [{ id: '001-a' }, { id: '002-b' }])
		});
		await expectFailure('project_mismatch');
	});

	it('limits_exceeded con el detalle del esquema', async () => {
		const many = Array.from({ length: 10_001 }, (_, i) => `- [ ] T${i} Tarea`).join('\n');
		repo.commit({ ...GOOD, 'specs/001-a/tasks.md': many });
		const row = await expectFailure('limits_exceeded');
		expect(row.last_error_detail).toContain('specs[0].tasks.total');
	});

	it('unsupported_entry con las rutas', async () => {
		repo.commit({ ...GOOD, 'specs/001-a/tasks.md': { symlink: '../../src/app.ts' } });
		await expectFailure('unsupported_entry', { entries: ['specs/001-a/tasks.md'] });
		expect(gh.blobRequests(77)).toEqual([]);
	});

	it('el id del repo ya no es el conectado → no_access sin leer más', async () => {
		repo.commit(GOOD);
		const deps = githubDeps(d1.db, gh, clock);
		deps.fetch = async (input, init) => {
			const response = await gh.fetch(input, init);
			const url = new URL(input instanceof Request ? input.url : String(input));
			if (url.pathname !== '/repos/acme/tienda') return response;
			const body = await response.json<Record<string, unknown>>();
			return Response.json({ ...body, id: 999 });
		};
		const before = await countIngestRows(d1.db);
		const result = await readRepo(deps, { id: connectionId }, { kind: 'full' });
		expect(result).toMatchObject({ ok: false, code: 'no_access' });
		expect(await countIngestRows(d1.db)).toEqual(before);
		expect(await connection()).toMatchObject({ status: 'no_access', last_error_code: 'no_access' });
		expect(gh.requestsTo(/\/git\//)).toEqual([]);
	});

	it('el repo pasó a otra cuenta → no_access con owner_changed sin leer más', async () => {
		repo.commit(GOOD);
		repo.owner = { id: 600, login: 'otra', type: 'User' };
		const row = await expectFailure('owner_changed');
		expect(row.status).toBe('no_access');
		expect(gh.requestsTo(/\/git\//)).toEqual([]);
	});

	it('una lectura correcta después de una falla borra el error y needs_full_read', async () => {
		repo.commit({ 'README.md': 'x' });
		await expectFailure('config_missing');
		repo.commit(GOOD);
		clock.advance(60_000);
		expect(await read()).toMatchObject({ ok: true });
		expect(await connection()).toMatchObject({
			needs_full_read: 0,
			last_error_code: null,
			last_error_detail: null,
			last_error_at: null
		});
	});

	it('a lo más 6 peticiones simultáneas a GitHub', async () => {
		const ids = Array.from({ length: 20 }, (_, i) => `${String(i + 1).padStart(3, '0')}-s`);
		const files: FakeFiles = {
			'.avances.yml': avancesYml(
				'demo',
				ids.map((id) => ({ id }))
			)
		};
		for (const id of ids) files[`specs/${id}/tasks.md`] = `- [ ] T001 Tarea de ${id}`;
		repo.commit(files);
		const deps = githubDeps(d1.db, gh, clock);
		let inFlight = 0;
		let maxInFlight = 0;
		deps.fetch = async (input, init) => {
			inFlight++;
			maxInFlight = Math.max(maxInFlight, inFlight);
			await new Promise((resolve) => setTimeout(resolve, 2));
			try {
				return await gh.fetch(input, init);
			} finally {
				inFlight--;
			}
		};
		expect(await readRepo(deps, { id: connectionId }, { kind: 'full' })).toMatchObject({
			ok: true,
			updatedSpecs: ids
		});
		expect(maxInFlight).toBe(6);
	});
});

describe('regla 3: lo que no se muestra no se guarda (SC-005, R9)', () => {
	const TECH = 'FRASE-SECRETA-TECNICA-7f3a';
	const NO_DETAIL = 'FRASE-SECRETA-SIN-DETALLE-91bc';
	const VISIBLE = 'Frase visible del cliente';

	/** Todo el texto de todas las columnas de todas las tablas. */
	async function everything(): Promise<string> {
		const tables = await all<{ name: string }>(
			"SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations'"
		);
		expect(tables.map((t) => t.name)).toEqual(
			expect.arrayContaining(['spec_states', 'snapshots', 'events', 'github_connections'])
		);
		const dumps = await Promise.all(
			tables.map(async ({ name }) => JSON.stringify(await all(`SELECT * FROM "${name}"`)))
		);
		return dumps.join('\n');
	}

	const FILES: FakeFiles = {
		'.avances.yml': avancesYml('demo', [
			{ id: '001-tecnico', tecnico: true },
			{ id: '002-reservado', detalle: false },
			{ id: '003-normal' }
		]),
		'specs/001-tecnico/tasks.md': `- [x] T001 ${TECH}\n- [ ] T002 Otra\n`,
		'specs/002-reservado/tasks.md': `- [ ] T001 ${NO_DETAIL}\n`,
		'specs/003-normal/tasks.md': `- [ ] T001 ${VISIBLE}\n`
	};

	it('tras una lectura correcta, la frase no está en ninguna tabla', async () => {
		repo.commit(FILES);
		expect(await read()).toMatchObject({ ok: true });
		const dump = await everything();
		expect(dump).not.toContain(TECH);
		expect(dump).not.toContain(NO_DETAIL);
		expect(dump).toContain(VISIBLE);
		const tech = await all<{ items_json: string | null; tasks_total: number }>(
			"SELECT items_json, tasks_total FROM spec_states WHERE spec_id = '001-tecnico'"
		);
		expect(tech).toEqual([{ items_json: null, tasks_total: 2 }]);
	});

	it('tampoco tras una lectura que falla después de bajar los archivos', async () => {
		const many = Array.from({ length: 10_001 }, (_, i) => `- [ ] T${i} Tarea`).join('\n');
		repo.commit({ ...FILES, 'specs/003-normal/tasks.md': many });
		expect(await read()).toMatchObject({ ok: false, code: 'limits_exceeded' });
		const dump = await everything();
		expect(dump).not.toContain(TECH);
		expect(dump).not.toContain(NO_DETAIL);
	});
});

describe('readRepo en modo push (R4, T121)', () => {
	const ZERO = '0'.repeat(40);
	const yml = (fecha = '2026-12-20') =>
		[
			'proyecto: demo',
			'etapas:',
			'  - nombre: Base',
			`    fecha_estimada: ${fecha}`,
			'    specs:',
			'      - id: 001-a',
			'        titulo: A',
			'      - id: 002-b',
			'        titulo: B',
			''
		].join('\n');
	const FILES: FakeFiles = {
		'.avances.yml': yml(),
		'specs/001-a/spec.md': '# A',
		'specs/001-a/tasks.md': '- [ ] T001 Uno\n',
		'specs/002-b/spec.md': '# B',
		'specs/002-b/tasks.md': '- [ ] T001 Otra\n',
		'src/app.ts': 'v1'
	};

	const pushRead = (push: Partial<PushRef> & { after: string }) =>
		readRepo(
			githubDeps(d1.db, gh, clock),
			{ id: connectionId },
			{
				kind: 'push',
				push: {
					ref: 'refs/heads/main',
					before: ZERO,
					created: false,
					deleted: false,
					forced: false,
					...push
				}
			}
		);

	const lastSnapshot = async () =>
		(
			await all<{
				branch: string;
				commit: string;
				base_commit: string | null;
				payload_json: string;
			}>(
				'SELECT branch, "commit", base_commit, payload_json FROM snapshots ORDER BY received_at DESC, rowid DESC LIMIT 1'
			)
		)[0];

	async function connected() {
		const c1 = repo.commit(FILES);
		expect(await read()).toMatchObject({ ok: true });
		clock.advance(60_000);
		return c1;
	}

	it('un tasks.md cambiado solo actualiza su spec (US2-1)', async () => {
		const c1 = await connected();
		const c2 = repo.commit({
			...FILES,
			'specs/001-a/tasks.md': '- [x] T001 Uno\n- [ ] T002 Dos\n'
		});
		expect(await pushRead({ before: c1, after: c2 })).toMatchObject({
			ok: true,
			saved: true,
			updatedSpecs: ['001-a']
		});
		const snapshot = await lastSnapshot();
		expect(snapshot).toMatchObject({ branch: 'main', commit: c2, base_commit: c1 });
		const payload = JSON.parse(snapshot.payload_json) as Record<string, unknown>;
		expect(payload.full).toBe(false);
		expect(payload).not.toHaveProperty('config');
		// Solo se bajaron .avances.yml y el tasks.md del spec cambiado (además de la lectura inicial).
		expect(gh.blobRequests(77).slice(3)).toEqual(['.avances.yml', 'specs/001-a/tasks.md']);
		expect(await connection()).toMatchObject({ last_read_commit: c2, read_started_at: null });
	});

	it('cambios fuera de specs/ no guardan nada (US2-2)', async () => {
		const c1 = await connected();
		const before = await countIngestRows(d1.db);
		const c2 = repo.commit({ ...FILES, 'src/app.ts': 'v2' });
		expect(await pushRead({ before: c1, after: c2 })).toEqual({ ok: true, saved: false });
		expect(await countIngestRows(d1.db)).toEqual(before);
		expect(await connection()).toMatchObject({ read_started_at: null });
	});

	it('.avances.yml con fecha nueva lleva la config y genera date_changed (US2-3)', async () => {
		const c1 = await connected();
		const c2 = repo.commit({ ...FILES, '.avances.yml': yml('2027-01-15') });
		expect(await pushRead({ before: c1, after: c2 })).toMatchObject({
			ok: true,
			updatedSpecs: [],
			events: 1
		});
		const payload = JSON.parse((await lastSnapshot()).payload_json) as Record<string, unknown>;
		expect(payload).toHaveProperty('config');
		const events = await all<{ type: string; detail_json: string }>(
			"SELECT type, detail_json FROM events WHERE type = 'date_changed'"
		);
		expect(events).toEqual([
			{ type: 'date_changed', detail_json: '{"from":"2026-12-20","to":"2027-01-15"}' }
		]);
	});

	it('rama nueva: base común con la principal y estado con la rama (US2-4)', async () => {
		const c1 = await connected();
		const f1 = repo.commit(
			{ ...FILES, 'specs/002-b/tasks.md': '- [x] T001 Otra\n' },
			{ parent: c1, branch: 'feature/b' }
		);
		expect(
			await pushRead({ ref: 'refs/heads/feature/b', created: true, before: ZERO, after: f1 })
		).toMatchObject({ ok: true, updatedSpecs: ['002-b'] });
		expect(await lastSnapshot()).toMatchObject({
			branch: 'feature/b',
			commit: f1,
			base_commit: c1
		});
		const states = await all<{ spec_id: string; branch: string }>(
			'SELECT spec_id, branch FROM spec_states ORDER BY spec_id'
		);
		expect(states).toEqual([
			{ spec_id: '001-a', branch: 'main' },
			{ spec_id: '002-b', branch: 'feature/b' }
		]);
	});

	it('push forzado: compara contra la base común, no contra before (US2-5)', async () => {
		const c1 = await connected();
		// La rama tenía un commit que cambiaba 002-b; el push forzado lo reemplaza por uno que cambia 001-a.
		const old = repo.commit(
			{ ...FILES, 'specs/002-b/tasks.md': '- [x] T001 Otra\n' },
			{ parent: c1, branch: 'feature/x' }
		);
		const forced = repo.commit(
			{ ...FILES, 'specs/001-a/tasks.md': '- [x] T001 Uno\n' },
			{ parent: c1, branch: 'feature/x' }
		);
		expect(
			await pushRead({ ref: 'refs/heads/feature/x', forced: true, before: old, after: forced })
		).toMatchObject({ ok: true, updatedSpecs: ['001-a'] });
		expect(await lastSnapshot()).toMatchObject({ commit: forced, base_commit: c1 });
	});

	it('una carpeta que ya no existe en after no se lee ni se baja', async () => {
		const c1 = await connected();
		const without: FakeFiles = { ...FILES };
		delete without['specs/002-b/spec.md'];
		delete without['specs/002-b/tasks.md'];
		const c2 = repo.commit({ ...without, 'specs/001-a/tasks.md': '- [x] T001 Uno\n' });
		expect(await pushRead({ before: c1, after: c2 })).toMatchObject({ updatedSpecs: ['001-a'] });
	});
});

describe('errores de GitHub (R11, T032, T127)', () => {
	let logged: string[];
	beforeEach(() => {
		logged = [];
		for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
			vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
				logged.push(
					args
						.map((a) =>
							a instanceof Error
								? `${a.name} ${a.message} ${a.stack ?? ''}`
								: (JSON.stringify(a) ?? String(a))
						)
						.join(' ')
				);
			});
		}
	});
	afterEach(() => {
		vi.restoreAllMocks();
		// Nada secreto en ningún registro: tokens de instalación, JWT, llave, secreto del webhook.
		const all = logged.join('\n');
		for (const issued of gh.issuedTokens) expect(all).not.toContain(issued.token);
		for (const request of gh.requestsTo(/^\/app\//)) {
			expect(all).not.toContain(request.headers.authorization.replace('Bearer ', ''));
		}
		expect(all).not.toContain('PRIVATE KEY');
		expect(all).not.toContain(gh.privateKeyPem.split('\n')[1]);
		expect(all).not.toContain(WEBHOOK_SECRET);
		expect(all).not.toContain('CUERPO-DEL-AVISO');
	});

	const GOOD_FILES: FakeFiles = {
		'.avances.yml': avancesYml('demo', [{ id: '001-a' }]),
		'specs/001-a/tasks.md': '- [ ] T001 X'
	};

	it('lectura correcta sin registrar nada secreto', async () => {
		repo.commit(GOOD_FILES);
		expect(await read()).toMatchObject({ ok: true });
	});

	it('sin acceso al crear el token (repo quitado) → no_access y la conexión pasa a no_access', async () => {
		repo.commit(GOOD_FILES);
		gh.installations.get(10)!.repoIds.delete(77);
		expect(await read()).toMatchObject({ ok: false, code: 'no_access' });
		expect(await connection()).toMatchObject({ status: 'no_access', last_error_code: 'no_access' });
	});

	it('404 del repo con token válido → no_access sin cambiar el estado de la conexión', async () => {
		repo.commit(GOOD_FILES);
		gh.fail({ path: /^\/repos\/acme\/tienda$/ }, { status: 404 });
		expect(await read()).toMatchObject({ ok: false, code: 'no_access' });
		expect(await connection()).toMatchObject({ status: 'active', last_error_code: 'no_access' });
	});

	it.each([
		[{ status: 403, retryAfter: 60 }, 'github_rate_limited'],
		[{ status: 429 }, 'github_rate_limited'],
		[{ status: 502 }, 'github_unavailable'],
		[{ network: true as const }, 'github_unavailable']
	])('%o en un árbol → %s', async (failure, code) => {
		repo.commit(GOOD_FILES);
		gh.fail({ path: /\/git\/trees\// }, failure);
		expect(await read()).toMatchObject({ ok: false, code });
		expect(await connection()).toMatchObject({
			status: 'active',
			last_error_code: code,
			needs_full_read: 1
		});
	});

	it('401 al crear el token → app_misconfigured', async () => {
		repo.commit(GOOD_FILES);
		gh.fail({ path: /access_tokens$/ }, { status: 401 });
		expect(await read()).toMatchObject({ ok: false, code: 'app_misconfigured' });
		expect(await connection()).toMatchObject({ status: 'active' });
	});

	it('llave que no se importa → app_misconfigured sin pedir nada a GitHub', async () => {
		repo.commit(GOOD_FILES);
		const deps = githubDeps(d1.db, gh, clock);
		deps.config = {
			...deps.config!,
			privateKey: '-----BEGIN RSA PRIVATE KEY-----\nAAAA\n-----END RSA PRIVATE KEY-----'
		};
		expect(await readRepo(deps, { id: connectionId }, { kind: 'full' })).toMatchObject({
			ok: false,
			code: 'app_misconfigured'
		});
		expect(gh.requests).toEqual([]);
	});

	it('respuesta con otra forma → internal_error, registrado solo por nombre', async () => {
		repo.commit(GOOD_FILES);
		const deps = githubDeps(d1.db, gh, clock);
		deps.fetch = async (input, init) => {
			const response = await gh.fetch(input, init);
			const url = new URL(input instanceof Request ? input.url : String(input));
			return /\/git\/commits\//.test(url.pathname) ? Response.json({ raro: true }) : response;
		};
		expect(await readRepo(deps, { id: connectionId }, { kind: 'full' })).toMatchObject({
			ok: false,
			code: 'internal_error'
		});
	});

	it('un aviso rechazado no registra el cuerpo ni la firma', async () => {
		const body = JSON.stringify({ secreto: 'CUERPO-DEL-AVISO' });
		const request = new Request('https://avances.astel.mx/api/github/webhook', {
			method: 'POST',
			headers: {
				'x-github-event': 'push',
				'x-github-delivery': 'rechazo-1',
				'x-hub-signature-256': `sha256=${createHmac('sha256', 'otro').update(body).digest('hex')}`
			},
			body
		});
		const response = await handleGithubWebhook({ ...githubDeps(d1.db, gh, clock), request });
		expect(response.status).toBe(401);
		expect(await response.text()).not.toContain('CUERPO-DEL-AVISO');
	});
});
