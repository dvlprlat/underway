// Pruebas de integración con D1 para el paso A de `runProgressEmails` (T006).
import { avancesConfigSchema, parseProgressDigest, type DayState } from '@avances/core';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSpec } from '#lib/server/admin/specs.js';
import { resetAdminTables } from '#lib/server/admin/test-fixtures.js';
import { readBrand } from '#lib/server/brand.js';
import { getDb, type Db } from '#lib/server/db/index.js';
import {
	notificationDeliveries,
	notificationOptouts,
	notificationRuns,
	projectDays,
	projectNotifications,
	projects,
	specStates
} from '#lib/server/db/schema.js';
import { createSendEmail, type OutgoingEmail } from '#lib/server/email/send.js';
import { recordProjectDay } from '#lib/server/history/record.js';
import { setSpecState } from '#lib/server/project-view-fixtures.js';
import { loadSummary } from '#lib/server/report.js';
import {
	addMember,
	insertClient,
	insertProject,
	insertUser,
	TEST_ORIGIN,
	TEST_SECRET
} from '#lib/server/testing/access-fixtures.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import { makeTestPng } from '#lib/server/testing/png.js';
import {
	createProgressEmailRenderer,
	runProgressEmails,
	type RenderProgressEmailFn,
	type RenderProgressEmailInput
} from './run.js';
import { enableNotifications, loadNotificationSettings } from './settings.js';
import { verifyUnsubscribeToken } from './token.js';

const TWO_SPECS_CONFIG = avancesConfigSchema.parse({
	proyecto: 'tienda',
	etapas: [
		{
			nombre: 'Base',
			specs: [
				{ id: '001-base', titulo: 'Base del sitio' },
				{ id: '002-catalogo', titulo: 'Catálogo' }
			]
		}
	]
});

async function putProjectDay(db: Db, projectId: string, day: string, state: DayState, at: Date) {
	await db
		.insert(projectDays)
		.values({
			projectId,
			day,
			stagesJson: JSON.stringify(state),
			recordedAt: at
		})
		.onConflictDoUpdate({
			target: [projectDays.projectId, projectDays.day],
			set: { stagesJson: JSON.stringify(state), recordedAt: at }
		});
}

describe('notifications/run.ts · Paso A (decidir, D1)', () => {
	let d1: TestD1;

	beforeAll(async () => {
		d1 = await createTestD1();
	});

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await resetAdminTables(d1.db);
	});

	it('antes de las 8:00 de México no decide ni escribe nada', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});
		await enableNotifications(db, project.id, { now: new Date('2026-12-18T18:00:00Z') });
		await putProjectDay(
			db,
			project.id,
			'2026-12-19',
			{
				stages: [
					{
						name: 'Base',
						date: null,
						parts: [{ id: '001-base', title: 'Base', status: 'done', total: 5, done: 5 }]
					}
				]
			},
			new Date('2026-12-19T18:00:00Z')
		);

		// 7:59 en México (UTC-6) = 13:59Z
		const res = await runProgressEmails({ db }, new Date('2026-12-20T13:59:00Z'));
		expect(res).toEqual({ decided: 0, sent: 0, failed: 0, skipped: 0 });
		expect(await db.select().from(notificationRuns)).toHaveLength(0);
	});

	it('dos corridas seguidas y dos en paralelo dejan una sola fila de run y entregas una sola vez', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});
		const ana = await insertUser(d1.db, { email: 'ana@example.com' });
		const luis = await insertUser(d1.db, { email: 'luis@example.com' });
		await addMember(d1.db, project.id, ana.id);
		await addMember(d1.db, project.id, luis.id);

		const day1At = new Date('2026-12-18T18:00:00Z');
		await db
			.update(projects)
			.set({ configJson: JSON.stringify(TWO_SPECS_CONFIG), configReceivedAt: day1At })
			.where(eq(projects.id, project.id));
		await setSpecState(d1.db, project.id, {
			specId: '001-base',
			status: 'in_progress',
			total: 10,
			done: 9,
			updatedAt: day1At
		});
		await setSpecState(d1.db, project.id, {
			specId: '002-catalogo',
			status: 'in_progress',
			total: 10,
			done: 1,
			updatedAt: day1At
		});
		await enableNotifications(db, project.id, { now: day1At });

		// El día 19 termina 001-base.
		const day2At = new Date('2026-12-19T20:00:00Z');
		await setSpecState(d1.db, project.id, {
			specId: '001-base',
			status: 'done',
			total: 10,
			done: 10,
			updatedAt: day2At
		});
		await recordProjectDay(db, project.id, day2At, () => day2At);

		// Dos corridas en paralelo el 20 a las 8:00 de México (14:00Z).
		const runAt = new Date('2026-12-20T14:00:00Z');
		const [r1, r2] = await Promise.all([
			runProgressEmails({ db }, runAt),
			runProgressEmails({ db }, runAt)
		]);
		expect(r1.decided + r2.decided).toBe(1);

		// Una tercera corrida seguida tampoco duplica.
		const r3 = await runProgressEmails({ db }, new Date('2026-12-20T15:00:00Z'));
		expect(r3.decided).toBe(0);

		const runs = await db.select().from(notificationRuns);
		expect(runs).toHaveLength(1);
		expect(runs[0]?.day).toBe('2026-12-20');
		expect(runs[0]?.comparedDay).toBe('2026-12-19');
		expect(runs[0]?.baselineDay).toBe('2026-12-18');
		const digest = runs[0]?.digestJson ? parseProgressDigest(runs[0].digestJson) : null;
		expect(digest?.headline).toBe('parts_finished');
		expect(digest?.finishedParts.map((p) => p.id)).toEqual(['001-base']);

		const deliveries = await db.select().from(notificationDeliveries);
		expect(deliveries).toHaveLength(2);
		expect(deliveries.every((d) => d.status === 'pending' && d.attempts === 0)).toBe(true);

		// La línea base se movió al estado del día 19.
		const settings = await loadNotificationSettings(db, project.id);
		expect(settings.baselineDay).toBe('2026-12-19');
		expect(settings.baseline?.stages[0]?.parts[0]?.status).toBe('done');
	});

	it('línea base vacía y primera carga de 33 partes terminadas llenan la línea base sin correo (SC-005)', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'grande',
			name: 'Grande'
		});
		const ana = await insertUser(d1.db, { email: 'ana@example.com' });
		await addMember(d1.db, project.id, ana.id);

		// Encendido antes de la primera carga: baseline vacía.
		await enableNotifications(db, project.id, { now: new Date('2026-12-18T18:00:00Z') });
		expect((await loadNotificationSettings(db, project.id)).baseline).toBeNull();

		// Primera corrida sin project_days todavía: no escribe notification_runs.
		const beforeLoad = await runProgressEmails({ db }, new Date('2026-12-19T14:00:00Z'));
		expect(beforeLoad.decided).toBe(0);
		expect(await db.select().from(notificationRuns)).toHaveLength(0);

		// Primera carga con 33 partes ya terminadas el día 19.
		const parts33 = Array.from({ length: 33 }, (_, i) => ({
			id: `${String(i + 1).padStart(3, '0')}-parte`,
			title: `Parte ${i + 1}`,
			status: 'done' as const,
			total: 5,
			done: 5
		}));
		await putProjectDay(
			db,
			project.id,
			'2026-12-19',
			{ stages: [{ name: 'Todo', date: null, parts: parts33 }] },
			new Date('2026-12-19T20:00:00Z')
		);

		const res = await runProgressEmails({ db }, new Date('2026-12-20T14:00:00Z'));
		expect(res.decided).toBe(1);
		expect(await db.select().from(notificationDeliveries)).toHaveLength(0);

		const runs = await db.select().from(notificationRuns);
		expect(runs).toHaveLength(1);
		expect(runs[0]?.digestJson).toBeNull();
		expect(runs[0]?.comparedDay).toBe('2026-12-19');
		expect(runs[0]?.baselineDay).toBeNull();

		const settings = await loadNotificationSettings(db, project.id);
		expect(settings.baselineDay).toBe('2026-12-19');
		expect(settings.baseline?.stages[0]?.parts).toHaveLength(33);
	});

	it('un avance de las 7:00 de hoy no entra en la corrida de hoy, sí en la de mañana', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});
		const ana = await insertUser(d1.db, { email: 'ana@example.com' });
		await addMember(d1.db, project.id, ana.id);

		const day18 = new Date('2026-12-18T18:00:00Z');
		await db
			.update(projects)
			.set({ configJson: JSON.stringify(TWO_SPECS_CONFIG), configReceivedAt: day18 })
			.where(eq(projects.id, project.id));
		await setSpecState(d1.db, project.id, {
			specId: '001-base',
			status: 'in_progress',
			total: 10,
			done: 5,
			updatedAt: day18
		});
		await enableNotifications(db, project.id, { now: day18 });
		await recordProjectDay(db, project.id, day18, () => day18);

		// Avance a las 7:00 de México del día 20 (13:00Z) termina 001-base.
		const at7am = new Date('2026-12-20T13:00:00Z');
		await setSpecState(d1.db, project.id, {
			specId: '001-base',
			status: 'done',
			total: 10,
			done: 10,
			updatedAt: at7am
		});
		await recordProjectDay(db, project.id, at7am, () => at7am);

		// Corrida del día 20 a las 8:00 (14:00Z): solo ve hasta el día 19 → sin novedades.
		await runProgressEmails({ db }, new Date('2026-12-20T14:00:00Z'));
		expect(await db.select().from(notificationDeliveries)).toHaveLength(0);

		// Corrida del día 21 a las 8:00 (14:00Z): ve el cierre del día 20 → genera entrega.
		await runProgressEmails({ db }, new Date('2026-12-21T14:00:00Z'));
		const deliveries = await db.select().from(notificationDeliveries);
		expect(deliveries).toHaveLength(1);
		expect(deliveries[0]?.day).toBe('2026-12-21');
	});

	it('proyecto apagado, sin personas o terminado en base y ahora no producen entregas', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
		const ana = await insertUser(d1.db, { email: 'ana@example.com' });
		const day18 = new Date('2026-12-18T18:00:00Z');
		const day19 = new Date('2026-12-19T18:00:00Z');

		// 1. Apagado (sin fila en project_notifications).
		const pOff = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'apagado',
			name: 'Apagado'
		});
		await addMember(d1.db, pOff.id, ana.id);
		await putProjectDay(
			db,
			pOff.id,
			'2026-12-19',
			{
				stages: [
					{
						name: 'Base',
						date: null,
						parts: [{ id: '001-base', title: 'Base', status: 'done', total: 5, done: 5 }]
					}
				]
			},
			day19
		);

		// 2. Sin personas invitadas.
		const pEmpty = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'sin-gente',
			name: 'Sin gente'
		});
		await db
			.update(projects)
			.set({ configJson: JSON.stringify(TWO_SPECS_CONFIG), configReceivedAt: day18 })
			.where(eq(projects.id, pEmpty.id));
		await setSpecState(d1.db, pEmpty.id, {
			specId: '001-base',
			status: 'in_progress',
			total: 5,
			done: 2,
			updatedAt: day18
		});
		await enableNotifications(db, pEmpty.id, { now: day18 });
		await setSpecState(d1.db, pEmpty.id, {
			specId: '001-base',
			status: 'done',
			total: 5,
			done: 5,
			updatedAt: day19
		});
		await recordProjectDay(db, pEmpty.id, day19, () => day19);

		// 3. Terminado en la base y ahora.
		const pFinished = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'terminado',
			name: 'Terminado',
			status: 'finished'
		});
		await addMember(d1.db, pFinished.id, ana.id);
		await db
			.update(projects)
			.set({ configJson: JSON.stringify(TWO_SPECS_CONFIG), configReceivedAt: day18 })
			.where(eq(projects.id, pFinished.id));
		await setSpecState(d1.db, pFinished.id, {
			specId: '001-base',
			status: 'in_progress',
			total: 5,
			done: 4,
			updatedAt: day18
		});
		await enableNotifications(db, pFinished.id, { now: day18 });
		await setSpecState(d1.db, pFinished.id, {
			specId: '001-base',
			status: 'done',
			total: 5,
			done: 5,
			updatedAt: day19
		});
		await recordProjectDay(db, pFinished.id, day19, () => day19);

		await runProgressEmails({ db }, new Date('2026-12-20T14:00:00Z'));

		expect(await db.select().from(notificationDeliveries)).toHaveLength(0);
		const runs = await db.select().from(notificationRuns);
		expect(runs.find((r) => r.projectId === pOff.id)).toBeUndefined();
		expect(runs.find((r) => r.projectId === pFinished.id)?.digestJson).toBeNull();
	});

	it('resetSpec y volver a recibir la parte no genera hito falso ni bajada', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});
		const ana = await insertUser(d1.db, { email: 'ana@example.com' });
		await addMember(d1.db, project.id, ana.id);

		const day18 = new Date('2026-12-18T18:00:00Z');
		await db
			.update(projects)
			.set({ configJson: JSON.stringify(TWO_SPECS_CONFIG), configReceivedAt: day18 })
			.where(eq(projects.id, project.id));
		await setSpecState(d1.db, project.id, {
			specId: '001-base',
			status: 'done',
			total: 10,
			done: 10,
			updatedAt: day18
		});
		await setSpecState(d1.db, project.id, {
			specId: '002-catalogo',
			status: 'in_progress',
			total: 10,
			done: 2,
			updatedAt: day18
		});
		await enableNotifications(db, project.id, { now: day18 });
		await recordProjectDay(db, project.id, day18, () => day18);

		// Día 19: el admin borra 001-base (pasa a not_started 0/0 en project_days).
		const day19 = new Date('2026-12-19T18:00:00Z');
		await resetSpec({ db, now: () => day19 }, 'tienda', '001-base');

		// Corrida del día 20: aunque 001-base bajó de 10/10 a 0/0, está en baseline_skip → sin correo.
		await runProgressEmails({ db }, new Date('2026-12-20T14:00:00Z'));
		expect(await db.select().from(notificationDeliveries)).toHaveLength(0);

		// Día 20 por la tarde: vuelve a llegar 001-base terminada (10/10).
		const day20Pm = new Date('2026-12-20T22:00:00Z');
		await setSpecState(d1.db, project.id, {
			specId: '001-base',
			status: 'done',
			total: 10,
			done: 10,
			updatedAt: day20Pm
		});
		await recordProjectDay(db, project.id, day20Pm, () => day20Pm);

		// Corrida del día 21: sigue en baseline_skip → tampoco anuncia hito falso.
		await runProgressEmails({ db }, new Date('2026-12-21T14:00:00Z'));
		expect(await db.select().from(notificationDeliveries)).toHaveLength(0);
	});

	it('encender a las 7:30 o 9:30 tras un avance del mismo día no produce digest ni anuncia lo previo al día siguiente (P1-1)', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
		const p1 = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda-730',
			name: 'Tienda 730'
		});
		const p2 = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda-930',
			name: 'Tienda 930'
		});
		const ana = await insertUser(d1.db, { email: 'ana@example.com' });
		await addMember(d1.db, p1.id, ana.id);
		await addMember(d1.db, p2.id, ana.id);

		const d19 = new Date('2026-12-19T20:00:00Z');
		for (const p of [p1, p2]) {
			await db
				.update(projects)
				.set({ configJson: JSON.stringify(TWO_SPECS_CONFIG), configReceivedAt: d19 })
				.where(eq(projects.id, p.id));
			await setSpecState(d1.db, p.id, {
				specId: '001-base',
				status: 'in_progress',
				total: 10,
				done: 2,
				updatedAt: d19
			});
			await setSpecState(d1.db, p.id, {
				specId: '002-catalogo',
				status: 'in_progress',
				total: 10,
				done: 0,
				updatedAt: d19
			});
			await recordProjectDay(db, p.id, d19, () => d19);
		}

		// Proyecto 1: 6:00 MX del día 20 termina 001-base; 7:30 MX se encienden los correos.
		const d20At6 = new Date('2026-12-20T12:00:00Z');
		await setSpecState(d1.db, p1.id, {
			specId: '001-base',
			status: 'done',
			total: 10,
			done: 10,
			updatedAt: d20At6
		});
		await recordProjectDay(db, p1.id, d20At6, () => d20At6);
		await enableNotifications(db, p1.id, { now: new Date('2026-12-20T13:30:00Z') });

		// Corrida de las 8:00 MX del día 20: no decide ni manda bajada falsa.
		await runProgressEmails({ db, log: () => {} }, new Date('2026-12-20T14:00:00Z'));
		expect(await db.select().from(notificationRuns)).toHaveLength(0);
		expect(await db.select().from(notificationDeliveries)).toHaveLength(0);

		// Proyecto 2: 9:00 MX avanza 002-catalogo; 9:30 MX se encienden los correos.
		const d20At9 = new Date('2026-12-20T15:00:00Z');
		await setSpecState(d1.db, p2.id, {
			specId: '002-catalogo',
			status: 'in_progress',
			total: 10,
			done: 8,
			updatedAt: d20At9
		});
		await recordProjectDay(db, p2.id, d20At9, () => d20At9);
		await enableNotifications(db, p2.id, { now: new Date('2026-12-20T15:30:00Z') });

		// Corrida de las 10:00 MX del día 20: tampoco decide ninguno de los dos proyectos.
		await runProgressEmails({ db, log: () => {} }, new Date('2026-12-20T16:00:00Z'));
		expect(await db.select().from(notificationRuns)).toHaveLength(0);
		expect(await db.select().from(notificationDeliveries)).toHaveLength(0);

		// En p2 termina 002-catalogo después de encender (15:00 MX del día 20). En p1 no pasa nada más.
		const d20At15 = new Date('2026-12-20T21:00:00Z');
		await setSpecState(d1.db, p2.id, {
			specId: '002-catalogo',
			status: 'done',
			total: 10,
			done: 10,
			updatedAt: d20At15
		});
		await recordProjectDay(db, p2.id, d20At15, () => d20At15);

		// Día 21 a las 8:00 MX: p1 no anuncia 001-base (era previo a encender); p2 solo anuncia 002-catalogo.
		await runProgressEmails({ db, log: () => {} }, new Date('2026-12-21T14:00:00Z'));
		const runs21 = await db.select().from(notificationRuns);
		const r1 = runs21.find((r) => r.projectId === p1.id);
		const r2 = runs21.find((r) => r.projectId === p2.id);
		expect(r1?.digestJson).toBeNull();
		const d2 = r2?.digestJson ? parseProgressDigest(r2.digestJson) : null;
		expect(d2?.headline).toBe('parts_finished');
		expect(d2?.finishedParts.map((part) => part.id)).toEqual(['002-catalogo']);
	});

	it('resetSpec a las 7:00 con correo ese mismo día conserva la marca de skip y no da bajada falsa al día siguiente (P1-2)', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});
		const ana = await insertUser(d1.db, { email: 'ana@example.com' });
		await addMember(d1.db, project.id, ana.id);

		const threeSpecs = avancesConfigSchema.parse({
			proyecto: 'tienda',
			etapas: [
				{
					nombre: 'Base',
					specs: [
						{ id: '001-base', titulo: 'Base del sitio' },
						{ id: '002-catalogo', titulo: 'Catálogo' },
						{ id: '003-pagos', titulo: 'Pagos' }
					]
				}
			]
		});
		const d18 = new Date('2026-12-18T20:00:00Z');
		await db
			.update(projects)
			.set({ configJson: JSON.stringify(threeSpecs), configReceivedAt: d18 })
			.where(eq(projects.id, project.id));
		await setSpecState(d1.db, project.id, {
			specId: '001-base',
			status: 'in_progress',
			total: 10,
			done: 5,
			updatedAt: d18
		});
		await setSpecState(d1.db, project.id, {
			specId: '002-catalogo',
			status: 'in_progress',
			total: 10,
			done: 0,
			updatedAt: d18
		});
		await setSpecState(d1.db, project.id, {
			specId: '003-pagos',
			status: 'in_progress',
			total: 10,
			done: 9,
			updatedAt: d18
		});
		await recordProjectDay(db, project.id, d18, () => d18);
		await enableNotifications(db, project.id, { now: new Date('2026-12-18T21:00:00Z') });

		// Día 19: terminan 001-base y 003-pagos.
		const d19 = new Date('2026-12-19T20:00:00Z');
		await setSpecState(d1.db, project.id, {
			specId: '001-base',
			status: 'done',
			total: 10,
			done: 10,
			updatedAt: d19
		});
		await setSpecState(d1.db, project.id, {
			specId: '003-pagos',
			status: 'done',
			total: 10,
			done: 10,
			updatedAt: d19
		});
		await recordProjectDay(db, project.id, d19, () => d19);

		// Día 20 a las 7:00 MX (13:00Z): quien administra borra el avance de 001-base.
		const d20At7 = new Date('2026-12-20T13:00:00Z');
		await resetSpec(
			{
				db,
				now: () => d20At7,
				recordDay: (dbx, id, at) => recordProjectDay(dbx, id, at, () => at)
			},
			'tienda',
			'001-base'
		);

		// Día 20 a las 8:00 MX: sale correo por 003-pagos y la línea base se mueve al día 19,
		// pero debe conservar el skip del día 20 (posterior al día 19).
		await runProgressEmails({ db, log: () => {} }, new Date('2026-12-20T14:00:00Z'));
		const settingsAfterDay20 = await loadNotificationSettings(db, project.id);
		expect(settingsAfterDay20.baselineDay).toBe('2026-12-19');
		expect(settingsAfterDay20.baselineSkip).toEqual(['001-base']);

		// Día 21 a las 8:00 MX: se compara el día 20 (001-base borrada) contra el día 19;
		// como 001-base sigue en skip, no sale bajada falsa ni parte reabierta.
		await runProgressEmails({ db, log: () => {} }, new Date('2026-12-21T14:00:00Z'));
		const runs = await db.select().from(notificationRuns);
		const run21 = runs.find((r) => r.day === '2026-12-21');
		expect(run21?.digestJson).toBeNull();
	});
});

function stubRender(input: RenderProgressEmailInput): OutgoingEmail {
	return {
		to: input.recipient.email,
		subject: `${input.project.name}: ${input.digest.headline}`,
		text: `Avance ${input.digest.progress.after ?? 0}%`,
		html: `<p>Avance ${input.digest.progress.after ?? 0}%</p>`
	};
}

async function seedProjectWithMilestone(db: Db, rawD1: D1Database, emails: string[]) {
	const client = await insertClient(rawD1, { slug: 'cli', name: 'Cliente' });
	const project = await insertProject(rawD1, {
		clientId: client.id,
		slug: 'tienda',
		name: 'Tienda'
	});
	const users = [];
	for (const email of emails) {
		const u = await insertUser(rawD1, { email });
		await addMember(rawD1, project.id, u.id);
		users.push(u);
	}

	const day18 = new Date('2026-12-18T18:00:00Z');
	await db
		.update(projects)
		.set({ configJson: JSON.stringify(TWO_SPECS_CONFIG), configReceivedAt: day18 })
		.where(eq(projects.id, project.id));
	await setSpecState(rawD1, project.id, {
		specId: '001-base',
		status: 'in_progress',
		total: 10,
		done: 9,
		updatedAt: day18
	});
	await setSpecState(rawD1, project.id, {
		specId: '002-catalogo',
		status: 'in_progress',
		total: 10,
		done: 1,
		updatedAt: day18
	});
	await enableNotifications(db, project.id, { now: day18 });

	const day19 = new Date('2026-12-19T18:00:00Z');
	await setSpecState(rawD1, project.id, {
		specId: '001-base',
		status: 'done',
		total: 10,
		done: 10,
		updatedAt: day19
	});
	await recordProjectDay(db, project.id, day19, () => day19);

	return { project, users };
}

describe('notifications/run.ts · Pasos B y C (enviar, reintentos, limpieza y registros, T007)', () => {
	let d1: TestD1;

	beforeAll(async () => {
		d1 = await createTestD1();
	});

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await resetAdminTables(d1.db);
	});

	it('falla dos veces y sale a la tercera con un solo sent y sent_at', async () => {
		const db = getDb(d1.db);
		const { project, users } = await seedProjectWithMilestone(db, d1.db, ['ana@example.com']);
		const ana = users[0];

		let calls = 0;
		const send = vi.fn(() => {
			calls += 1;
			if (calls <= 2) {
				const err = Object.assign(new Error('fallo temporal para ana@example.com'), {
					code: 'TEMP_FAIL'
				});
				return Promise.reject(err);
			}
			return Promise.resolve();
		});
		const render: RenderProgressEmailFn = stubRender;

		// Intento 1 (8:00 México = 14:00Z): falla.
		const r1 = await runProgressEmails(
			{ db, render, send, log: () => {} },
			new Date('2026-12-20T14:00:00Z')
		);
		expect(r1).toEqual({ decided: 1, sent: 0, failed: 1, skipped: 0 });
		let [row] = await db
			.select()
			.from(notificationDeliveries)
			.where(
				and(
					eq(notificationDeliveries.projectId, project.id),
					eq(notificationDeliveries.userId, ana.id)
				)
			);
		expect(row?.status).toBe('failed');
		expect(row?.attempts).toBe(1);
		expect(row?.lastErrorCode).toBe('TEMP_FAIL');
		expect(row?.sentAt).toBeNull();

		// Intento 2 (9:00 México = 15:00Z): vuelve a fallar.
		const r2 = await runProgressEmails(
			{ db, render, send, log: () => {} },
			new Date('2026-12-20T15:00:00Z')
		);
		expect(r2).toEqual({ decided: 0, sent: 0, failed: 1, skipped: 0 });

		// Intento 3 (10:00 México = 16:00Z): sale.
		const sentTime = new Date('2026-12-20T16:00:00Z');
		const r3 = await runProgressEmails({ db, render, send, log: () => {} }, sentTime);
		expect(r3).toEqual({ decided: 0, sent: 1, failed: 0, skipped: 0 });

		[row] = await db
			.select()
			.from(notificationDeliveries)
			.where(
				and(
					eq(notificationDeliveries.projectId, project.id),
					eq(notificationDeliveries.userId, ana.id)
				)
			);
		expect(row?.status).toBe('sent');
		expect(row?.attempts).toBe(3);
		expect(row?.lastErrorCode).toBeNull();
		expect(row?.sentAt).toEqual(sentTime);

		// Corrida de las 11:00: ya salió, no se reenvía.
		const r4 = await runProgressEmails(
			{ db, render, send, log: () => {} },
			new Date('2026-12-20T17:00:00Z')
		);
		expect(r4).toEqual({ decided: 0, sent: 0, failed: 0, skipped: 0 });
		expect(send).toHaveBeenCalledTimes(3);
	});

	it('después de tres fallos queda failed y no se reintenta una cuarta vez', async () => {
		const db = getDb(d1.db);
		await seedProjectWithMilestone(db, d1.db, ['ana@example.com']);
		const send = vi.fn(() => {
			const err = new Error('SMTP 550 para ana@example.com');
			err.name = 'EmailServiceError';
			return Promise.reject(err);
		});

		await runProgressEmails(
			{ db, render: stubRender, send, log: () => {} },
			new Date('2026-12-20T14:00:00Z')
		);
		await runProgressEmails(
			{ db, render: stubRender, send, log: () => {} },
			new Date('2026-12-20T15:00:00Z')
		);
		await runProgressEmails(
			{ db, render: stubRender, send, log: () => {} },
			new Date('2026-12-20T16:00:00Z')
		);
		const fourth = await runProgressEmails(
			{ db, render: stubRender, send, log: () => {} },
			new Date('2026-12-20T17:00:00Z')
		);

		expect(fourth).toEqual({ decided: 0, sent: 0, failed: 0, skipped: 0 });
		expect(send).toHaveBeenCalledTimes(3);

		const [row] = await db.select().from(notificationDeliveries);
		expect(row?.status).toBe('failed');
		expect(row?.attempts).toBe(3);
		expect(row?.lastErrorCode).toBe('EmailServiceError');
		expect(row?.lastErrorCode).not.toContain('ana@example.com');
		expect(row?.sentAt).toBeNull();
	});

	it('baja entre paso A y paso B marca la entrega como skipped sin enviarla', async () => {
		const db = getDb(d1.db);
		const { project, users } = await seedProjectWithMilestone(db, d1.db, [
			'ana@example.com',
			'luis@example.com'
		]);
		const ana = users[0];

		// Paso A solo (sin render/send): deja las dos entregas pending.
		await runProgressEmails({ db, log: () => {} }, new Date('2026-12-20T14:00:00Z'));

		// Ana se da de baja antes del paso B.
		await db.insert(notificationOptouts).values({
			userId: ana.id,
			projectId: project.id,
			source: 'link',
			createdAt: new Date('2026-12-20T14:05:00Z')
		});

		const sentEmails: OutgoingEmail[] = [];
		const res = await runProgressEmails(
			{
				db,
				render: stubRender,
				send: (msg) => {
					sentEmails.push(msg);
					return Promise.resolve();
				},
				log: () => {}
			},
			new Date('2026-12-20T14:10:00Z')
		);

		expect(res).toEqual({ decided: 0, sent: 1, failed: 0, skipped: 1 });
		expect(sentEmails.map((m) => m.to)).toEqual(['luis@example.com']);

		const rows = await db.select().from(notificationDeliveries);
		expect(rows.find((r) => r.userId === ana.id)?.status).toBe('skipped');
	});

	it('una entrega en sending de hace más de 30 minutos vuelve a failed y se reintenta', async () => {
		const db = getDb(d1.db);
		const { project, users } = await seedProjectWithMilestone(db, d1.db, ['ana@example.com']);
		const ana = users[0];

		// Simula una corrida que murió a las 8:00 con la entrega atrapada en sending (1 intento).
		await runProgressEmails({ db, log: () => {} }, new Date('2026-12-20T14:00:00Z'));
		await db
			.update(notificationDeliveries)
			.set({
				status: 'sending',
				attempts: 1,
				updatedAt: new Date('2026-12-20T14:00:00Z')
			})
			.where(
				and(
					eq(notificationDeliveries.projectId, project.id),
					eq(notificationDeliveries.userId, ana.id)
				)
			);

		const sentEmails: OutgoingEmail[] = [];
		// A los 20 min todavía no vence.
		const early = await runProgressEmails(
			{
				db,
				render: stubRender,
				send: (msg) => {
					sentEmails.push(msg);
					return Promise.resolve();
				},
				log: () => {}
			},
			new Date('2026-12-20T14:20:00Z')
		);
		expect(early.sent).toBe(0);
		expect(sentEmails).toHaveLength(0);

		// A los 31 min pasa a failed y el paso B.2 la reintenta y la envía.
		const recovered = await runProgressEmails(
			{
				db,
				render: stubRender,
				send: (msg) => {
					sentEmails.push(msg);
					return Promise.resolve();
				},
				log: () => {}
			},
			new Date('2026-12-20T14:31:00Z')
		);
		expect(recovered).toEqual({ decided: 0, sent: 1, failed: 0, skipped: 0 });
		expect(sentEmails).toHaveLength(1);
		const [row] = await db.select().from(notificationDeliveries);
		expect(row?.status).toBe('sent');
		expect(row?.attempts).toBe(2);
	});

	it('una entrega en sending que quedó colgada ayer pasa a failed hoy sin reintentarse (P1-4)', async () => {
		const db = getDb(d1.db);
		const { project, users } = await seedProjectWithMilestone(db, d1.db, ['ana@example.com']);
		const ana = users[0];

		// Día 20 a las 11:00 MX (17:00Z): última corrida del día muere en sending.
		await runProgressEmails({ db, log: () => {} }, new Date('2026-12-20T14:00:00Z'));
		await db
			.update(notificationDeliveries)
			.set({
				status: 'sending',
				attempts: 1,
				updatedAt: new Date('2026-12-20T17:00:00Z')
			})
			.where(
				and(
					eq(notificationDeliveries.projectId, project.id),
					eq(notificationDeliveries.userId, ana.id)
				)
			);

		const sentEmails: OutgoingEmail[] = [];
		// Día 21 a las 8:00 MX (14:00Z): pasa a failed para quedar visible en Personas, sin reenviarse.
		const res = await runProgressEmails(
			{
				db,
				render: stubRender,
				send: (msg) => {
					sentEmails.push(msg);
					return Promise.resolve();
				},
				log: () => {}
			},
			new Date('2026-12-21T14:00:00Z')
		);
		expect(res.sent).toBe(0);
		expect(sentEmails).toHaveLength(0);

		const [row] = await db
			.select()
			.from(notificationDeliveries)
			.where(
				and(
					eq(notificationDeliveries.projectId, project.id),
					eq(notificationDeliveries.day, '2026-12-20'),
					eq(notificationDeliveries.userId, ana.id)
				)
			);
		expect(row?.status).toBe('failed');
		expect(row?.lastErrorCode).toBe('timeout');
		expect(row?.attempts).toBe(1);
	});

	it('limpia notification_runs y notification_deliveries de más de 180 días y ningún registro contiene correos', async () => {
		const db = getDb(d1.db);
		const { project, users } = await seedProjectWithMilestone(db, d1.db, ['secreto@cliente.mx']);
		const user = users[0];

		// Hoy es 2026-12-20; 180 días antes es 2026-06-23.
		const oldDay = '2026-06-22'; // 181 días → debe borrarse
		const edgeDay = '2026-06-23'; // 180 días exactos → se conserva
		const pastAt = new Date('2026-06-22T14:00:00Z');

		await db.insert(notificationRuns).values([
			{
				projectId: project.id,
				day: oldDay,
				runId: 'old-run',
				comparedDay: '2026-06-21',
				baselineDay: null,
				digestJson: null,
				createdAt: pastAt
			},
			{
				projectId: project.id,
				day: edgeDay,
				runId: 'edge-run',
				comparedDay: '2026-06-22',
				baselineDay: null,
				digestJson: null,
				createdAt: pastAt
			}
		]);
		await db.insert(notificationDeliveries).values([
			{
				projectId: project.id,
				day: oldDay,
				userId: user.id,
				status: 'sent',
				attempts: 1,
				lastErrorCode: null,
				updatedAt: pastAt,
				sentAt: pastAt
			},
			{
				projectId: project.id,
				day: edgeDay,
				userId: user.id,
				status: 'sent',
				attempts: 1,
				lastErrorCode: null,
				updatedAt: pastAt,
				sentAt: pastAt
			}
		]);

		const logs: string[] = [];
		const infoSpy = vi.spyOn(console, 'info').mockImplementation((...args: unknown[]) => {
			logs.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
		});
		try {
			await runProgressEmails(
				{
					db,
					render: stubRender,
					send: () => Promise.resolve()
				},
				new Date('2026-12-20T14:00:00Z')
			);
		} finally {
			infoSpy.mockRestore();
		}

		const remainingRuns = await db.select().from(notificationRuns);
		expect(remainingRuns.map((r) => r.day).sort()).toEqual([edgeDay, '2026-12-20']);
		const remainingDeliveries = await db.select().from(notificationDeliveries);
		expect(remainingDeliveries.map((d) => d.day).sort()).toEqual([edgeDay, '2026-12-20']);

		// Verifica las líneas de registro: una por proyecto decidido y una por corrida, sin correos.
		expect(logs).toHaveLength(2);
		expect(logs[0]).toContain(project.id);
		expect(logs[0]).toContain('2026-12-20');
		expect(logs[0]).toContain('parts_finished');
		expect(logs[1]).toContain('enviados=1');
		expect(logs[1]).toContain('fallidos=0');
		expect(logs[1]).toContain('omitidos=0');
		for (const line of logs) {
			expect(line).not.toContain('@');
			expect(line).not.toContain('secreto@cliente.mx');
		}
	});

	it('punta a punta (T013): correo simulado coincide con report.ts (SC-003), lleva marca/logo/cabeceras RFC 8058 y cero texto de items_json (SC-006)', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café Tres Ríos' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda-en-linea',
			name: 'Tienda en línea'
		});
		const ana = await insertUser(d1.db, { email: 'ana@example.com' });
		await addMember(d1.db, project.id, ana.id);

		const richConfig = avancesConfigSchema.parse({
			proyecto: 'tienda-en-linea',
			etapas: [
				{
					nombre: 'Base',
					specs: [
						{ id: '001-normal', titulo: 'Catálogo' },
						{ id: '002-tecnico', titulo: 'Preparar servidor', tecnico: true },
						{ id: '003-oculto', titulo: 'Migración interna', detalle: false }
					]
				}
			]
		});
		const day18 = new Date('2026-12-18T18:00:00Z');
		await db
			.update(projects)
			.set({ configJson: JSON.stringify(richConfig), configReceivedAt: day18 })
			.where(eq(projects.id, project.id));

		await setSpecState(d1.db, project.id, {
			specId: '001-normal',
			status: 'in_progress',
			total: 10,
			done: 9,
			updatedAt: day18
		});
		await setSpecState(d1.db, project.id, {
			specId: '002-tecnico',
			status: 'in_progress',
			total: 5,
			done: 2,
			updatedAt: day18
		});
		await setSpecState(d1.db, project.id, {
			specId: '003-oculto',
			status: 'in_progress',
			total: 5,
			done: 1,
			updatedAt: day18
		});
		await enableNotifications(db, project.id, { now: day18 });

		// Día 19: termina 001-normal; llenamos `items_json` en las tres partes (incluidas técnica y oculta)
		// para comprobar que ningún texto de tarea sale jamás al correo ni a las tablas (SC-006).
		const day19 = new Date('2026-12-19T20:00:00Z');
		await setSpecState(d1.db, project.id, {
			specId: '001-normal',
			status: 'done',
			total: 10,
			done: 10,
			updatedAt: day19
		});
		const secrets = ['SECRETO_TAREA_NORMAL', 'SECRETO_TAREA_TECNICA', 'SECRETO_TAREA_OCULTA'];
		await db
			.update(specStates)
			.set({ itemsJson: JSON.stringify([{ fase: 'F1', texto: secrets[0], hecha: true }]) })
			.where(and(eq(specStates.projectId, project.id), eq(specStates.specId, '001-normal')));
		await db
			.update(specStates)
			.set({ itemsJson: JSON.stringify([{ fase: 'F1', texto: secrets[1], hecha: false }]) })
			.where(and(eq(specStates.projectId, project.id), eq(specStates.specId, '002-tecnico')));
		await db
			.update(specStates)
			.set({ itemsJson: JSON.stringify([{ fase: 'F1', texto: secrets[2], hecha: false }]) })
			.where(and(eq(specStates.projectId, project.id), eq(specStates.specId, '003-oculto')));

		await recordProjectDay(db, project.id, day19, () => day19);

		// Lo que mostraba report.ts al cierre del día 19 (SC-003).
		const summary = await loadSummary(
			db,
			{
				id: project.id,
				slug: project.slug,
				name: project.name,
				clientName: client.name,
				status: 'active',
				closedAt: null
			},
			ana,
			day19
		);
		expect(summary.kind).toBe('ready');
		if (summary.kind !== 'ready') throw new Error('esperaba resumen ready');
		const reportProgress = summary.header.progress;

		const mailbox = createMailbox();
		const logoPng = Buffer.from(makeTestPng(140, 40)).toString('base64');
		const brand = readBrand({ BRAND_NAME: 'Estudio Astel', BRAND_EMAIL_LOGO_PNG: logoPng });
		const render = createProgressEmailRenderer({
			origin: TEST_ORIGIN,
			secret: TEST_SECRET,
			brand
		});
		const send = createSendEmail(mailbox, 'avances@astel.mx', brand.name);

		const res = await runProgressEmails(
			{ db, render, send, log: () => {} },
			new Date('2026-12-20T14:00:00Z')
		);
		expect(res).toEqual({ decided: 1, sent: 1, failed: 0, skipped: 0 });
		expect(mailbox.messages).toHaveLength(1);

		const mail = mailbox.messages[0];
		expect(mail.from).toEqual({ name: 'Estudio Astel', email: 'avances@astel.mx' });
		expect(mail.to).toBe('ana@example.com');
		expect(mail.subject).toBe('Tienda en línea: terminó Catálogo');
		// Porcentaje y conteo idénticos a report.ts (SC-003).
		expect(mail.html).toContain(`${reportProgress.percent} %`);
		expect(mail.text).toContain(`${reportProgress.done} de ${reportProgress.total} tareas`);
		expect(mail.html).toContain('/marca/logo-correo.png?v=');

		// Cabeceras RFC 8058 con token verificable (R8).
		expect(mail.headers?.['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
		const listUnsub = mail.headers?.['List-Unsubscribe'] ?? '';
		const match = /^<https:\/\/avances\.astel\.mx\/baja\/([A-Za-z0-9_.-]+)\/un-clic>$/.exec(
			listUnsub
		);
		expect(match?.[1]).toBeTruthy();
		await expect(verifyUnsubscribeToken(TEST_SECRET, match?.[1])).resolves.toEqual({
			userId: ana.id,
			projectId: project.id
		});
		expect(mail.html).toContain(`href="${TEST_ORIGIN}/baja/${match?.[1] ?? ''}"`);

		// Cero texto de tareas en el correo ni en las tablas nuevas (SC-006).
		const [runRow] = await db.select().from(notificationRuns);
		const [notifRow] = await db.select().from(projectNotifications);
		const allSurfaces = [
			mail.subject,
			mail.text,
			mail.html,
			runRow?.digestJson ?? '',
			notifRow?.baselineJson ?? ''
		].join('\n');
		for (const secret of secrets) {
			expect(allSurfaces).not.toContain(secret);
		}
	});
});
