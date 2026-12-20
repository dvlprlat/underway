// US3, escenarios 1 a 19, contra la D1 local del arnés compartido (A1). Cada rechazo deja la base
// exactamente igual (SC-005), lo que se comprueba con `countIngestRows`.
import { readFileSync } from 'node:fs';
import { readSpec, type AvancesConfigInput } from '@avances/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '#lib/server/db/index.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { handleIngest, type RateLimiter } from './service.js';
import {
	countIngestRows,
	resetIngestTables,
	revokeToken,
	seedIngestFixtures,
	type IngestFixtures
} from './test-fixtures.js';

// Levantar el proxy de wrangler en frío puede tardar más que el límite por defecto de un hook.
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

const allow: RateLimiter = { limit: () => Promise.resolve({ success: true }) };
let clock = Date.parse('2026-12-15T18:00:00Z');

interface SendOptions {
	token?: string | null;
	headers?: Record<string, string>;
	rateLimiter?: RateLimiter;
	db?: D1Database;
	rawBody?: BodyInit;
	now?: number;
}

/** Envía un payload a `handleIngest` como lo haría el CLI. */
async function send(body: unknown, options: SendOptions = {}) {
	const token = options.token === undefined ? fx.demo.token : options.token;
	const headers: Record<string, string> = {
		'content-type': 'application/json',
		...options.headers
	};
	if (token) headers.authorization = `Bearer ${token}`;
	const request = new Request('http://localhost/api/ingest', {
		method: 'POST',
		headers,
		body: options.rawBody ?? JSON.stringify(body),
		duplex: 'half'
	} as RequestInit);
	clock += 60_000;
	const response = await handleIngest({
		db: getDb(options.db ?? d1.db),
		rateLimiter: options.rateLimiter ?? allow,
		request,
		now: options.now ?? clock
	});
	return { response, json: await response.json<Record<string, unknown>>() };
}

/** Comprueba que un envío rechazado responde `status`/`error` y no cambia nada (SC-005). */
async function expectRejected(status: number, error: string, body: unknown, options?: SendOptions) {
	const before = await countIngestRows(d1.db);
	const { response, json } = await send(body, options);
	expect(response.status).toBe(status);
	expect(response.headers.get('content-type')).toContain('application/json');
	expect(json.error).toBe(error);
	expect(typeof json.message).toBe('string');
	expect(await countIngestRows(d1.db)).toEqual(before);
	return json;
}

const configOf = (overrides: Partial<AvancesConfigInput> = {}): AvancesConfigInput => ({
	proyecto: 'demo',
	etapas: [
		{
			nombre: 'Base',
			fecha_estimada: '2026-12-20',
			specs: [
				{ id: '001-setup', titulo: 'Servidor', tecnico: true },
				{ id: '002-catalogo', titulo: 'Catálogo', detalle: false }
			]
		},
		{ nombre: 'Venta', specs: [{ id: '003-carrito', titulo: 'Carrito' }] }
	],
	...overrides
});

const items = (total: number, done: number, text = 'Tarea') =>
	Array.from({ length: total }, (_, i) => ({
		text: `${text} ${i + 1}`,
		done: i < done,
		phase: 'Fase 1'
	}));

const spec = (id: string, total: number, done: number, withItems = true) => ({
	id,
	files: { spec: true, plan: total > 0, tasks: total > 0 },
	tasks: { total, done },
	...(withItems ? { items: items(total, done) } : {})
});

function payload(overrides: Record<string, unknown> = {}) {
	return {
		schemaVersion: 1,
		project: 'demo',
		branch: 'main',
		commit: 'a1b2c3d',
		baseCommit: null,
		sentAt: '2026-12-15T18:04:00Z',
		full: false,
		config: configOf(),
		specs: [spec('003-carrito', 10, 4)],
		...overrides
	};
}

const noConfig = (overrides: Record<string, unknown> = {}) => {
	const p: Record<string, unknown> = payload(overrides);
	delete p.config;
	return p;
};

const rows = async <T>(sql: string, ...params: unknown[]) =>
	(
		await d1.db
			.prepare(sql)
			.bind(...params)
			.all<T>()
	).results;

const projectRow = async (id = fx.demo.projectId) =>
	(
		await rows<{ status: string; closed_at: number | null; config_json: string | null }>(
			'SELECT status, closed_at, config_json FROM projects WHERE id = ?',
			id
		)
	)[0];

const stateOf = async (specId: string) =>
	(
		await rows<{
			status: string;
			tasks_total: number;
			tasks_done: number;
			items_json: string | null;
			branch: string;
			snapshot_id: string;
		}>('SELECT * FROM spec_states WHERE project_id = ? AND spec_id = ?', fx.demo.projectId, specId)
	)[0];

const eventsOf = () =>
	rows<{ type: string; spec_id: string | null; stage_name: string | null; detail_json: string }>(
		'SELECT type, spec_id, stage_name, detail_json FROM events ORDER BY rowid'
	);

describe('escenario 1: envío válido con configuración', () => {
	it('responde 200 con snapshot, specs y eventos, y guarda config y estado', async () => {
		const { response, json } = await send(
			payload({ specs: [spec('001-setup', 2, 2, false), spec('003-carrito', 10, 4)] })
		);
		expect(response.status).toBe(200);
		expect(typeof json.snapshotId).toBe('string');
		expect(json).toEqual({
			snapshotId: json.snapshotId,
			updatedSpecs: ['001-setup', '003-carrito'],
			events: 2
		});
		const project = await projectRow();
		expect(JSON.parse(project.config_json!)).toMatchObject({ proyecto: 'demo', estado: 'activo' });
		expect(await stateOf('003-carrito')).toMatchObject({
			status: 'in_progress',
			tasks_total: 10,
			tasks_done: 4,
			branch: 'main',
			snapshot_id: json.snapshotId
		});
		expect(await stateOf('001-setup')).toMatchObject({ status: 'done', items_json: null });
		const counts = await countIngestRows(d1.db);
		expect(counts.snapshots).toBe(1);
		// El proyecto `otro` no cambió.
		expect(counts.projects.find((p) => p.id === fx.otro.projectId)?.configJson).toBeNull();
	});
});

describe('escenario 2: token ausente, inválido o revocado → 401', () => {
	it('sin Authorization', async () => {
		await expectRejected(401, 'unauthorized', payload(), { token: null });
	});

	it('formato inválido o sin Bearer', async () => {
		await expectRejected(401, 'unauthorized', payload(), { token: 'avn_corto' });
		await expectRejected(401, 'unauthorized', payload(), {
			token: null,
			headers: { authorization: fx.demo.token }
		});
	});

	it('formato válido pero inexistente', async () => {
		await expectRejected(401, 'unauthorized', payload(), { token: `avn_${'A'.repeat(43)}` });
	});

	it('revocado', async () => {
		await revokeToken(d1.db, fx.demo.tokenId);
		await expectRejected(401, 'unauthorized', payload());
	});
});

describe('rechazos que no guardan nada', () => {
	it('escenario 3: config de otro proyecto → 403 project_mismatch', async () => {
		await expectRejected(403, 'project_mismatch', payload({ config: configOf({ proyecto: 'b' }) }));
	});

	it('escenario 16: payload.project de otro proyecto, con y sin config → 403', async () => {
		await expectRejected(403, 'project_mismatch', payload({ project: 'otro' }));
		await expectRejected(403, 'project_mismatch', noConfig({ project: 'otro' }));
		// Aunque el token de `otro` sea válido, no escribe en `demo`.
		await expectRejected(403, 'project_mismatch', payload(), { token: fx.otro.token });
	});

	it('escenario 4: spec fuera de la config efectiva → 400 unknown_spec con la lista', async () => {
		const json = await expectRejected(
			400,
			'unknown_spec',
			payload({ specs: [spec('003-carrito', 1, 0), spec('999-x', 0, 0), spec('998-y', 0, 0)] })
		);
		expect(json.detail).toEqual({ specs: ['999-x', '998-y'] });
	});

	it('escenario 5: sin config guardada ni en el envío → 400 missing_config', async () => {
		await expectRejected(400, 'missing_config', noConfig());
	});

	it('escenario 6: formato inválido → 400 invalid_payload con el campo', async () => {
		const json = await expectRejected(
			400,
			'invalid_payload',
			payload({ specs: [{ ...spec('003-carrito', 2, 1), tasks: { total: 2, done: 'uno' } }] })
		);
		expect(json.detail).toEqual([{ path: 'specs[0].tasks.done', message: 'debe ser un número' }]);
		await expectRejected(400, 'invalid_payload', null, { rawBody: '{no es json' });
	});

	it('schemaVersion 2 → 400 con el mensaje de actualizar el CLI (T43)', async () => {
		const json = await expectRejected(400, 'invalid_payload', payload({ schemaVersion: 2 }));
		expect(json.message).toBe(
			'Versión de envío no soportada. Actualiza .github/avances.mjs con la última de templates/avances.mjs.'
		);
	});

	it('escenario 15: Content-Length > 1 MB → 413 antes de revisar el token', async () => {
		const limit = vi.fn();
		await expectRejected(413, 'payload_too_large', payload(), {
			token: null,
			headers: { 'content-length': '2000000' },
			rateLimiter: { limit }
		});
		expect(limit).not.toHaveBeenCalled();
	});

	it('escenario 15: más de 1 MB leído con token válido y sin Content-Length → 413', async () => {
		const big = JSON.stringify(payload({ branch: 'x'.repeat(1_100_000) }));
		const stream = new ReadableStream<Uint8Array>({
			start(controller) {
				controller.enqueue(new TextEncoder().encode(big));
				controller.close();
			}
		});
		await expectRejected(413, 'payload_too_large', null, { rawBody: stream });
	});

	it('escenario 17: límites del envío (500 specs, 10 000 tareas, items incoherentes)', async () => {
		const many = Array.from({ length: 501 }, (_, i) => spec(`s${i}`, 0, 0, false));
		const json = await expectRejected(400, 'invalid_payload', payload({ specs: many }));
		expect(json.detail).toEqual([
			{ path: 'specs', message: 'debe tener como máximo 500 elementos' }
		]);
		await expectRejected(
			400,
			'invalid_payload',
			payload({
				specs: [{ ...spec('003-carrito', 0, 0, false), tasks: { total: 10_001, done: 0 } }]
			})
		);
		await expectRejected(
			400,
			'invalid_payload',
			payload({ specs: [{ ...spec('003-carrito', 3, 1), items: items(2, 1) }] })
		);
		await expectRejected(
			400,
			'invalid_payload',
			payload({ specs: [{ ...spec('003-carrito', 3, 1), items: items(3, 2) }] })
		);
	});
});

describe('eventos', () => {
	it('escenario 7: 10 → 12 tasks_added; 12 → 8 tasks_removed', async () => {
		await send(payload({ specs: [spec('003-carrito', 10, 4)] }));
		const base = (await eventsOf()).length;
		const { json } = await send(noConfig({ specs: [spec('003-carrito', 12, 4)] }));
		expect(json.events).toBe(1);
		await send(noConfig({ specs: [spec('003-carrito', 8, 4)] }));
		expect((await eventsOf()).slice(base)).toEqual([
			{
				type: 'tasks_added',
				spec_id: '003-carrito',
				stage_name: null,
				detail_json: '{"from":10,"to":12}'
			},
			{
				type: 'tasks_removed',
				spec_id: '003-carrito',
				stage_name: null,
				detail_json: '{"from":12,"to":8}'
			}
		]);
	});

	it('escenario 8: planned (0 tareas) o nunca recibido → 15 tareas: solo status_changed (T22)', async () => {
		const planned = {
			...spec('003-carrito', 0, 0),
			files: { spec: true, plan: true, tasks: false }
		};
		await send(payload({ specs: [planned] }));
		expect((await stateOf('003-carrito'))?.status).toBe('planned');
		await send(noConfig({ specs: [spec('003-carrito', 15, 0), spec('001-setup', 15, 3, false)] }));
		expect((await eventsOf()).map((e) => [e.type, e.spec_id, e.detail_json])).toEqual([
			['status_changed', '003-carrito', '{"from":"not_started","to":"planned"}'],
			['status_changed', '003-carrito', '{"from":"planned","to":"in_progress"}'],
			['status_changed', '001-setup', '{"from":"not_started","to":"in_progress"}']
		]);
	});

	it('escenario 9: fecha X → Y y X → sin fecha registran date_changed; sin fecha → X no (T42)', async () => {
		const etapas = (base?: string, venta?: string) => [
			{
				...configOf().etapas[0],
				...(base ? { fecha_estimada: base } : { fecha_estimada: undefined })
			},
			{ ...configOf().etapas[1], ...(venta ? { fecha_estimada: venta } : {}) }
		];
		await send(payload({ specs: [], config: configOf({ etapas: etapas('2026-12-20') }) }));
		await send(
			payload({ specs: [], config: configOf({ etapas: etapas('2027-01-10', '2027-02-01') }) })
		);
		await send(
			payload({ specs: [], config: configOf({ etapas: etapas(undefined, '2027-02-01') }) })
		);
		expect(await eventsOf()).toEqual([
			{
				type: 'date_changed',
				spec_id: null,
				stage_name: 'Base',
				detail_json: '{"from":"2026-12-20","to":"2027-01-10"}'
			},
			{
				type: 'date_changed',
				spec_id: null,
				stage_name: 'Base',
				detail_json: '{"from":"2027-01-10","to":null}'
			}
		]);
	});

	it('mismo commit dos veces: otro snapshot, mismo estado y sin eventos nuevos', async () => {
		await send(payload());
		const before = await eventsOf();
		const { json } = await send(payload());
		expect(json.events).toBe(0);
		expect(await eventsOf()).toEqual(before);
		expect((await countIngestRows(d1.db)).snapshots).toBe(2);
	});
});

describe('principio III y texto de tareas', () => {
	it('escenario 10: el texto de specs técnicos o con detalle: false se descarta del estado y del historial', async () => {
		await send(
			payload({
				specs: [
					{
						...spec('001-setup', 1, 0),
						items: [{ text: 'Secreto técnico', done: false, phase: null }]
					},
					{
						...spec('002-catalogo', 1, 1),
						items: [{ text: 'Secreto oculto', done: true, phase: null }]
					}
				]
			})
		);
		expect((await stateOf('001-setup'))?.items_json).toBeNull();
		expect((await stateOf('002-catalogo'))?.items_json).toBeNull();
		const [snapshot] = await rows<{ payload_json: string }>('SELECT payload_json FROM snapshots');
		expect(snapshot.payload_json).not.toMatch(/Secreto/);
	});

	it('el portal vuelve a limpiar los textos (FR-025)', async () => {
		await send(
			payload({
				specs: [
					{
						...spec('003-carrito', 1, 0),
						items: [{ text: 'T010 [P] Create endpoint in src/x.ts', done: false, phase: ' Fase ' }]
					}
				]
			})
		);
		expect(JSON.parse((await stateOf('003-carrito')).items_json!)).toEqual([
			{ text: 'Create endpoint', done: false, phase: 'Fase' }
		]);
	});

	it('una tarea real de 1050 caracteres llega recortada por el CLI y se guarda con 500', async () => {
		const tasksMd = readFileSync(
			new URL('../../../../../../packages/core/src/fixtures/spec-kit-tasks.md', import.meta.url),
			'utf8'
		);
		const reading = readSpec({ id: '003-carrito', specMd: '#', tasksMd });
		await send(
			payload({
				specs: [
					{ id: reading.id, files: reading.files, tasks: reading.tasks, items: reading.items }
				]
			})
		);
		const saved = JSON.parse((await stateOf('003-carrito')).items_json!) as { text: string }[];
		const longest = Math.max(...saved.map((i) => i.text.length));
		expect(longest).toBe(500);
		expect(saved.filter((i) => i.text.length === 500)).toHaveLength(2);
	});
});

describe('token, límite y estado del proyecto', () => {
	it('escenario 11: el limitador dice que no → 429, con el id del token como clave', async () => {
		const limit = vi.fn(() => Promise.resolve({ success: false }));
		await expectRejected(429, 'rate_limited', payload(), { rateLimiter: { limit } });
		expect(limit).toHaveBeenCalledWith({ key: fx.demo.tokenId });
	});

	it('escenario 12: un envío aceptado actualiza last_used_at del token', async () => {
		const now = Date.parse('2026-12-20T10:00:00Z');
		await send(payload(), { now });
		const tokens = (await countIngestRows(d1.db)).tokens;
		expect(tokens.find((t) => t.id === fx.demo.tokenId)?.lastUsedAt?.getTime()).toBe(now);
		expect(tokens.find((t) => t.id === fx.otro.tokenId)?.lastUsedAt).toBeNull();
	});

	it('escenario 13: terminado cierra con la fecha del envío; activo reabre y borra el cierre (T41)', async () => {
		await send(payload());
		const closeAt = Date.parse('2026-12-21T10:00:00Z');
		await send(payload({ config: configOf({ estado: 'terminado' }) }), { now: closeAt });
		expect(await projectRow()).toMatchObject({ status: 'finished', closed_at: closeAt });
		// Repetir terminado no cambia la fecha de cierre.
		await send(payload({ config: configOf({ estado: 'terminado' }) }));
		expect((await projectRow()).closed_at).toBe(closeAt);
		await send(payload({ config: configOf({ estado: 'activo' }) }));
		expect(await projectRow()).toMatchObject({ status: 'active', closed_at: null });
	});

	it('escenario 14: un cierre de admin no se deshace con una config que sigue diciendo activo', async () => {
		await send(payload());
		await d1.db
			.prepare("UPDATE projects SET status = 'finished', closed_at = 123 WHERE id = ?")
			.bind(fx.demo.projectId)
			.run();
		const etapas = configOf().etapas.map((e) => ({ ...e, fecha_estimada: '2027-03-01' }));
		await send(payload({ config: configOf({ etapas }) }));
		expect(await projectRow()).toMatchObject({ status: 'finished', closed_at: 123 });
		// Un proyecto terminado sigue aceptando specs.
		const { response } = await send(noConfig({ specs: [spec('003-carrito', 10, 10)] }));
		expect(response.status).toBe(200);
		expect((await stateOf('003-carrito'))?.status).toBe('done');
	});

	it('la primera config con activo reabre un proyecto cerrado sin config (caso límite aceptado)', async () => {
		await d1.db
			.prepare("UPDATE projects SET status = 'finished', closed_at = 123 WHERE id = ?")
			.bind(fx.demo.projectId)
			.run();
		await send(payload());
		expect(await projectRow()).toMatchObject({ status: 'active', closed_at: null });
	});
});

describe('escenario 19: falla de la base al guardar', () => {
	it('responde 500 internal_error en JSON y no guarda nada', async () => {
		const failing = new Proxy(d1.db, {
			get(target, prop) {
				if (prop === 'batch') return () => Promise.reject(new Error('D1 caída'));
				const value = Reflect.get(target, prop) as unknown;
				return typeof value === 'function'
					? (value as (...a: unknown[]) => unknown).bind(target)
					: value;
			}
		});
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		const json = await expectRejected(500, 'internal_error', payload(), { db: failing });
		expect(json.message).toBe('Error interno del portal. Vuelve a intentar el envío.');
		expect(spy).toHaveBeenCalledWith('ingest: error interno', 'Error: D1 caída');
		spy.mockRestore();
	});

	it('registra el error con describeError, sin params ni datos del envío', async () => {
		await d1.db.exec(
			"CREATE TRIGGER falla_ingest BEFORE INSERT ON snapshots BEGIN SELECT RAISE(ABORT, 'falla provocada cliente@example.com 654321'); END"
		);
		const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			const json = await expectRejected(
				500,
				'internal_error',
				payload({ branch: 'rama-muy-privada' })
			);
			expect(json.message).toBe('Error interno del portal. Vuelve a intentar el envío.');
			expect(spy).toHaveBeenCalledTimes(1);
			const [prefix, detail] = spy.mock.calls[0] as [string, unknown];
			expect(prefix).toBe('ingest: error interno');
			expect(typeof detail).toBe('string');
			expect(detail).not.toMatch(/params:|rama-muy-privada|cliente@example\.com|654321/);
		} finally {
			spy.mockRestore();
			await d1.db.exec('DROP TRIGGER falla_ingest');
		}
	});
});
