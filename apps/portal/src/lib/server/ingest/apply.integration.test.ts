// `applyIngest` (spec 009, R1): el guardado único que comparten `/api/ingest` y la App de GitHub.
// Con origen `github` no se toca `ingest_tokens` y `snapshots.source = 'github'`; los eventos y los
// estados son los mismos que con token. Incluye la corrección heredada de 003 (T130): con más de 100
// specs o 13 o más eventos, las consultas se parten para no pasar los 100 parámetros de D1.
import type { AvancesConfigInput, IngestPayload } from '@avances/core';
import { ingestPayloadSchema, parseDayState } from '@avances/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '#lib/server/db/index.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { applyIngest, handleIngest, type IngestTarget } from './service.js';
import { resetIngestTables, seedIngestFixtures, type IngestFixtures } from './test-fixtures.js';

let d1: TestD1;
let fx: IngestFixtures;

beforeAll(async () => {
	d1 = await createTestD1();
	fx = await seedIngestFixtures(d1.db);
}, 30_000);
afterAll(() => d1.dispose());
beforeEach(async () => {
	await resetIngestTables(d1.db);
});

const NOW = Date.parse('2026-12-15T18:00:00Z');

const configOf = (slug: string, specIds: string[]): AvancesConfigInput => ({
	proyecto: slug,
	etapas: [{ nombre: 'Base', specs: specIds.map((id) => ({ id, titulo: `Spec ${id}` })) }]
});

function payloadOf(slug: string, specIds: string[], withConfig = true): IngestPayload {
	return ingestPayloadSchema.parse({
		schemaVersion: 1,
		project: slug,
		branch: 'main',
		commit: 'a1b2c3d',
		baseCommit: null,
		sentAt: '2026-12-15T18:00:00Z',
		full: true,
		...(withConfig ? { config: configOf(slug, specIds) } : {}),
		specs: specIds.map((id) => ({
			id,
			files: { spec: true, plan: true, tasks: true },
			tasks: { total: 2, done: 1 },
			items: [
				{ text: 'Hecha', done: true, phase: null },
				{ text: 'Pendiente', done: false, phase: null }
			]
		}))
	});
}

async function targetOf(projectId: string, slug: string): Promise<IngestTarget> {
	const row = await d1.db
		.prepare('SELECT config_json FROM projects WHERE id = ?')
		.bind(projectId)
		.first<{ config_json: string | null }>();
	return { projectId, projectSlug: slug, configJson: row?.config_json ?? null };
}

const all = async <T>(sql: string, ...params: unknown[]) =>
	(
		await d1.db
			.prepare(sql)
			.bind(...params)
			.all<T>()
	).results;

const ids = (n: number) =>
	Array.from({ length: n }, (_, i) => `${String(i + 1).padStart(3, '0')}-s`);

describe('applyIngest con origen github', () => {
	it('guarda igual que con token, con source = github y sin tocar ingest_tokens', async () => {
		const specIds = ['001-a', '002-b'];
		const db = getDb(d1.db);
		const github = await applyIngest(
			{ db, now: NOW },
			await targetOf(fx.demo.projectId, 'demo'),
			{ kind: 'github', connectionId: 'conn-1' },
			payloadOf('demo', specIds)
		);
		const token = await applyIngest(
			{ db, now: NOW },
			await targetOf(fx.otro.projectId, 'otro'),
			{ kind: 'token', tokenId: fx.otro.tokenId },
			payloadOf('otro', specIds)
		);
		expect(github).toMatchObject({ ok: true, updatedSpecs: specIds, events: 2 });
		expect(token).toMatchObject({ ok: true, updatedSpecs: specIds, events: 2 });

		const snapshots = await all<{ project_id: string; source: string }>(
			'SELECT project_id, source FROM snapshots ORDER BY source'
		);
		expect(snapshots).toEqual([
			{ project_id: fx.demo.projectId, source: 'github' },
			{ project_id: fx.otro.projectId, source: 'token' }
		]);

		const tokens = await all<{ id: string; last_used_at: number | null }>(
			'SELECT id, last_used_at FROM ingest_tokens'
		);
		expect(tokens.find((t) => t.id === fx.demo.tokenId)?.last_used_at).toBeNull();
		expect(tokens.find((t) => t.id === fx.otro.tokenId)?.last_used_at).toBe(NOW);

		// Mismos eventos y estados por los dos caminos.
		const eventsOf = (projectId: string) =>
			all<{ spec_id: string; type: string; detail_json: string }>(
				'SELECT spec_id, type, detail_json FROM events WHERE project_id = ? ORDER BY spec_id',
				projectId
			);
		expect(await eventsOf(fx.demo.projectId)).toEqual(await eventsOf(fx.otro.projectId));
		const statesOf = (projectId: string) =>
			all(
				'SELECT spec_id, status, tasks_total, tasks_done, items_json FROM spec_states WHERE project_id = ? ORDER BY spec_id',
				projectId
			);
		expect(await statesOf(fx.demo.projectId)).toEqual(await statesOf(fx.otro.projectId));
	});

	it('rechaza como /api/ingest sin escribir: proyecto distinto, sin config y spec desconocido', async () => {
		const db = getDb(d1.db);
		const target = await targetOf(fx.demo.projectId, 'demo');
		const source = { kind: 'github', connectionId: 'conn-1' } as const;
		expect(
			await applyIngest({ db, now: NOW }, target, source, payloadOf('otro', ['001-a']))
		).toEqual({ ok: false, code: 'project_mismatch' });
		expect(
			await applyIngest({ db, now: NOW }, target, source, payloadOf('demo', ['001-a'], false))
		).toEqual({ ok: false, code: 'missing_config' });
		const unknown = payloadOf('demo', ['001-a']);
		unknown.specs.push({ ...unknown.specs[0], id: '999-x' });
		expect(await applyIngest({ db, now: NOW }, target, source, unknown)).toEqual({
			ok: false,
			code: 'unknown_spec',
			detail: { specs: ['999-x'] }
		});
		expect(await all('SELECT id FROM snapshots')).toEqual([]);
	});
});

describe('límite de 100 parámetros de D1 (T130)', () => {
	it('/api/ingest acepta 120 specs (120 eventos) y luego los vuelve a leer', async () => {
		const specIds = ids(120);
		const send = async (now: number) => {
			const request = new Request('http://localhost/api/ingest', {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					authorization: `Bearer ${fx.demo.token}`
				},
				body: JSON.stringify(payloadOf('demo', specIds))
			});
			const response = await handleIngest({
				db: getDb(d1.db),
				rateLimiter: { limit: () => Promise.resolve({ success: true }) },
				request,
				now
			});
			return { status: response.status, json: await response.json<Record<string, unknown>>() };
		};

		const first = await send(NOW);
		expect(first.status).toBe(200);
		expect(first.json.updatedSpecs).toEqual(specIds);
		expect(first.json.events).toBe(120);
		expect(await all('SELECT id FROM events')).toHaveLength(120);
		expect(await all('SELECT spec_id FROM spec_states')).toHaveLength(120);

		// Segunda vez: lee los 120 estados previos (consulta partida) y no hay cambios que registrar.
		const second = await send(NOW + 60_000);
		expect(second.status).toBe(200);
		expect(second.json.events).toBe(0);
		expect(await all('SELECT id FROM snapshots')).toHaveLength(2);
	});

	it('13 eventos en un envío (antes fallaba con 8 columnas por fila)', async () => {
		const result = await applyIngest(
			{ db: getDb(d1.db), now: NOW },
			await targetOf(fx.demo.projectId, 'demo'),
			{ kind: 'github', connectionId: 'conn-1' },
			payloadOf('demo', ids(13))
		);
		expect(result).toMatchObject({ ok: true, events: 13 });
		expect(await all('SELECT id FROM events')).toHaveLength(13);
	});
});

describe('registro diario del historial tras applyIngest (spec 011, T013)', () => {
	it('registra project_days tanto por token como por la App de GitHub', async () => {
		const specIds = ['001-a', '002-b'];
		const db = getDb(d1.db);

		const gh = await applyIngest(
			{ db, now: NOW },
			await targetOf(fx.demo.projectId, 'demo'),
			{ kind: 'github', connectionId: 'conn-1' },
			payloadOf('demo', specIds)
		);
		expect(gh.ok).toBe(true);

		const req = new Request('http://localhost/api/ingest', {
			method: 'POST',
			headers: { 'content-type': 'application/json', authorization: `Bearer ${fx.otro.token}` },
			body: JSON.stringify(payloadOf('otro', specIds))
		});
		const res = await handleIngest({
			db,
			rateLimiter: { limit: () => Promise.resolve({ success: true }) },
			request: req,
			now: NOW
		});
		expect(res.status).toBe(200);

		const rows = await all<{ project_id: string; day: string; stages_json: string }>(
			'SELECT project_id, day, stages_json FROM project_days ORDER BY project_id'
		);
		expect(rows).toHaveLength(2);
		for (const row of rows) {
			expect(row.day).toBe('2026-12-15');
			expect(row.stages_json).not.toContain('Hecha');
			expect(row.stages_json).not.toContain('Pendiente');
			expect(parseDayState(row.stages_json)?.stages[0].parts).toEqual([
				{ id: '001-a', title: 'Spec 001-a', status: 'in_progress', total: 2, done: 1 },
				{ id: '002-b', title: 'Spec 002-b', status: 'in_progress', total: 2, done: 1 }
			]);
		}
	});

	it('dos envíos en paralelo de ramas distintas quedan reflejados juntos en project_days', async () => {
		const db = getDb(d1.db);
		const config = configOf('demo', ['001-a', '002-b']);
		// Primero guarda la config inicial sin avance.
		await applyIngest(
			{ db, now: NOW },
			await targetOf(fx.demo.projectId, 'demo'),
			{ kind: 'token', tokenId: fx.demo.tokenId },
			ingestPayloadSchema.parse({
				schemaVersion: 1,
				project: 'demo',
				branch: 'main',
				commit: '0000001',
				baseCommit: null,
				sentAt: '2026-12-15T18:00:00Z',
				full: true,
				config,
				specs: []
			})
		);

		const target = await targetOf(fx.demo.projectId, 'demo');
		const p1 = ingestPayloadSchema.parse({
			schemaVersion: 1,
			project: 'demo',
			branch: '001-a',
			commit: '1111111',
			baseCommit: '0000001',
			sentAt: '2026-12-15T18:01:00Z',
			full: false,
			specs: [
				{
					id: '001-a',
					files: { spec: true, plan: true, tasks: true },
					tasks: { total: 4, done: 2 }
				}
			]
		});
		const p2 = ingestPayloadSchema.parse({
			schemaVersion: 1,
			project: 'demo',
			branch: '002-b',
			commit: '2222222',
			baseCommit: '0000001',
			sentAt: '2026-12-15T18:02:00Z',
			full: false,
			specs: [
				{
					id: '002-b',
					files: { spec: true, plan: true, tasks: true },
					tasks: { total: 6, done: 6 }
				}
			]
		});

		const [r1, r2] = await Promise.all([
			applyIngest(
				{ db, now: NOW + 60_000 },
				target,
				{ kind: 'token', tokenId: fx.demo.tokenId },
				p1
			),
			applyIngest(
				{ db, now: NOW + 120_000 },
				target,
				{ kind: 'token', tokenId: fx.demo.tokenId },
				p2
			)
		]);
		expect(r1.ok).toBe(true);
		expect(r2.ok).toBe(true);

		const [row] = await all<{ stages_json: string }>(
			'SELECT stages_json FROM project_days WHERE project_id = ?',
			fx.demo.projectId
		);
		expect(parseDayState(row.stages_json)?.stages[0].parts).toEqual([
			{ id: '001-a', title: 'Spec 001-a', status: 'in_progress', total: 4, done: 2 },
			{ id: '002-b', title: 'Spec 002-b', status: 'done', total: 6, done: 6 }
		]);
	});

	it('envío A recibido en t=1 que termina su batch después de B (t=2) no queda descartado en project_days', async () => {
		const db = getDb(d1.db);
		const config = configOf('demo', ['001-a', '002-b']);
		await applyIngest(
			{ db, now: NOW },
			await targetOf(fx.demo.projectId, 'demo'),
			{ kind: 'token', tokenId: fx.demo.tokenId },
			ingestPayloadSchema.parse({
				schemaVersion: 1,
				project: 'demo',
				branch: 'main',
				commit: '0000001',
				baseCommit: null,
				sentAt: '2026-12-15T18:00:00Z',
				full: true,
				config,
				specs: []
			})
		);

		const target = await targetOf(fx.demo.projectId, 'demo');
		const payloadA = ingestPayloadSchema.parse({
			schemaVersion: 1,
			project: 'demo',
			branch: '001-a',
			commit: 'aaaaaaa',
			baseCommit: '0000001',
			sentAt: '2026-12-15T18:01:00Z',
			full: false,
			specs: [
				{
					id: '001-a',
					files: { spec: true, plan: true, tasks: true },
					tasks: { total: 4, done: 2 }
				}
			]
		});
		const payloadB = ingestPayloadSchema.parse({
			schemaVersion: 1,
			project: 'demo',
			branch: '002-b',
			commit: 'bbbbbbb',
			baseCommit: '0000001',
			sentAt: '2026-12-15T18:02:00Z',
			full: false,
			specs: [
				{
					id: '002-b',
					files: { spec: true, plan: true, tasks: true },
					tasks: { total: 6, done: 6 }
				}
			]
		});

		// Fuerza el orden intercalado: A (now = NOW + 1_000) empieza primero pero su batch espera a que
		// B (now = NOW + 2_000) termine por completo (incluido su recordProjectDay).
		let releaseA!: () => void;
		const waitForB = new Promise<void>((resolve) => {
			releaseA = resolve;
		});
		const originalBatch = db.batch.bind(db);
		const dbForA = new Proxy(db, {
			get(t, prop, receiver) {
				if (prop === 'batch') {
					return async (...args: Parameters<typeof db.batch>) => {
						await waitForB;
						return originalBatch(...args);
					};
				}
				return Reflect.get(t, prop, receiver) as unknown;
			}
		});

		const promiseA = applyIngest(
			{ db: dbForA, now: NOW + 1_000 },
			target,
			{ kind: 'token', tokenId: fx.demo.tokenId },
			payloadA
		);
		const resB = await applyIngest(
			{ db, now: NOW + 2_000 },
			target,
			{ kind: 'token', tokenId: fx.demo.tokenId },
			payloadB
		);
		expect(resB.ok).toBe(true);
		releaseA();
		const resA = await promiseA;
		expect(resA.ok).toBe(true);

		const [row] = await all<{ stages_json: string }>(
			'SELECT stages_json FROM project_days WHERE project_id = ?',
			fx.demo.projectId
		);
		expect(parseDayState(row.stages_json)?.stages[0].parts).toEqual([
			{ id: '001-a', title: 'Spec 001-a', status: 'in_progress', total: 4, done: 2 },
			{ id: '002-b', title: 'Spec 002-b', status: 'done', total: 6, done: 6 }
		]);
	});

	it('una falla en recordProjectDay no cambia la respuesta 200 ni deshace la ingesta', async () => {
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			const req = new Request('http://localhost/api/ingest', {
				method: 'POST',
				headers: { 'content-type': 'application/json', authorization: `Bearer ${fx.demo.token}` },
				body: JSON.stringify(payloadOf('demo', ['001-a']))
			});
			const res = await handleIngest({
				db: getDb(d1.db),
				rateLimiter: { limit: () => Promise.resolve({ success: true }) },
				request: req,
				now: NOW,
				recordDay: () => Promise.reject(new Error('fallo simulado en project_days'))
			});
			expect(res.status).toBe(200);
			const body = await res.json<{ snapshotId: string; updatedSpecs: string[]; events: number }>();
			expect(body.updatedSpecs).toEqual(['001-a']);
			expect(body.events).toBe(1);
			expect(body.snapshotId).toBeTruthy();

			// El avance quedó guardado aunque fallara el historial.
			expect(await all('SELECT id FROM snapshots')).toHaveLength(1);
			expect(await all('SELECT spec_id FROM spec_states')).toHaveLength(1);
			expect(await all('SELECT day FROM project_days')).toHaveLength(0);
			expect(errorSpy).toHaveBeenCalledTimes(1);
		} finally {
			errorSpy.mockRestore();
		}
	});
});
