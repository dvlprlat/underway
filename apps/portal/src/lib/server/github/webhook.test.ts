// `handleGithubWebhook` (T025 y siguientes) con la D1 del arnés y el falso de GitHub. Firma con el HMAC
// real; el secreto es de prueba.
import { createHmac } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import {
	resetIngestTables,
	seedIngestFixtures,
	type IngestFixtures
} from '#lib/server/ingest/test-fixtures.js';
import type { FakeGithub, FakeRepo } from './fake-github.js';
import {
	avancesYml,
	fakeWithRepo,
	githubDeps,
	seedConnection,
	resetGithubTables,
	testClock,
	WEBHOOK_SECRET,
	type GithubTestDeps
} from './test-fixtures.js';
import { readRepo } from './read-repo.js';
import { handleGithubWebhook, MAX_WEBHOOK_BYTES } from './webhook.js';

let d1: TestD1;
let fx: IngestFixtures;
let gh: FakeGithub;
let repo: FakeRepo;
let clock: ReturnType<typeof testClock>;
let deps: GithubTestDeps;
let deliveries = 0;

beforeAll(async () => {
	d1 = await createTestD1();
	fx = await seedIngestFixtures(d1.db);
}, 30_000);
afterAll(() => d1.dispose());
beforeEach(async () => {
	await resetIngestTables(d1.db);
	await resetGithubTables(d1.db);
	await d1.db.prepare('DELETE FROM github_deliveries').run();
	({ gh, repo } = fakeWithRepo());
	clock = testClock();
	deps = githubDeps(d1.db, gh, clock);
});
afterEach(() => {
	expect(gh.violations).toEqual([]);
});

const sign = (body: string | Uint8Array, secret = WEBHOOK_SECRET) =>
	`sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

interface SendOptions {
	event?: string;
	delivery?: string | null;
	signature?: string | null;
	headers?: Record<string, string>;
	deps?: GithubTestDeps;
}

async function send(body: string | Uint8Array<ArrayBuffer>, options: SendOptions = {}) {
	const headers: Record<string, string> = {
		'content-type': 'application/json',
		'x-github-event': options.event ?? 'ping',
		...options.headers
	};
	const delivery = options.delivery === undefined ? `entrega-${++deliveries}` : options.delivery;
	if (delivery !== null) headers['x-github-delivery'] = delivery;
	const signature = options.signature === undefined ? sign(body) : options.signature;
	if (signature !== null) headers['x-hub-signature-256'] = signature;
	const request = new Request('https://avances.astel.mx/api/github/webhook', {
		method: 'POST',
		headers,
		body
	});
	const response = await handleGithubWebhook({ ...(options.deps ?? deps), request });
	return { response, json: await response.json<Record<string, unknown>>() };
}

/** Todas las filas de todas las tablas (para comprobar que un rechazo no escribió nada). */
async function snapshotAll(): Promise<string> {
	const tables = await d1.db
		.prepare(
			"SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name"
		)
		.all<{ name: string }>();
	const dumps: unknown[] = [];
	for (const { name } of tables.results) {
		dumps.push([name, (await d1.db.prepare(`SELECT * FROM "${name}"`).all()).results]);
	}
	return JSON.stringify(dumps);
}

async function expectRejected(
	status: number,
	error: string,
	body: string | Uint8Array<ArrayBuffer>,
	options?: SendOptions
) {
	const before = await snapshotAll();
	const { response, json } = await send(body, options);
	expect(response.status).toBe(status);
	expect(response.headers.get('content-type')).toContain('application/json');
	expect(json.error).toBe(error);
	expect(typeof json.message).toBe('string');
	expect(await snapshotAll()).toEqual(before);
	expect(gh.requests).toEqual([]);
	await deps.flush();
	expect(await snapshotAll()).toEqual(before);
	return json;
}

const PING = JSON.stringify({ zen: 'Keep it logically awesome.', hook_id: 1 });

describe('handleGithubWebhook · rechazos antes de interpretar (SC-003)', () => {
	it('sin App configurada responde 404 aunque la firma sea buena', async () => {
		await expectRejected(404, 'not_found', PING, {
			deps: githubDeps(d1.db, gh, clock, { configured: false })
		});
	});

	it('sin cada una de las tres cabeceras → 400', async () => {
		await expectRejected(400, 'bad_request', PING, { signature: null });
		await expectRejected(400, 'bad_request', PING, { delivery: null });
		await expectRejected(400, 'bad_request', PING, { headers: { 'x-github-event': '' } });
	});

	it('firma con otro secreto → 401', async () => {
		await expectRejected(401, 'invalid_signature', PING, {
			signature: sign(PING, 'otro-secreto')
		});
	});

	it('un byte cambiado en el cuerpo → 401', async () => {
		const signature = sign(PING);
		await expectRejected(401, 'invalid_signature', PING.replace('awesome', 'awesomf'), {
			signature
		});
	});

	it('formato de firma inválido → 401', async () => {
		const hex = sign(PING).slice('sha256='.length);
		for (const signature of [
			hex,
			`sha1=${hex.slice(0, 40)}`,
			`sha256=${hex.toUpperCase()}`,
			`sha256=${hex.slice(0, 63)}`,
			`sha256=${hex}0`,
			'sha256=zz'
		]) {
			await expectRejected(401, 'invalid_signature', PING, { signature });
		}
	});

	it('cuerpo de más de 25 MB → 413, por cabecera y por bytes leídos', async () => {
		await expectRejected(413, 'payload_too_large', PING, {
			headers: { 'content-length': String(MAX_WEBHOOK_BYTES + 1) }
		});
		const big = new Uint8Array(MAX_WEBHOOK_BYTES + 1).fill(32);
		await expectRejected(413, 'payload_too_large', big, { signature: sign(big) });
	});

	it('JSON roto o fuera del esquema del evento, bien firmado → 400', async () => {
		await expectRejected(400, 'invalid_payload', '{"roto": ', { event: 'push' });
		await expectRejected(400, 'invalid_payload', '[1, 2]', { event: 'ping' });
		await expectRejected(400, 'invalid_payload', JSON.stringify({ ref: 'refs/heads/main' }), {
			event: 'push'
		});
		await expectRejected(400, 'invalid_payload', JSON.stringify({ action: 'created' }), {
			event: 'installation'
		});
	});

	it('la respuesta de error no repite el cuerpo, la firma ni el secreto', async () => {
		const json = await expectRejected(401, 'invalid_signature', PING, {
			signature: sign(PING, 'otro')
		});
		const text = JSON.stringify(json);
		expect(text).not.toContain('awesome');
		expect(text).not.toContain(WEBHOOK_SECRET);
		expect(Object.keys(json).sort()).toEqual(['error', 'message']);
	});

	it('ping bien firmado → 200', async () => {
		const { response, json } = await send(PING);
		expect(response.status).toBe(200);
		expect(json).toEqual({ ok: true });
	});
});

describe('entregas repetidas (R8, T113)', () => {
	const deliveries = () =>
		d1.db
			.prepare('SELECT delivery_id, event, received_at FROM github_deliveries ORDER BY delivery_id')
			.all<{ delivery_id: string; event: string; received_at: number }>();

	it('la misma entrega dos veces: la segunda responde duplicate y no hace nada', async () => {
		const first = await send(PING, { delivery: 'guid-1' });
		expect(first.json).toEqual({ ok: true });
		const before = await snapshotAll();
		const second = await send(PING, { delivery: 'guid-1' });
		expect(second.response.status).toBe(200);
		expect(second.json).toEqual({ duplicate: true });
		expect(await snapshotAll()).toEqual(before);
		expect((await deliveries()).results).toEqual([
			{ delivery_id: 'guid-1', event: 'ping', received_at: clock.now() }
		]);
	});

	it('borra las entregas de más de 7 días al registrar una nueva', async () => {
		await send(PING, { delivery: 'vieja' });
		clock.advance(7 * 24 * 60 * 60 * 1000 + 1);
		await send(PING, { delivery: 'nueva' });
		expect((await deliveries()).results.map((r) => r.delivery_id)).toEqual(['nueva']);
		// Pasados los 7 días, la misma entrega se procesa otra vez.
		expect((await send(PING, { delivery: 'vieja' })).json).toEqual({ ok: true });
	});

	it('un aviso rechazado no registra la entrega', async () => {
		await send(PING, { delivery: 'mala', signature: sign(PING, 'otro') });
		expect((await deliveries()).results).toEqual([]);
	});
});

describe('despacho del push (contracts/webhook.md, T030)', () => {
	const ZERO = '0'.repeat(40);
	const FILES = {
		'.avances.yml': avancesYml('demo', [{ id: '001-a' }, { id: '002-b' }]),
		'specs/001-a/tasks.md': '- [ ] T001 Uno\n',
		'specs/002-b/tasks.md': '- [ ] T001 Otra\n'
	};

	const pushBody = (over: Record<string, unknown> = {}, repoOver: Record<string, unknown> = {}) =>
		JSON.stringify({
			ref: 'refs/heads/main',
			before: ZERO,
			after: ZERO,
			created: false,
			deleted: false,
			forced: false,
			repository: { id: 77, full_name: 'acme/tienda', owner: { id: 500 }, ...repoOver },
			installation: { id: 10 },
			pusher: { name: 'ana' },
			...over
		});

	const connection = async () =>
		(
			await d1.db.prepare('SELECT * FROM github_connections').all<{
				status: string;
				last_error_code: string | null;
				repo_full_name: string;
				needs_full_read: number;
				last_read_commit: string | null;
			}>()
		).results[0];

	/** Conexión ya leída completa (como al conectar) en el commit `c1`. */
	async function connectedAt() {
		const id = await seedConnection(d1.db, fx.demo.projectId);
		const c1 = repo.commit(FILES);
		expect(await readRepo(deps, { id }, { kind: 'full' })).toMatchObject({ ok: true });
		clock.advance(60_000);
		return c1;
	}

	it('repo conectado y repo sin conectar responden lo mismo (FR-013)', async () => {
		const c1 = await connectedAt();
		const c2 = repo.commit({ ...FILES, 'specs/001-a/tasks.md': '- [x] T001 Uno\n' });
		const connected = await send(pushBody({ before: c1, after: c2 }), { event: 'push' });
		const other = await send(pushBody({ after: c2 }, { id: 999, full_name: 'otro/repo' }), {
			event: 'push'
		});
		expect(connected.response.status).toBe(202);
		expect(other.response.status).toBe(202);
		expect(connected.json).toEqual({ accepted: true });
		expect(other.json).toEqual(connected.json);
		await deps.flush();
		expect((await connection()).last_read_commit).toBe(c2);
	});

	it('un repo no_access no se lee', async () => {
		await seedConnection(d1.db, fx.demo.projectId, { status: 'no_access' });
		const c1 = repo.commit(FILES);
		await send(pushBody({ after: c1 }), { event: 'push' });
		await deps.flush();
		expect(gh.requests).toEqual([]);
	});

	it('etiquetas y ramas borradas se ignoran sin llamar a GitHub', async () => {
		await seedConnection(d1.db, fx.demo.projectId);
		const c1 = repo.commit(FILES);
		await send(pushBody({ ref: 'refs/tags/v1', after: c1 }), { event: 'push' });
		await send(pushBody({ deleted: true, before: c1 }), { event: 'push' });
		await deps.flush();
		expect(gh.requests).toEqual([]);
	});

	it('otro dueño en el aviso → no_access con owner_changed, sin leer', async () => {
		await seedConnection(d1.db, fx.demo.projectId);
		const c1 = repo.commit(FILES);
		await send(pushBody({ after: c1 }, { owner: { id: 600 } }), { event: 'push' });
		await deps.flush();
		expect(await connection()).toMatchObject({
			status: 'no_access',
			last_error_code: 'owner_changed'
		});
		expect(gh.requests).toEqual([]);
	});

	it('actualiza el nombre del repo desde el aviso', async () => {
		await seedConnection(d1.db, fx.demo.projectId, { repoFullName: 'acme/viejo' });
		const c1 = repo.commit(FILES);
		await send(pushBody({ after: c1, created: true }), { event: 'push' });
		await deps.flush();
		expect((await connection()).repo_full_name).toBe('acme/tienda');
	});

	it('la misma entrega de push dos veces lee una sola vez (R8)', async () => {
		await seedConnection(d1.db, fx.demo.projectId);
		const c1 = repo.commit(FILES);
		await send(pushBody({ after: c1, created: true }), { event: 'push', delivery: 'push-1' });
		await deps.flush();
		const requests = gh.requests.length;
		const second = await send(pushBody({ after: c1, created: true }), {
			event: 'push',
			delivery: 'push-1'
		});
		await deps.flush();
		expect(second.json).toEqual({ duplicate: true });
		expect(gh.requests.length).toBe(requests);
	});

	it('dos pushes casi simultáneos a ramas distintas: el segundo no lee todo ni pisa la rama del primero', async () => {
		const c1 = await connectedAt();
		const a1 = repo.commit(
			{ ...FILES, 'specs/001-a/tasks.md': '- [x] T001 Uno\n' },
			{ parent: c1, branch: 'rama-a' }
		);
		const b1 = repo.commit(
			{ ...FILES, 'specs/002-b/tasks.md': '- [x] T001 Otra\n' },
			{ parent: c1, branch: 'rama-b' }
		);
		const refsBefore = gh.requestsTo(/\/git\/ref\/heads\//).length;
		// El segundo aviso llega con la primera lectura sin terminar (las dos esperan en waitUntil).
		await send(pushBody({ ref: 'refs/heads/rama-a', created: true, after: a1 }), { event: 'push' });
		clock.advance(2_000);
		await send(pushBody({ ref: 'refs/heads/rama-b', created: true, after: b1 }), { event: 'push' });
		await deps.flush();
		// Ninguna lectura completa de la rama principal (no pidió la punta de main).
		expect(gh.requestsTo(/\/git\/ref\/heads\//).length).toBe(refsBefore);
		const states = await d1.db
			.prepare('SELECT spec_id, branch, tasks_done FROM spec_states ORDER BY spec_id')
			.all<{ spec_id: string; branch: string; tasks_done: number }>();
		expect(states.results).toEqual([
			{ spec_id: '001-a', branch: 'rama-a', tasks_done: 1 },
			{ spec_id: '002-b', branch: 'rama-b', tasks_done: 1 }
		]);
		expect(await connection()).toMatchObject({ needs_full_read: 0 });
	});
});

describe('autocurado (T104, T120, T125, R8)', () => {
	const FILES = {
		'.avances.yml': avancesYml('demo', [{ id: '001-a' }, { id: '002-b' }]),
		'specs/001-a/tasks.md': '- [ ] T001 Uno\n',
		'specs/002-b/tasks.md': '- [ ] T001 Otra\n'
	};
	const body = (before: string, after: string) =>
		JSON.stringify({
			ref: 'refs/heads/main',
			before,
			after,
			created: false,
			deleted: false,
			forced: false,
			repository: { id: 77, full_name: 'acme/tienda', owner: { id: 500 } },
			installation: { id: 10 }
		});
	const connection = async () =>
		(
			await d1.db.prepare('SELECT * FROM github_connections').all<{
				needs_full_read: number;
				last_error_code: string | null;
				last_read_commit: string | null;
				read_started_at: number | null;
			}>()
		).results[0];
	const fullReads = () => gh.requestsTo(/\/git\/ref\/heads\/main$/).length;

	async function connectedAt(options: Parameters<typeof seedConnection>[2] = {}) {
		const id = await seedConnection(d1.db, fx.demo.projectId, options);
		const c1 = repo.commit(FILES);
		expect(await readRepo(deps, { id }, { kind: 'full' })).toMatchObject({ ok: true });
		clock.advance(60_000);
		return { id, c1 };
	}

	it('GitHub no responde: la lectura falla, deja needs_full_read y el siguiente push lee todo', async () => {
		const { c1 } = await connectedAt();
		const c2 = repo.commit({ ...FILES, 'specs/001-a/tasks.md': '- [x] T001 Uno\n' });
		gh.fail({ path: /\/git\/trees\// }, { status: 502 }, 1);
		await send(body(c1, c2), { event: 'push', delivery: 'caida' });
		await deps.flush();
		expect(await connection()).toMatchObject({
			needs_full_read: 1,
			last_error_code: 'github_unavailable',
			read_started_at: null
		});
		// La entrega fallida se olvidó: un reenvío manual se procesa.
		const deliveries = await d1.db
			.prepare("SELECT delivery_id FROM github_deliveries WHERE delivery_id = 'caida'")
			.all();
		expect(deliveries.results).toEqual([]);

		clock.advance(60_000);
		const before = fullReads();
		const c3 = repo.commit({
			...FILES,
			'specs/001-a/tasks.md': '- [x] T001 Uno\n',
			'specs/002-b/tasks.md': '- [x] T001 Otra\n'
		});
		await send(body(c2, c3), { event: 'push' });
		await deps.flush();
		expect(fullReads()).toBe(before + 1);
		expect(await connection()).toMatchObject({
			needs_full_read: 0,
			last_error_code: null,
			last_read_commit: c3,
			read_started_at: null
		});
		const states = await d1.db
			.prepare('SELECT spec_id, tasks_done FROM spec_states ORDER BY spec_id')
			.all<{ spec_id: string; tasks_done: number }>();
		expect(states.results).toEqual([
			{ spec_id: '001-a', tasks_done: 1 },
			{ spec_id: '002-b', tasks_done: 1 }
		]);
	});

	it('marca de lectura en curso de más de 45 s: cuenta como timeout y la lectura es completa', async () => {
		const { c1 } = await connectedAt();
		await d1.db
			.prepare('UPDATE github_connections SET read_started_at = ?')
			.bind(clock.now() - 46_000)
			.run();
		const c2 = repo.commit({ ...FILES, 'specs/001-a/tasks.md': '- [x] T001 Uno\n' });
		const before = fullReads();
		await send(body(c1, c2), { event: 'push' });
		await deps.flush();
		expect(fullReads()).toBe(before + 1);
		expect(await connection()).toMatchObject({ needs_full_read: 0, read_started_at: null });
	});

	it('marca reciente: otra lectura sigue viva y esta es incremental', async () => {
		const { c1 } = await connectedAt();
		await d1.db
			.prepare('UPDATE github_connections SET read_started_at = ?')
			.bind(clock.now() - 10_000)
			.run();
		const c2 = repo.commit({ ...FILES, 'specs/001-a/tasks.md': '- [x] T001 Uno\n' });
		const before = fullReads();
		await send(body(c1, c2), { event: 'push' });
		await deps.flush();
		expect(fullReads()).toBe(before);
		expect(await connection()).toMatchObject({ needs_full_read: 0, last_error_code: null });
	});

	it('151 specs: en el push la completa no corre (limits_exceeded) y con la lectura en primer plano sí', async () => {
		const ids = Array.from({ length: 151 }, (_, i) => `${String(i + 1).padStart(3, '0')}-s`);
		const files: Record<string, string> = {
			'.avances.yml': avancesYml(
				'demo',
				ids.map((id) => ({ id }))
			)
		};
		for (const id of ids) files[`specs/${id}/tasks.md`] = `- [ ] T001 ${id}`;
		const id = await seedConnection(d1.db, fx.demo.projectId, { needsFullRead: true });
		const c1 = repo.commit(files);
		const c2 = repo.commit({ ...files, 'specs/001-s/tasks.md': '- [x] T001 hecha' });
		await send(body(c1, c2), { event: 'push' });
		await deps.flush();
		const row = await d1.db
			.prepare('SELECT needs_full_read, last_error_code, last_error_detail FROM github_connections')
			.first<{ needs_full_read: number; last_error_code: string; last_error_detail: string }>();
		expect(row).toMatchObject({ needs_full_read: 1, last_error_code: 'limits_exceeded' });
		expect(JSON.parse(row!.last_error_detail)).toEqual({ background: true, specs: 151 });
		expect(gh.blobRequests(77)).toEqual([]);
		// «Volver a leer todo» corre en la action, no en segundo plano.
		expect(await readRepo(deps, { id }, { kind: 'full' })).toMatchObject({
			ok: true,
			updatedSpecs: ids
		});
	});
});

describe('avisos de instalación, ping y otros (T037)', () => {
	const installationBody = (action: string, extra: Record<string, unknown> = {}) =>
		JSON.stringify({
			action,
			installation: { id: 10, account: { id: 500, login: 'acme', type: 'Organization' } },
			sender: { login: 'ana' },
			...extra
		});

	it('installation created se aplica antes de responder 200', async () => {
		const { response, json } = await send(
			installationBody('created', { repositories: [{ id: 77, full_name: 'acme/tienda' }] }),
			{ event: 'installation' }
		);
		expect(response.status).toBe(200);
		expect(json).toEqual({ ok: true });
		// Sin esperar waitUntil: ya está en D1.
		const repos = await d1.db
			.prepare('SELECT id, available FROM github_repositories')
			.all<{ id: number; available: number }>();
		expect(repos.results).toEqual([{ id: 77, available: 1 }]);
		expect(deps.pending).toHaveLength(0);
		expect(gh.requests).toEqual([]);
	});

	it('installation_repositories removed deja la conexión en no_access', async () => {
		await seedConnection(d1.db, fx.demo.projectId);
		const { json } = await send(
			installationBody('removed', {
				repository_selection: 'selected',
				repositories_added: [],
				repositories_removed: [{ id: 77, full_name: 'acme/tienda' }]
			}),
			{ event: 'installation_repositories' }
		);
		expect(json).toEqual({ ok: true });
		const row = await d1.db
			.prepare('SELECT status FROM github_connections')
			.first<{ status: string }>();
		expect(row?.status).toBe('no_access');
	});

	const availableRepos = async () =>
		(
			await d1.db
				.prepare('SELECT id, available FROM github_repositories ORDER BY id')
				.all<{ id: number; available: number }>()
		).results;
	const installWithAll = () =>
		send(
			installationBody('created', {
				repositories: [
					{ id: 77, full_name: 'acme/tienda' },
					{ id: 78, full_name: 'acme/otro' }
				]
			}),
			{ event: 'installation' }
		);
	const addedBody = (selection: string) =>
		installationBody('added', {
			repository_selection: selection,
			repositories_added: [{ id: 77, full_name: 'acme/tienda' }],
			repositories_removed: []
		});

	it('de "todos" a "solo algunos": los repos que quedaron fuera dejan de estar disponibles (T133)', async () => {
		await installWithAll();
		// GitHub (el falso) ya solo da acceso a 77; el aviso no menciona a 78.
		const { response } = await send(addedBody('selected'), {
			event: 'installation_repositories'
		});
		expect(response.status).toBe(200);
		await deps.flush();
		expect(await availableRepos()).toEqual([
			{ id: 77, available: 1 },
			{ id: 78, available: 0 }
		]);
	});

	it('con acceso a todos los repos, added no relee la lista', async () => {
		await installWithAll();
		await send(addedBody('all'), { event: 'installation_repositories' });
		await deps.flush();
		expect(gh.requests).toEqual([]);
		expect(await availableRepos()).toEqual([
			{ id: 77, available: 1 },
			{ id: 78, available: 1 }
		]);
	});

	it('si GitHub no responde al releer la lista, el aviso queda aplicado', async () => {
		const offline = githubDeps(d1.db, gh, clock);
		offline.fetch = () => Promise.reject(new Error('sin red'));
		const { response } = await send(addedBody('selected'), {
			event: 'installation_repositories',
			deps: offline
		});
		expect(response.status).toBe(200);
		await offline.flush();
		expect(await availableRepos()).toEqual([{ id: 77, available: 1 }]);
	});

	it('otro evento firmado responde ignored y solo registra la entrega', async () => {
		const before = await d1.db
			.prepare('SELECT COUNT(*) AS n FROM github_deliveries')
			.first<{ n: number }>();
		const { response, json } = await send(JSON.stringify({ action: 'opened' }), {
			event: 'issues'
		});
		expect(response.status).toBe(200);
		expect(json).toEqual({ ignored: true });
		const after = await d1.db
			.prepare('SELECT COUNT(*) AS n FROM github_deliveries')
			.first<{ n: number }>();
		expect((after?.n ?? 0) - (before?.n ?? 0)).toBe(1);
		expect(gh.requests).toEqual([]);
	});

	it('una excepción al aplicar el aviso → 500 y la entrega se olvida', async () => {
		const failing = githubDeps(d1.db, gh, clock);
		const realBatch = failing.db.batch.bind(failing.db);
		let calls = 0;
		// La primera escritura es el registro de la entrega; la segunda, la del aviso.
		const flaky = (statements: Parameters<typeof realBatch>[0]) => {
			calls++;
			return calls === 2 ? Promise.reject(new Error('D1 caída')) : realBatch(statements);
		};
		failing.db.batch = flaky as unknown as typeof failing.db.batch;
		const { response } = await send(installationBody('deleted'), {
			event: 'installation',
			delivery: 'falla-1',
			deps: failing
		});
		expect(response.status).toBe(500);
		const row = await d1.db
			.prepare("SELECT delivery_id FROM github_deliveries WHERE delivery_id = 'falla-1'")
			.first();
		expect(row).toBeNull();
	});
});
