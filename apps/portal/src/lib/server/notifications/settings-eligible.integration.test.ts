// Pruebas de integración con D1 para settings.ts y eligible.ts (T004).
import { avancesConfigSchema } from '@avances/core';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { resetAdminTables } from '#lib/server/admin/test-fixtures.js';
import { getDb } from '#lib/server/db/index.js';
import {
	notificationGlobalOptouts,
	notificationOptouts,
	projectMembers,
	projects
} from '#lib/server/db/schema.js';
import { setSpecState } from '#lib/server/project-view-fixtures.js';
import {
	addMember,
	insertClient,
	insertProject,
	insertUser
} from '#lib/server/testing/access-fixtures.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { isRecipientEligible, listEligibleRecipients } from './eligible.js';
import { disableNotifications, enableNotifications, loadNotificationSettings } from './settings.js';

const SAMPLE_CONFIG = avancesConfigSchema.parse({
	proyecto: 'tienda',
	etapas: [
		{
			nombre: 'Base',
			fecha_estimada: '2027-01-15',
			specs: [
				{ id: '001-base', titulo: 'Base del sitio' },
				{ id: '002-catalogo', titulo: 'Catálogo' }
			]
		}
	]
});

describe('notifications · settings.ts y eligible.ts (D1)', () => {
	let d1: TestD1;

	beforeAll(async () => {
		d1 = await createTestD1();
	});

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await resetAdminTables(d1.db);
	});

	it('sin fila se carga apagado y sin línea base', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});

		await expect(loadNotificationSettings(db, project.id)).resolves.toEqual({
			enabled: false,
			changedAt: null,
			changedBy: null,
			baseline: null,
			baselineStatus: null,
			baselineDay: null,
			baselineSkip: [],
			baselineAt: null
		});
	});

	it('encender sin config deja la línea base vacía', async () => {
		const db = getDb(d1.db);
		const admin = await insertUser(d1.db, { email: 'admin@example.com', isAdmin: true });
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});
		const at = new Date('2026-12-20T18:00:00.000Z');

		const saved = await enableNotifications(db, project.id, { changedBy: admin.id, now: at });
		expect(saved).toEqual({
			enabled: true,
			changedAt: at,
			changedBy: admin.id,
			baseline: null,
			baselineStatus: null,
			baselineDay: null,
			baselineSkip: [],
			baselineAt: null
		});
		await expect(loadNotificationSettings(db, project.id)).resolves.toEqual(saved);
	});

	it('encender fija la línea base con el estado vivo, apagar la conserva y volver a encender la actualiza', async () => {
		const db = getDb(d1.db);
		const admin = await insertUser(d1.db, { email: 'admin@example.com', isAdmin: true });
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});

		const t1 = new Date('2026-12-15T18:00:00.000Z');
		await db
			.update(projects)
			.set({ configJson: JSON.stringify(SAMPLE_CONFIG), configReceivedAt: t1 })
			.where(eq(projects.id, project.id));
		await setSpecState(d1.db, project.id, {
			specId: '001-base',
			status: 'in_progress',
			total: 10,
			done: 4,
			updatedAt: t1
		});

		const first = await enableNotifications(db, project.id, { changedBy: admin.id, now: t1 });
		expect(first.enabled).toBe(true);
		expect(first.baselineDay).toBe('2026-12-15');
		expect(first.baselineStatus).toBe('active');
		expect(first.baselineAt).toEqual(t1);
		expect(first.baseline).toEqual({
			stages: [
				{
					name: 'Base',
					date: '2027-01-15',
					parts: [
						{ id: '001-base', title: 'Base del sitio', status: 'in_progress', total: 10, done: 4 },
						{ id: '002-catalogo', title: 'Catálogo', status: 'not_started', total: 0, done: 0 }
					]
				}
			]
		});

		const t2 = new Date('2026-12-16T18:00:00.000Z');
		await disableNotifications(db, project.id, { changedBy: admin.id, now: t2 });
		const disabled = await loadNotificationSettings(db, project.id);
		expect(disabled.enabled).toBe(false);
		expect(disabled.changedAt).toEqual(t2);
		expect(disabled.baseline).toEqual(first.baseline);
		expect(disabled.baselineDay).toBe('2026-12-15');

		const t3 = new Date('2026-12-18T18:00:00.000Z');
		await setSpecState(d1.db, project.id, {
			specId: '001-base',
			status: 'done',
			total: 10,
			done: 10,
			updatedAt: t3
		});
		const reenabled = await enableNotifications(db, project.id, { changedBy: admin.id, now: t3 });
		expect(reenabled.enabled).toBe(true);
		expect(reenabled.baselineDay).toBe('2026-12-18');
		expect(reenabled.baselineAt).toEqual(t3);
		expect(reenabled.baseline?.stages[0]?.parts[0]).toEqual({
			id: '001-base',
			title: 'Base del sitio',
			status: 'done',
			total: 10,
			done: 10
		});
	});

	it('T2-4: encender cuando ya está encendido no cambia nada ni reinicia la línea base', async () => {
		const db = getDb(d1.db);
		const admin1 = await insertUser(d1.db, { email: 'admin1@example.com', isAdmin: true });
		const admin2 = await insertUser(d1.db, { email: 'admin2@example.com', isAdmin: true });
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});

		const t1 = new Date('2026-12-18T18:00:00.000Z');
		await db
			.update(projects)
			.set({ configJson: JSON.stringify(SAMPLE_CONFIG), configReceivedAt: t1 })
			.where(eq(projects.id, project.id));
		await setSpecState(d1.db, project.id, {
			specId: '001-base',
			status: 'in_progress',
			total: 10,
			done: 4,
			updatedAt: t1
		});

		const first = await enableNotifications(db, project.id, { changedBy: admin1.id, now: t1 });

		// Avanza una parte y llega una segunda llamada de encendido mientras sigue encendido.
		const t2 = new Date('2026-12-19T18:00:00.000Z');
		await setSpecState(d1.db, project.id, {
			specId: '001-base',
			status: 'done',
			total: 10,
			done: 10,
			updatedAt: t2
		});

		const second = await enableNotifications(db, project.id, { changedBy: admin2.id, now: t2 });
		expect(second).toEqual(first);
		await expect(loadNotificationSettings(db, project.id)).resolves.toEqual(first);
	});

	it('eligible filtra personas quitadas, admins no invitados, baja de proyecto y baja de todo', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});
		const otherProject = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'otro',
			name: 'Otro'
		});

		const ana = await insertUser(d1.db, { email: 'ana@example.com' });
		const luis = await insertUser(d1.db, { email: 'luis@example.com' });
		const sofia = await insertUser(d1.db, { email: 'sofia@example.com' });
		const adminInvited = await insertUser(d1.db, {
			email: 'admin-inv@example.com',
			isAdmin: true
		});
		const adminOutside = await insertUser(d1.db, {
			email: 'admin-fuera@example.com',
			isAdmin: true
		});

		for (const u of [ana, luis, sofia, adminInvited]) {
			await addMember(d1.db, project.id, u.id);
		}
		await addMember(d1.db, otherProject.id, luis.id);

		const at = new Date('2026-12-18T12:00:00.000Z');
		// Luis se da de baja solo de `tienda` (sigue elegible en `otro`).
		await db.insert(notificationOptouts).values({
			userId: luis.id,
			projectId: project.id,
			source: 'link',
			createdAt: at
		});
		// Sofía se da de baja de todo.
		await db.insert(notificationGlobalOptouts).values({
			userId: sofia.id,
			source: 'portal',
			createdAt: at
		});

		const eligibleTienda = await listEligibleRecipients(db, project.id);
		expect(eligibleTienda.map((r) => r.email).sort()).toEqual([
			'admin-inv@example.com',
			'ana@example.com'
		]);

		expect(await isRecipientEligible(db, project.id, adminOutside.id)).toBeNull();
		expect(await isRecipientEligible(db, project.id, luis.id)).toBeNull();
		expect(await isRecipientEligible(db, project.id, sofia.id)).toBeNull();
		expect(await isRecipientEligible(db, otherProject.id, luis.id)).toEqual({
			userId: luis.id,
			email: 'luis@example.com'
		});

		// Quitar a Ana del proyecto la saca de inmediato.
		await db
			.delete(projectMembers)
			.where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.userId, ana.id)));
		expect(await isRecipientEligible(db, project.id, ana.id)).toBeNull();
		const afterRemove = await listEligibleRecipients(db, project.id);
		expect(afterRemove.map((r) => r.email)).toEqual(['admin-inv@example.com']);
	});
});
