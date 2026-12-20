// Pruebas de integración de tokens y reinicio de specs (US4, US6, US8).
import { hashIngestToken } from '@avances/core';
import { events, ingestTokens, snapshots, specStates } from '#lib/server/db/schema.js';
import { handleIngest } from '#lib/server/ingest/service.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { createMailbox, type Mailbox } from '#lib/server/testing/mailbox.js';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createClient } from './clients.js';
import { createProject } from './projects.js';
import { resetSpec } from './specs.js';
import { adminDeps, resetAdminTables } from './test-fixtures.js';
import { createToken, listTokens, revokeToken } from './tokens.js';

let d1: TestD1;
let mailbox: Mailbox;

beforeAll(async () => {
	d1 = await createTestD1();
	mailbox = createMailbox();
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

beforeEach(async () => {
	await resetAdminTables(d1.db);
	mailbox.clear();
});

function ingestPayload(project: string) {
	return {
		schemaVersion: 1,
		project,
		branch: 'main',
		commit: 'abc1234',
		baseCommit: null,
		sentAt: '2026-12-10T12:00:00Z',
		full: true,
		config: {
			proyecto: project,
			etapas: [{ nombre: 'Base', specs: [{ id: '001-setup', titulo: 'Base' }] }]
		},
		specs: [
			{
				id: '001-setup',
				files: { spec: true, plan: true, tasks: true },
				tasks: { total: 4, done: 2 },
				items: [
					{ text: 'Uno', done: true, phase: null },
					{ text: 'Dos', done: true, phase: null },
					{ text: 'Tres', done: false, phase: null },
					{ text: 'Cuatro', done: false, phase: null }
				]
			}
		]
	};
}

describe('tokens de ingesta (US4)', () => {
	it('guarda solo el hash SHA-256 y prefijo de 6, y cuenta otherActive por proyecto (US4.1, US4.6)', async () => {
		const deps = adminDeps(d1, mailbox);
		await createClient(deps, { slug: 'ejemplo', name: 'Ejemplo' });
		await createProject(deps, { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' });
		await createProject(deps, { clientSlug: 'ejemplo', slug: 'otro', name: 'Otro' });

		const t1 = await createToken(deps, 'tienda');
		expect(t1.token).toMatch(/^avn_/);
		expect(t1.prefix).toBe(t1.token.slice(0, 6));
		expect(t1.otherActive).toBe(0);

		const [row] = await deps.db.select().from(ingestTokens).where(eq(ingestTokens.id, t1.id));
		expect(row?.tokenHash).toBe(await hashIngestToken(t1.token));
		expect(row?.tokenHash).not.toBe(t1.token);
		expect(row?.prefix).toBe(t1.prefix);

		// Token de otro proyecto no cuenta en otherActive de tienda.
		await createToken(deps, 'otro');

		const t2 = await createToken(deps, 'tienda');
		expect(t2.otherActive).toBe(1);
	});

	it('el token nuevo sirve en handleIngest, revocarlo da 401 con datos intactos y otro proyecto da 403 (US4.2, US4.3, US4.4)', async () => {
		const deps = adminDeps(d1, mailbox);
		await createClient(deps, { slug: 'ejemplo', name: 'Ejemplo' });
		await createProject(deps, { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' });
		await createProject(deps, { clientSlug: 'ejemplo', slug: 'ajeno', name: 'Ajeno' });

		const created = await createToken(deps, 'tienda');
		const allowAll = { limit: () => Promise.resolve({ success: true }) };

		const okRes = await handleIngest({
			db: deps.db,
			rateLimiter: allowAll,
			request: new Request('http://portal.test/api/ingest', {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					authorization: `Bearer ${created.token}`
				},
				body: JSON.stringify(ingestPayload('tienda'))
			}),
			now: Date.parse('2026-12-10T12:05:00Z')
		});
		expect(okRes.status).toBe(200);

		// Token de tienda intentando escribir en ajeno → 403 project_mismatch.
		const mismatchRes = await handleIngest({
			db: deps.db,
			rateLimiter: allowAll,
			request: new Request('http://portal.test/api/ingest', {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					authorization: `Bearer ${created.token}`
				},
				body: JSON.stringify(ingestPayload('ajeno'))
			}),
			now: Date.parse('2026-12-10T12:06:00Z')
		});
		expect(mismatchRes.status).toBe(403);
		expect(await mismatchRes.json()).toMatchObject({ error: 'project_mismatch' });

		// Revocar → siguiente envío da 401 y el avance previo se conserva.
		await revokeToken(deps, created.id);
		const unauthRes = await handleIngest({
			db: deps.db,
			rateLimiter: allowAll,
			request: new Request('http://portal.test/api/ingest', {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					authorization: `Bearer ${created.token}`
				},
				body: JSON.stringify(ingestPayload('tienda'))
			}),
			now: Date.parse('2026-12-10T12:07:00Z')
		});
		expect(unauthRes.status).toBe(401);

		const states = await deps.db.select().from(specStates);
		expect(states).toHaveLength(1);
		expect(states[0]?.tasksDone).toBe(2);
	});

	it('revocar dos veces conserva el primer revokedAt y un id inexistente lanza token_not_found (US4.5)', async () => {
		const t1 = new Date('2026-12-10T12:00:00Z');
		const t2 = new Date('2026-12-10T13:00:00Z');
		let current = t1;
		const deps = adminDeps(d1, mailbox, () => current);
		await createClient(deps, { slug: 'ejemplo', name: 'Ejemplo' });
		await createProject(deps, { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' });

		const created = await createToken(deps, 'tienda');
		const first = await revokeToken(deps, created.id);
		expect(first.changed).toBe(true);
		expect(first.token.revokedAt).toEqual(t1);

		current = t2;
		const second = await revokeToken(deps, created.id);
		expect(second.changed).toBe(false);
		expect(second.token.revokedAt).toEqual(t1);

		await expect(revokeToken(deps, 'no-existe')).rejects.toMatchObject({
			code: 'token_not_found'
		});
	});

	it('listTokens ordena del más nuevo al más viejo y nunca incluye el token ni su hash (US8.3, US8.4)', async () => {
		let current = new Date('2026-12-10T10:00:00Z');
		const deps = adminDeps(d1, mailbox, () => current);
		await createClient(deps, { slug: 'ejemplo', name: 'Ejemplo' });
		await createProject(deps, { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' });

		const oldTok = await createToken(deps, 'tienda');
		await revokeToken(deps, oldTok.id);
		current = new Date('2026-12-10T11:00:00Z');
		const newTok = await createToken(deps, 'tienda');

		const list = await listTokens(deps, 'tienda');
		expect(list.map((t) => t.id)).toEqual([newTok.id, oldTok.id]);
		expect(list[0]?.revokedAt).toBeNull();
		expect(list[1]?.revokedAt).toEqual(new Date('2026-12-10T10:00:00Z'));

		const serialized = JSON.stringify(list);
		expect(serialized).not.toContain(oldTok.token);
		expect(serialized).not.toContain(newTok.token);
		expect(serialized).not.toContain(await hashIngestToken(oldTok.token));
		expect(serialized).not.toContain(await hashIngestToken(newTok.token));

		await expect(listTokens(deps, 'no-existe')).rejects.toMatchObject({
			code: 'project_not_found'
		});
	});
});

describe('resetSpec (US6)', () => {
	it('borra la fila de spec_states conservando snapshots y events, y rechaza inexistentes (US6.1-US6.3)', async () => {
		const deps = adminDeps(d1, mailbox);
		await createClient(deps, { slug: 'ejemplo', name: 'Ejemplo' });
		await createProject(deps, { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' });
		const { token } = await createToken(deps, 'tienda');

		const res = await handleIngest({
			db: deps.db,
			rateLimiter: { limit: () => Promise.resolve({ success: true }) },
			request: new Request('http://portal.test/api/ingest', {
				method: 'POST',
				headers: {
					'content-type': 'application/json',
					authorization: `Bearer ${token}`
				},
				body: JSON.stringify(ingestPayload('tienda'))
			}),
			now: Date.parse('2026-12-10T12:05:00Z')
		});
		expect(res.status).toBe(200);

		const snapshotsBefore = await deps.db.select().from(snapshots);
		const eventsBefore = await deps.db.select().from(events);
		expect(snapshotsBefore.length).toBeGreaterThan(0);
		expect(eventsBefore.length).toBeGreaterThan(0);

		await resetSpec(deps, 'tienda', '001-setup');

		expect(await deps.db.select().from(specStates)).toHaveLength(0);
		expect(await deps.db.select().from(snapshots)).toHaveLength(snapshotsBefore.length);
		expect(await deps.db.select().from(events)).toHaveLength(eventsBefore.length);

		await expect(resetSpec(deps, 'tienda', '001-setup')).rejects.toMatchObject({
			code: 'spec_state_not_found'
		});
		await expect(resetSpec(deps, 'no-existe', '001-setup')).rejects.toMatchObject({
			code: 'project_not_found'
		});
	});
});
