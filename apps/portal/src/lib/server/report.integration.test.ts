import { addDays, avancesConfigSchema, dayState, type SpecStateLike } from '@avances/core';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AuthUser } from './auth/types.js';
import { getDb, type Db } from './db/index.js';
import { events, projectDays, projects, specStates } from './db/schema.js';
import { findProjectAccess, type ProjectAccess } from './projects.js';
import {
	insertEvent,
	SAMPLE_STATES,
	sampleConfig,
	setProjectConfig,
	setSpecState
} from './project-view-fixtures.js';
import { loadHistory, loadReportHeader, loadStages, loadSummary } from './report.js';
import { resetAdminTables } from './admin/test-fixtures.js';
import { addMember, insertClient, insertProject, insertUser } from './testing/access-fixtures.js';
import { createTestD1, type TestD1 } from './testing/d1.js';
import { buildSeedSql, createIngestToken } from '../../../scripts/seed-local.js';
import { buildDemoHistorySql } from '../../../e2e/history-data.js';

describe('lib/server/report.ts · loadReportHeader y loadSummary (T019)', () => {
	let d1: TestD1;

	beforeAll(async () => {
		d1 = await createTestD1();
	}, 30_000);

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await resetAdminTables(d1.db);
	});

	it('carga demo y demo-largo con conteos, partes, próxima fecha y últimos 7 días exactos, sin leer items_json', async () => {
		const now = new Date('2026-12-19T18:00:00Z');
		const token = await createIngestToken();
		const seedStmts = buildSeedSql(token, 'tok-demo', now.getTime())
			.split(';\n')
			.map((s) => s.trim())
			.filter(Boolean);
		await d1.db.batch(seedStmts.map((s) => d1.db.prepare(s)));

		const historyStmts = buildDemoHistorySql(now)
			.split('\n')
			.map((s) => s.trim())
			.filter(Boolean);
		await d1.db.batch(historyStmts.map((s) => d1.db.prepare(s)));

		// Carga el estado actual de demo (16 de 29 = 55%)
		const demoConfig = avancesConfigSchema.parse({
			proyecto: 'demo',
			etapas: [
				{
					nombre: 'Base del sitio',
					fecha_estimada: '2026-12-20',
					specs: [
						{ id: '001-base', titulo: 'Preparar el servidor y la base de datos', tecnico: true },
						{ id: '002-catalogo', titulo: 'Catálogo de productos' }
					]
				},
				{
					nombre: 'Venta en línea',
					specs: [
						{ id: '003-carrito', titulo: 'Carrito de compras' },
						{ id: '004-pagos', titulo: 'Pagos con tarjeta', detalle: false },
						{ id: '005-envios', titulo: 'Envíos a domicilio' }
					]
				},
				{
					nombre: 'Después del lanzamiento',
					fecha_estimada: '2027-02-15',
					specs: [
						{ id: '006-reportes', titulo: 'Reportes de ventas' },
						{ id: '007-app', titulo: 'Aplicación para el teléfono' }
					]
				}
			],
			pendientes_cliente: [
				{ que: 'Logotipo en alta resolución', desde: '2026-11-28' },
				{ que: 'Fotos de los productos del catálogo', desde: '2026-12-04' }
			]
		});
		const db = getDb(d1.db);
		const [demoRow] = await db.select().from(projects).where(eq(projects.slug, 'demo'));
		await db
			.update(projects)
			.set({ configJson: JSON.stringify(demoConfig), configReceivedAt: now })
			.where(eq(projects.id, demoRow.id));
		await db.insert(specStates).values([
			{
				projectId: demoRow.id,
				specId: '001-base',
				status: 'in_progress',
				tasksTotal: 4,
				tasksDone: 3,
				itemsJson: null,
				hasSpec: true,
				hasPlan: true,
				hasTasks: true,
				updatedAt: now
			},
			{
				projectId: demoRow.id,
				specId: '002-catalogo',
				status: 'done',
				tasksTotal: 5,
				tasksDone: 5,
				itemsJson: '[{"text":"secreto","done":true,"phase":null}]',
				hasSpec: true,
				hasPlan: true,
				hasTasks: true,
				updatedAt: now
			},
			{
				projectId: demoRow.id,
				specId: '003-carrito',
				status: 'in_progress',
				tasksTotal: 10,
				tasksDone: 5,
				itemsJson: null,
				hasSpec: true,
				hasPlan: true,
				hasTasks: true,
				updatedAt: now
			},
			{
				projectId: demoRow.id,
				specId: '004-pagos',
				status: 'in_progress',
				tasksTotal: 10,
				tasksDone: 3,
				itemsJson: null,
				hasSpec: true,
				hasPlan: true,
				hasTasks: true,
				updatedAt: now
			},
			{
				projectId: demoRow.id,
				specId: '005-envios',
				status: 'defining',
				tasksTotal: 0,
				tasksDone: 0,
				itemsJson: null,
				hasSpec: true,
				hasPlan: false,
				hasTasks: false,
				updatedAt: now
			},
			{
				projectId: demoRow.id,
				specId: '006-reportes',
				status: 'planned',
				tasksTotal: 0,
				tasksDone: 0,
				itemsJson: null,
				hasSpec: true,
				hasPlan: true,
				hasTasks: false,
				updatedAt: now
			}
		]);

		const queries: string[] = [];
		const originalPrepare = d1.db.prepare.bind(d1.db);
		const trackedD1 = new Proxy(d1.db, {
			get(t, prop, receiver) {
				if (prop === 'prepare') {
					return (query: string) => {
						queries.push(query);
						return originalPrepare(query);
					};
				}
				return Reflect.get(t, prop, receiver) as unknown;
			}
		});
		const trackedDb = getDb(trackedD1);

		const variosUser: AuthUser = {
			id: 'seed-user-varios',
			email: 'varios@example.com',
			isAdmin: false
		};
		const demoAccess = await findProjectAccess(db, variosUser, 'demo');
		const largoAccess = await findProjectAccess(db, variosUser, 'demo-largo');
		expect(demoAccess).not.toBeNull();
		expect(largoAccess).not.toBeNull();

		// 1. Proyecto corto (demo)
		const demoSummary = await loadSummary(trackedDb, demoAccess!, variosUser, now);
		expect(demoSummary.kind).toBe('ready');
		if (demoSummary.kind !== 'ready') return;
		expect(demoSummary.header.project.projectCount).toBe(2);
		expect(demoSummary.header.progress).toEqual({
			total: 29,
			done: 16,
			percent: 55,
			pendingSpecs: 3
		});
		expect(demoSummary.parts).toEqual({ done: 1, inProgress: 3, pending: 3, total: 7 });
		expect(demoSummary.nextDate).toEqual({
			kind: 'date',
			stageName: 'Base del sitio',
			date: '2026-12-20',
			overdue: false
		});
		expect(demoSummary.recent).toEqual({
			kind: 'ready',
			since: '2026-12-12',
			partial: false,
			finished: 6,
			unfinished: 0,
			tasksMore: 4,
			tasksFewer: 2
		});
		expect(demoSummary.pending).toHaveLength(2);
		expect(demoSummary.working.map((w) => w.title)).toEqual([
			'Preparar el servidor y la base de datos',
			'Carrito de compras',
			'Pagos con tarjeta'
		]);

		// 2. Proyecto largo (demo-largo)
		const largoSummary = await loadSummary(trackedDb, largoAccess!, variosUser, now);
		expect(largoSummary.kind).toBe('ready');
		if (largoSummary.kind !== 'ready') return;
		expect(largoSummary.header.progress).toEqual({
			total: 267,
			done: 226,
			percent: 84,
			pendingSpecs: 11
		});
		expect(largoSummary.parts).toEqual({ done: 17, inProgress: 5, pending: 11, total: 33 });
		expect(largoSummary.nextDate).toEqual({
			kind: 'date',
			stageName: 'Expediente clínico',
			date: '2027-01-15',
			overdue: false
		});
		expect(largoSummary.recent).toEqual({
			kind: 'ready',
			since: '2026-12-12',
			partial: false,
			finished: 9,
			unfinished: 0,
			tasksMore: 17,
			tasksFewer: 0
		});
		expect(largoSummary.working).toHaveLength(5);

		// Privacidad: ninguna consulta de loadSummary seleccionó items_json
		for (const q of queries) {
			expect(q.toLowerCase()).not.toContain('items_json');
		}
	});

	it('cubre fecha pasada, historia corta (< 7 días), sin avance, sin tareas y proyecto terminado', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'c', name: 'Cliente' });
		const member = await insertUser(d1.db, { email: 'u@example.com' });
		const authUser: AuthUser = { id: member.id, email: member.email, isAdmin: false };
		const now = new Date('2026-12-19T18:00:00Z');

		// a) Proyecto sin avance (empty)
		const emptyProj = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'vacio',
			name: 'Vacío'
		});
		await addMember(d1.db, emptyProj.id, member.id);
		const emptyAccess = await findProjectAccess(db, authUser, 'vacio');
		expect(await loadReportHeader(db, emptyAccess!, authUser)).toMatchObject({ kind: 'empty' });
		expect(await loadSummary(db, emptyAccess!, authUser, now)).toMatchObject({ kind: 'empty' });

		// b) Fecha pasada + historia corta (< 7 días)
		const overdueProj = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'atraso',
			name: 'Con atraso'
		});
		await addMember(d1.db, overdueProj.id, member.id);
		const overdueConfig = avancesConfigSchema.parse({
			proyecto: 'atraso',
			etapas: [
				{
					nombre: 'Base del sitio',
					fecha_estimada: '2026-12-05',
					specs: [{ id: '001-a', titulo: 'Parte A' }]
				},
				{
					nombre: 'Segunda',
					fecha_estimada: '2027-01-10',
					specs: [{ id: '002-b', titulo: 'Parte B' }]
				}
			]
		});
		await db
			.update(projects)
			.set({
				configJson: JSON.stringify(overdueConfig),
				configReceivedAt: now,
				historyBackfilledAt: now
			})
			.where(eq(projects.id, overdueProj.id));
		await db.insert(specStates).values({
			projectId: overdueProj.id,
			specId: '001-a',
			status: 'in_progress',
			tasksTotal: 10,
			tasksDone: 7,
			itemsJson: null,
			hasSpec: true,
			hasPlan: true,
			hasTasks: true,
			updatedAt: now
		});
		// Primer registro hace 2 días (2026-12-17) con 5/10 hechas → solo 2 terminadas desde el 17 dic
		const firstDay = dayState(
			overdueConfig,
			new Map<string, SpecStateLike>([['001-a', { status: 'in_progress', total: 10, done: 5 }]])
		);
		await db.insert(projectDays).values({
			projectId: overdueProj.id,
			day: '2026-12-17',
			stagesJson: JSON.stringify(firstDay),
			recordedAt: new Date('2026-12-17T18:00:00Z')
		});
		const overdueAccess = await findProjectAccess(db, authUser, 'atraso');
		const overdueSummary = await loadSummary(db, overdueAccess!, authUser, now);
		expect(overdueSummary.kind).toBe('ready');
		if (overdueSummary.kind === 'ready') {
			expect(overdueSummary.nextDate).toEqual({
				kind: 'date',
				stageName: 'Base del sitio',
				date: '2026-12-05',
				overdue: true
			});
			expect(overdueSummary.recent).toEqual({
				kind: 'ready',
				since: '2026-12-17',
				partial: true,
				finished: 2,
				unfinished: 0,
				tasksMore: 0,
				tasksFewer: 0
			});
		}

		// c) Sin tareas que cuenten y sin fechas
		const noTasksProj = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'sin-tareas',
			name: 'Sin tareas'
		});
		await addMember(d1.db, noTasksProj.id, member.id);
		const noTasksConfig = avancesConfigSchema.parse({
			proyecto: 'sin-tareas',
			etapas: [{ nombre: 'Inicio', specs: [{ id: '001-x', titulo: 'Definición' }] }]
		});
		await db
			.update(projects)
			.set({
				configJson: JSON.stringify(noTasksConfig),
				configReceivedAt: now,
				historyBackfilledAt: now
			})
			.where(eq(projects.id, noTasksProj.id));
		const noTasksAccess = await findProjectAccess(db, authUser, 'sin-tareas');
		const noTasksSummary = await loadSummary(db, noTasksAccess!, authUser, now);
		expect(noTasksSummary.kind).toBe('ready');
		if (noTasksSummary.kind === 'ready') {
			expect(noTasksSummary.header.progress).toEqual({
				total: 0,
				done: 0,
				percent: null,
				pendingSpecs: 1
			});
			expect(noTasksSummary.nextDate).toEqual({ kind: 'unscheduled' });
			expect(noTasksSummary.recent).toEqual({ kind: 'none' });
			expect(noTasksSummary.working).toEqual([]);
		}

		// d) Proyecto terminado con todas las etapas terminadas
		const closedAt = new Date('2026-11-30T18:00:00Z');
		const doneProj = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'cerrado',
			name: 'Cerrado',
			status: 'finished'
		});
		await addMember(d1.db, doneProj.id, member.id);
		const doneConfig = avancesConfigSchema.parse({
			proyecto: 'cerrado',
			estado: 'terminado',
			etapas: [
				{ nombre: 'Única', fecha_estimada: '2026-11-30', specs: [{ id: '001-d', titulo: 'Todo' }] }
			]
		});
		await db
			.update(projects)
			.set({
				configJson: JSON.stringify(doneConfig),
				configReceivedAt: closedAt,
				closedAt,
				historyBackfilledAt: now
			})
			.where(eq(projects.id, doneProj.id));
		await db.insert(specStates).values({
			projectId: doneProj.id,
			specId: '001-d',
			status: 'done',
			tasksTotal: 8,
			tasksDone: 8,
			itemsJson: null,
			hasSpec: true,
			hasPlan: true,
			hasTasks: true,
			updatedAt: closedAt
		});
		const doneAccess = await findProjectAccess(db, authUser, 'cerrado');
		const doneSummary = await loadSummary(db, doneAccess!, authUser, now);
		expect(doneSummary.kind).toBe('ready');
		if (doneSummary.kind === 'ready') {
			expect(doneSummary.header.project.status).toBe('finished');
			expect(doneSummary.header.project.closedAt).toEqual(closedAt);
			expect(doneSummary.nextDate).toEqual({ kind: 'all_done' });
			expect(doneSummary.header.progress.percent).toBe(100);
		}
	});

	it('loadStages: apertura de etapas (<=12 vs >12), Terminada en… (R6), fecha anterior (T70) y dos barreras de tareas ocultas', async () => {
		const db = getDb(d1.db);
		const now = new Date('2026-12-19T18:00:00Z');

		const client = await insertClient(d1.db, { slug: 'etapas-c', name: 'Cliente Etapas' });
		const member = await insertUser(d1.db, { email: 'etapas@example.com' });
		const authUser: AuthUser = { id: member.id, email: member.email, isAdmin: false };

		// 1. Proyecto corto (<= 12 partes): todas las etapas abren, incluso terminada y por empezar.
		const shortProj = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'corto',
			name: 'Proyecto corto'
		});
		await addMember(d1.db, shortProj.id, member.id);
		const shortConfig = avancesConfigSchema.parse({
			proyecto: 'corto',
			etapas: [
				{
					nombre: 'Terminada con fecha',
					specs: [
						{ id: '001-a', titulo: 'Parte A', detalle: true },
						{ id: '002-b', titulo: 'Parte B', tecnico: true }
					]
				},
				{
					nombre: 'Terminada sin registro',
					specs: [{ id: '003-c', titulo: 'Parte C' }]
				},
				{
					nombre: 'Terminada de golpe',
					specs: [{ id: '004-d', titulo: 'Parte D' }]
				},
				{
					nombre: 'En marcha',
					fecha_estimada: '2027-01-15',
					specs: [
						{ id: '005-e', titulo: 'Visible', detalle: true },
						{ id: '006-f', titulo: 'Oculta por detalle', detalle: false },
						{ id: '007-g', titulo: 'Oculta por tecnico', tecnico: true },
						{ id: '008-h', titulo: 'Oculta por estado', detalle: true }
					]
				},
				{
					nombre: 'Futura con fecha vieja',
					fecha_estimada: '2027-03-01',
					specs: [{ id: '009-i', titulo: 'Parte I' }]
				}
			]
		});
		await db
			.update(projects)
			.set({ configJson: JSON.stringify(shortConfig), configReceivedAt: now })
			.where(eq(projects.id, shortProj.id));

		const sampleItems = JSON.stringify([
			{ text: 'Tarea secreta 1', done: true, phase: null },
			{ text: 'Tarea secreta 2', done: false, phase: null }
		]);
		await db.insert(specStates).values([
			{
				projectId: shortProj.id,
				specId: '001-a',
				status: 'done',
				tasksTotal: 2,
				tasksDone: 2,
				itemsJson: sampleItems,
				hasSpec: true,
				hasPlan: true,
				hasTasks: true,
				updatedAt: now
			},
			{
				projectId: shortProj.id,
				specId: '002-b',
				status: 'done',
				tasksTotal: 3,
				tasksDone: 3,
				itemsJson: sampleItems,
				hasSpec: true,
				hasPlan: true,
				hasTasks: true,
				updatedAt: now
			},
			{
				projectId: shortProj.id,
				specId: '003-c',
				status: 'done',
				tasksTotal: 2,
				tasksDone: 2,
				itemsJson: null,
				hasSpec: true,
				hasPlan: true,
				hasTasks: true,
				updatedAt: now
			},
			{
				projectId: shortProj.id,
				specId: '004-d',
				status: 'done',
				tasksTotal: 2,
				tasksDone: 2,
				itemsJson: null,
				hasSpec: true,
				hasPlan: true,
				hasTasks: true,
				updatedAt: now
			},
			{
				projectId: shortProj.id,
				specId: '005-e',
				status: 'in_progress',
				tasksTotal: 2,
				tasksDone: 1,
				itemsJson: sampleItems,
				hasSpec: true,
				hasPlan: true,
				hasTasks: true,
				updatedAt: now
			},
			{
				projectId: shortProj.id,
				specId: '006-f',
				status: 'in_progress',
				tasksTotal: 2,
				tasksDone: 1,
				itemsJson: sampleItems,
				hasSpec: true,
				hasPlan: true,
				hasTasks: true,
				updatedAt: now
			},
			{
				projectId: shortProj.id,
				specId: '007-g',
				status: 'in_progress',
				tasksTotal: 2,
				tasksDone: 1,
				itemsJson: sampleItems,
				hasSpec: true,
				hasPlan: true,
				hasTasks: true,
				updatedAt: now
			},
			{
				projectId: shortProj.id,
				specId: '008-h',
				status: 'planned',
				tasksTotal: 2,
				tasksDone: 0,
				itemsJson: sampleItems,
				hasSpec: true,
				hasPlan: true,
				hasTasks: false,
				updatedAt: now
			}
		]);

		const june = new Date('2026-06-15T18:00:00Z');
		const august = new Date('2026-08-20T18:00:00Z');
		const recentDate = new Date('2026-12-10T18:00:00Z'); // < 30 días
		const oldDate = new Date('2026-10-01T18:00:00Z'); // > 30 días
		await db.insert(events).values([
			// 001-a se cerró en junio, se reabrió y se volvió a cerrar en agosto
			{
				id: 'ev-1',
				projectId: shortProj.id,
				specId: '001-a',
				stageName: null,
				type: 'status_changed',
				detailJson: JSON.stringify({ from: 'in_progress', to: 'done' }),
				snapshotId: null,
				createdAt: june
			},
			{
				id: 'ev-2',
				projectId: shortProj.id,
				specId: '001-a',
				stageName: null,
				type: 'status_changed',
				detailJson: JSON.stringify({ from: 'done', to: 'in_progress' }),
				snapshotId: null,
				createdAt: new Date('2026-07-01T18:00:00Z')
			},
			{
				id: 'ev-3',
				projectId: shortProj.id,
				specId: '001-a',
				stageName: null,
				type: 'status_changed',
				detailJson: JSON.stringify({ from: 'in_progress', to: 'done' }),
				snapshotId: null,
				createdAt: august
			},
			{
				id: 'ev-4',
				projectId: shortProj.id,
				specId: '002-b',
				stageName: null,
				type: 'status_changed',
				detailJson: JSON.stringify({ from: 'in_progress', to: 'done' }),
				snapshotId: null,
				createdAt: june
			},
			// 003-c sin evento status_changed -> finishedAt null
			// 004-d llegó ya terminada (from: not_started -> to: done) -> finishedAt null
			{
				id: 'ev-5',
				projectId: shortProj.id,
				specId: '004-d',
				stageName: null,
				type: 'status_changed',
				detailJson: JSON.stringify({ from: 'not_started', to: 'done' }),
				snapshotId: null,
				createdAt: june
			},
			// Cambio de fecha reciente (T70) en etapa en marcha
			{
				id: 'ev-6',
				projectId: shortProj.id,
				specId: null,
				stageName: 'En marcha',
				type: 'date_changed',
				detailJson: JSON.stringify({ from: '2026-12-18', to: '2027-01-15' }),
				snapshotId: null,
				createdAt: recentDate
			},
			// Cambio de fecha antiguo (> 30 días) en etapa futura: ya no aparece
			{
				id: 'ev-7',
				projectId: shortProj.id,
				specId: null,
				stageName: 'Futura con fecha vieja',
				type: 'date_changed',
				detailJson: JSON.stringify({ from: '2027-02-01', to: '2027-03-01' }),
				snapshotId: null,
				createdAt: oldDate
			}
		]);

		const shortAccess = await findProjectAccess(db, authUser, 'corto');
		const shortStages = await loadStages(db, shortAccess!, authUser, now);
		expect(shortStages.kind).toBe('ready');
		if (shortStages.kind === 'ready') {
			expect(shortStages.hasTechnicalParts).toBe(true);
			// 9 partes (<= 12): todas las etapas abren.
			expect(shortStages.stages.every((s) => s.open)).toBe(true);

			const [doneWithDate, doneNoRecord, doneFromZero, inProg, future] = shortStages.stages;
			expect(doneWithDate?.status).toBe('done');
			expect(doneWithDate?.finishedAt).toEqual(august);
			expect(doneNoRecord?.status).toBe('done');
			expect(doneNoRecord?.finishedAt).toBeNull();
			expect(doneFromZero?.status).toBe('done');
			expect(doneFromZero?.finishedAt).toBeNull();

			expect(inProg?.status).toBe('in_progress');
			expect(inProg?.dateNotice).toEqual({
				kind: 'adjusted',
				before: '2026-12-18'
			});
			expect(future?.status).toBe('not_started');
			expect(future?.dateNotice).toBeNull();

			// Barreras de privacidad de tareas (006)
			expect(doneWithDate?.parts[0]?.tasks).toHaveLength(2); // detalle: true + done
			expect(doneWithDate?.parts[1]?.tasks).toBeNull(); // tecnico: true aunque tenga items_json
			expect(inProg?.parts[0]?.tasks).toHaveLength(2); // detalle: true + in_progress
			expect(inProg?.parts[1]?.tasks).toBeNull(); // detalle: false aunque tenga items_json
			expect(inProg?.parts[2]?.tasks).toBeNull(); // tecnico: true aunque tenga items_json
			expect(inProg?.parts[3]?.tasks).toBeNull(); // planned aunque detalle: true e items_json
			expect(inProg?.parts[3]?.percent).toBeNull();
			expect(inProg?.parts[3]?.total).toBe(0);
		}

		// Con includeTasks: false (para /imprimir) no sale ninguna tarea
		const printStages = await loadStages(db, shortAccess!, authUser, now, { includeTasks: false });
		expect(printStages.kind).toBe('ready');
		if (printStages.kind === 'ready') {
			for (const stage of printStages.stages) {
				for (const part of stage.parts) {
					expect(part.tasks).toBeNull();
				}
			}
		}

		// 2. Proyecto largo (> 12 partes): solo abren las etapas en marcha
		const longProj = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'largo13',
			name: 'Proyecto de 13 partes'
		});
		await addMember(d1.db, longProj.id, member.id);
		const longConfig = avancesConfigSchema.parse({
			proyecto: 'largo13',
			etapas: [
				{
					nombre: 'E1 Terminada',
					specs: Array.from({ length: 5 }, (_, i) => ({
						id: `00${i + 1}-t`,
						titulo: `T${i + 1}`
					}))
				},
				{
					nombre: 'E2 En marcha',
					specs: [
						{ id: '006-m', titulo: 'M1' },
						{ id: '007-m', titulo: 'M2' },
						{ id: '008-m', titulo: 'M3' }
					]
				},
				{
					nombre: 'E3 Pendiente',
					specs: Array.from({ length: 5 }, (_, i) => ({
						id: `01${i + 1}-p`,
						titulo: `P${i + 1}`
					}))
				}
			]
		});
		await db
			.update(projects)
			.set({ configJson: JSON.stringify(longConfig), configReceivedAt: now })
			.where(eq(projects.id, longProj.id));
		await db.insert(specStates).values([
			...Array.from({ length: 5 }, (_, i) => ({
				projectId: longProj.id,
				specId: `00${i + 1}-t`,
				status: 'done' as const,
				tasksTotal: 4,
				tasksDone: 4,
				itemsJson: null,
				hasSpec: true,
				hasPlan: true,
				hasTasks: true,
				updatedAt: now
			})),
			{
				projectId: longProj.id,
				specId: '006-m',
				status: 'in_progress',
				tasksTotal: 4,
				tasksDone: 2,
				itemsJson: null,
				hasSpec: true,
				hasPlan: true,
				hasTasks: true,
				updatedAt: now
			}
		]);

		const longAccess = await findProjectAccess(db, authUser, 'largo13');
		const longStages = await loadStages(db, longAccess!, authUser, now);
		expect(longStages.kind).toBe('ready');
		if (longStages.kind === 'ready') {
			expect(longStages.hasTechnicalParts).toBe(false);
			expect(
				longStages.stages.map((s) => ({ name: s.name, status: s.status, open: s.open }))
			).toEqual([
				{ name: 'E1 Terminada', status: 'done', open: false },
				{ name: 'E2 En marcha', status: 'in_progress', open: true },
				{ name: 'E3 Pendiente', status: 'not_started', open: false }
			]);
		}
	});

	it('loadHistory: 13 semanas, corte de cambios y ?todo=1, coincidencia con encabezado (SC-005), poca historia y proyecto terminado', async () => {
		const now = new Date('2026-12-19T18:00:00Z');
		const token = await createIngestToken();
		const seedStmts = buildSeedSql(token, 'tok-hist', now.getTime())
			.split(';\n')
			.map((s) => s.trim())
			.filter(Boolean);
		await d1.db.batch(seedStmts.map((s) => d1.db.prepare(s)));

		const historyStmts = buildDemoHistorySql(now)
			.split('\n')
			.map((s) => s.trim())
			.filter(Boolean);
		await d1.db.batch(historyStmts.map((s) => d1.db.prepare(s)));

		const db = getDb(d1.db);
		const varios: AuthUser = {
			id: 'seed-user-varios',
			email: 'varios@example.com',
			isAdmin: false
		};

		// 1. demo-largo: 13 semanas, 3 bajadas y última semana === encabezado (SC-005)
		const largoAccess = await findProjectAccess(db, varios, 'demo-largo');
		expect(largoAccess).not.toBeNull();
		const largoHistory = await loadHistory(db, largoAccess!, varios, now);
		expect(largoHistory.kind).toBe('ready');
		if (largoHistory.kind === 'ready') {
			expect(largoHistory.weeks).toHaveLength(13);
			expect(largoHistory.weeks.map((w) => w.percent)).toEqual([
				96, 100, 71, 74, 77, 80, 83, 86, 78, 82, 84, 86, 84
			]);
			const last = largoHistory.weeks.at(-1)!;
			expect(last.percent).toBe(largoHistory.header.progress.percent);
			expect(last.done).toBe(largoHistory.header.progress.done);
			expect(last.total).toBe(largoHistory.header.progress.total);

			expect(largoHistory.drops.map((d) => [d.number, d.fromPercent, d.toPercent])).toEqual([
				[1, 100, 71],
				[2, 86, 78],
				[3, 86, 84]
			]);
			expect(largoHistory.drops[0]?.causes.more).toEqual({
				kind: 'stage_started',
				stageName: 'Expediente clínico',
				tasks: 66
			});
			expect(largoHistory.drops[1]?.causes.more).toEqual({
				kind: 'stage_started',
				stageName: 'Cobros y facturas',
				tasks: 23
			});
			expect(largoHistory.drops[2]?.causes.more).toEqual({
				kind: 'stage_more',
				stageName: 'Cobros y facturas',
				tasks: 17
			});
		}

		// 2. Proyecto con 16 semanas y 15 cambios (1 por semana): corte de 13 semanas y >=10 cambios vs all: true
		const client = await insertClient(d1.db, { slug: 'hist-c', name: 'Cliente Historial' });
		const member = await insertUser(d1.db, { email: 'hist@example.com' });
		const authUser: AuthUser = { id: member.id, email: member.email, isAdmin: false };
		const long16 = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'hist16',
			name: 'Proyecto 16 semanas'
		});
		await addMember(d1.db, long16.id, member.id);

		const cfg16 = avancesConfigSchema.parse({
			proyecto: 'hist16',
			etapas: [{ nombre: 'Única', specs: [{ id: '001-p', titulo: 'Principal' }] }]
		});
		await db
			.update(projects)
			.set({
				configJson: JSON.stringify(cfg16),
				configReceivedAt: now,
				historyBackfilledAt: now
			})
			.where(eq(projects.id, long16.id));
		await db.insert(specStates).values({
			projectId: long16.id,
			specId: '001-p',
			status: 'in_progress',
			tasksTotal: 25,
			tasksDone: 10,
			itemsJson: null,
			hasSpec: true,
			hasPlan: true,
			hasTasks: true,
			updatedAt: now
		});

		// 16 lunes consecutivos terminando en la semana actual (2026-12-14); cada semana agrega 1 tarea al total
		const latestMonday = '2026-12-14';
		for (let i = 15; i >= 0; i -= 1) {
			const day = addDays(latestMonday, -7 * i);
			const total = 10 + (15 - i);
			const state = dayState(
				cfg16,
				new Map<string, SpecStateLike>([
					['001-p', { status: 'in_progress', total, done: Math.min(10, total) }]
				])
			);
			await db.insert(projectDays).values({
				projectId: long16.id,
				day,
				stagesJson: JSON.stringify(state),
				recordedAt: new Date(`${day}T18:00:00Z`)
			});
		}

		const access16 = await findProjectAccess(db, authUser, 'hist16');
		const defaultHist = await loadHistory(db, access16!, authUser, now);
		expect(defaultHist.kind).toBe('ready');
		if (defaultHist.kind === 'ready') {
			expect(defaultHist.weeks).toHaveLength(13);
			expect(defaultHist.totalWeeks).toBe(16);
			expect(defaultHist.showingAll).toBe(false);
			// 1 cambio por semana -> muestra 10 semanas completas y deja 5 cambios anteriores
			expect(defaultHist.changeGroups).toHaveLength(10);
			expect(defaultHist.remainingChanges).toBe(5);
			// SC-005
			expect(defaultHist.weeks.at(-1)?.percent).toBe(defaultHist.header.progress.percent);
		}

		const fullHist = await loadHistory(db, access16!, authUser, now, { all: true });
		expect(fullHist.kind).toBe('ready');
		if (fullHist.kind === 'ready') {
			expect(fullHist.weeks).toHaveLength(16);
			expect(fullHist.showingAll).toBe(true);
			expect(fullHist.changeGroups).toHaveLength(15);
			expect(fullHist.remainingChanges).toBe(0);
		}

		// 3. Poca historia (solo 1 semana) -> kind: 'short'
		const shortProj = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'nuevo-hoy',
			name: 'Nuevo hoy'
		});
		await addMember(d1.db, shortProj.id, member.id);
		await db
			.update(projects)
			.set({
				configJson: JSON.stringify(cfg16),
				configReceivedAt: now,
				historyBackfilledAt: now
			})
			.where(eq(projects.id, shortProj.id));
		await db.insert(specStates).values({
			projectId: shortProj.id,
			specId: '001-p',
			status: 'in_progress',
			tasksTotal: 4,
			tasksDone: 1,
			itemsJson: null,
			hasSpec: true,
			hasPlan: true,
			hasTasks: true,
			updatedAt: now
		});
		await db.insert(projectDays).values({
			projectId: shortProj.id,
			day: '2026-12-19',
			stagesJson: JSON.stringify(
				dayState(
					cfg16,
					new Map<string, SpecStateLike>([['001-p', { status: 'in_progress', total: 4, done: 1 }]])
				)
			),
			recordedAt: now
		});
		const shortAccess = await findProjectAccess(db, authUser, 'nuevo-hoy');
		const shortHist = await loadHistory(db, shortAccess!, authUser, now);
		expect(shortHist.kind).toBe('short');
		if (shortHist.kind === 'short') {
			expect(shortHist.since).toBe('2026-12-19');
		}

		// 4. Proyecto terminado hace 4 semanas: la gráfica acaba en la semana de cierre, no hoy
		const closedAt = new Date('2026-11-20T18:00:00Z');
		const closedProj = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'terminado-nov',
			name: 'Terminado en nov',
			status: 'finished'
		});
		await addMember(d1.db, closedProj.id, member.id);
		await db
			.update(projects)
			.set({
				configJson: JSON.stringify(cfg16),
				configReceivedAt: closedAt,
				closedAt,
				historyBackfilledAt: now
			})
			.where(eq(projects.id, closedProj.id));
		await db.insert(specStates).values({
			projectId: closedProj.id,
			specId: '001-p',
			status: 'done',
			tasksTotal: 4,
			tasksDone: 4,
			itemsJson: null,
			hasSpec: true,
			hasPlan: true,
			hasTasks: true,
			updatedAt: closedAt
		});
		await db.insert(projectDays).values([
			{
				projectId: closedProj.id,
				day: '2026-11-10',
				stagesJson: JSON.stringify(
					dayState(
						cfg16,
						new Map<string, SpecStateLike>([
							['001-p', { status: 'in_progress', total: 4, done: 2 }]
						])
					)
				),
				recordedAt: new Date('2026-11-10T18:00:00Z')
			},
			{
				projectId: closedProj.id,
				day: '2026-11-20',
				stagesJson: JSON.stringify(
					dayState(
						cfg16,
						new Map<string, SpecStateLike>([['001-p', { status: 'done', total: 4, done: 4 }]])
					)
				),
				recordedAt: closedAt
			}
		]);
		const closedAccess = await findProjectAccess(db, authUser, 'terminado-nov');
		const closedHist = await loadHistory(db, closedAccess!, authUser, now);
		expect(closedHist.kind).toBe('ready');
		if (closedHist.kind === 'ready') {
			expect(closedHist.weeks.map((w) => w.week)).toEqual(['2026-11-09', '2026-11-16']);
			expect(closedHist.weeks.map((w) => w.percent)).toEqual([50, 100]);
		}
	});
});

describe('lib/server/report.ts · loadHistory, primer día registrado (FR-033)', () => {
	let d1: TestD1;

	beforeAll(async () => {
		d1 = await createTestD1();
	}, 30_000);

	afterAll(() => d1.dispose());

	it('con varias filas en la primera semana dice desde la primera, no desde la última, y solo del proyecto', async () => {
		const db = getDb(d1.db);
		const now = new Date('2026-12-19T18:00:00Z');
		const client = await insertClient(d1.db, { slug: 'primer', name: 'Primer día' });
		const boss = await insertUser(d1.db, { email: 'primer@example.com', isAdmin: true });
		const admin: AuthUser = { id: boss.id, email: boss.email, isAdmin: true };
		const config = avancesConfigSchema.parse({
			proyecto: 'semana',
			etapas: [{ nombre: 'Única', specs: [{ id: '001-p', titulo: 'Principal' }] }]
		});
		const stagesJson = JSON.stringify(dayState(config, new Map<string, SpecStateLike>()));

		const addProject = async (slug: string, days: string[]) => {
			const project = await insertProject(d1.db, { clientId: client.id, slug, name: slug });
			await db
				.update(projects)
				.set({
					configJson: JSON.stringify(config),
					configReceivedAt: now,
					historyBackfilledAt: now
				})
				.where(eq(projects.id, project.id));
			await db.insert(projectDays).values(
				days.map((day) => ({
					projectId: project.id,
					day,
					stagesJson,
					recordedAt: new Date(`${day}T18:00:00Z`)
				}))
			);
		};
		await addProject('semana', ['2026-12-14', '2026-12-16', '2026-12-18']);
		// Otro proyecto con historial anterior: su primer día no puede colarse.
		await addProject('antiguo', ['2026-11-02']);

		const access = await findProjectAccess(db, admin, 'semana');
		const history = await loadHistory(db, access!, admin, now);
		expect(history).toMatchObject({ kind: 'short', since: '2026-12-14' });
	});
});

// Reglas que cubrían las pruebas de `project-view` (004 y 006), ahora sobre los cargadores de 011.
describe('lib/server/report.ts · aislamiento, avisos, conteo de proyectos y tareas ocultas', () => {
	const NOW = new Date('2026-12-19T18:00:00Z');
	const RECEIVED_AT = new Date('2026-12-09T20:05:00Z');
	const LATER = new Date('2026-12-18T12:00:00Z');
	const DAY = 24 * 60 * 60 * 1000;
	const ago = (ms: number) => new Date(NOW.getTime() - ms);

	let d1: TestD1;
	let db: Db;
	let clientId: string;
	let member: AuthUser;
	let admin: AuthUser;

	beforeAll(async () => {
		d1 = await createTestD1();
		db = getDb(d1.db);
	}, 30_000);

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await resetAdminTables(d1.db);
		clientId = (await insertClient(d1.db, { slug: 'ejemplo', name: 'Cliente de ejemplo' })).id;
		const person = await insertUser(d1.db, { email: 'cliente@example.com' });
		const boss = await insertUser(d1.db, { email: 'admin@example.com', isAdmin: true });
		member = { id: person.id, email: person.email, isAdmin: false };
		admin = { id: boss.id, email: boss.email, isAdmin: true };
	});

	/** Proyecto con la config y los estados de ejemplo, del que `member` es miembro. */
	async function addSampleProject(slug: string, { joined = true } = {}) {
		const project = await insertProject(d1.db, { clientId, slug, name: slug });
		if (joined) await addMember(d1.db, project.id, member.id);
		await setProjectConfig(d1.db, project.id, sampleConfig(slug), RECEIVED_AT);
		for (const state of SAMPLE_STATES) {
			await setSpecState(d1.db, project.id, { ...state, updatedAt: RECEIVED_AT });
		}
		await db.update(projects).set({ historyBackfilledAt: NOW }).where(eq(projects.id, project.id));
		return project;
	}

	async function access(user: AuthUser, slug: string): Promise<ProjectAccess> {
		const found = await findProjectAccess(db, user, slug);
		if (!found) throw new Error(`sin acceso a ${slug}`);
		return found;
	}

	async function addDay(projectId: string, day: string, total: number, done: number) {
		const config = avancesConfigSchema.parse(sampleConfig());
		const state = dayState(
			config,
			new Map<string, SpecStateLike>([['003-carrito', { status: 'in_progress', total, done }]])
		);
		await db.insert(projectDays).values({
			projectId,
			day,
			stagesJson: JSON.stringify(state),
			recordedAt: new Date(`${day}T18:00:00Z`)
		});
	}

	async function loadAll(user: AuthUser, slug: string) {
		const project = await access(user, slug);
		const summary = await loadSummary(db, project, user, NOW);
		const stages = await loadStages(db, project, user, NOW);
		const history = await loadHistory(db, project, user, NOW);
		if (summary.kind !== 'ready' || stages.kind !== 'ready' || history.kind !== 'ready') {
			throw new Error(`sin datos: ${summary.kind}, ${stages.kind}, ${history.kind}`);
		}
		return { summary, stages, history };
	}

	const dateChanged = (projectId: string, stageName: string, from: string, at: Date) =>
		insertEvent(
			d1.db,
			projectId,
			{ type: 'date_changed', specId: null, stageName, detail: { from, to: '2027-01-10' } },
			at
		);

	const finished = (projectId: string, specId: string, at: Date) =>
		insertEvent(
			d1.db,
			projectId,
			{
				type: 'status_changed',
				specId,
				stageName: null,
				detail: { from: 'in_progress', to: 'done' }
			},
			at
		);

	it('estados, eventos, tareas y días de otro proyecto no se mezclan', async () => {
		const mine = await addSampleProject('mio');
		const other = await addSampleProject('vecino');
		await setSpecState(d1.db, mine.id, {
			specId: '001-base',
			status: 'done',
			total: 4,
			done: 4,
			updatedAt: RECEIVED_AT
		});
		await finished(mine.id, '001-base', ago(9 * DAY));
		await finished(mine.id, '002-catalogo', ago(8 * DAY));
		await addDay(mine.id, '2026-12-07', 10, 2);

		// El vecino usa los mismos ids de spec y nombres de etapa, con datos posteriores.
		for (const specId of ['001-base', '002-catalogo', '007-app']) {
			await setSpecState(d1.db, other.id, {
				specId,
				status: 'in_progress',
				total: 1000,
				done: 999,
				updatedAt: LATER,
				itemsJson: JSON.stringify([{ text: 'Tarea del vecino', done: false, phase: null }])
			});
			await finished(other.id, specId, ago(DAY));
		}
		await dateChanged(other.id, 'Venta en línea', '2025-01-01', ago(DAY));
		await addDay(other.id, '2026-10-05', 1000, 1);
		await addDay(other.id, '2026-12-11', 1000, 999);

		const { summary, stages, history } = await loadAll(admin, 'mio');

		for (const view of [summary, stages, history]) {
			expect(view.header.progress).toMatchObject({ total: 29, done: 17 });
			expect(view.header.lastUpdatedAt).toEqual(RECEIVED_AT);
			expect(JSON.stringify(view)).not.toContain('Tarea del vecino');
		}

		expect(summary.working.map((part) => part.total)).toEqual([10, 10]);
		expect(summary.recent).toMatchObject({ kind: 'ready', since: '2026-12-12', partial: false });

		const parts = stages.stages.flatMap((stage) => stage.parts);
		expect(parts.some((part) => part.total === 1000)).toBe(false);
		expect(parts.at(-1)?.status).toBe('not_started');
		expect(stages.stages.map((stage) => stage.dateNotice)).toEqual([null, null, null]);
		expect(stages.stages[0]?.finishedAt).toEqual(ago(8 * DAY));

		expect(history.weeks.map((week) => [week.week, week.total])).toEqual([
			['2026-12-07', 10],
			['2026-12-14', 29]
		]);
	});

	it('avisa un cambio de fecha de hace 29 o 30 días, no de 31, y toma el más antiguo (T70)', async () => {
		const project = await addSampleProject('fechas');
		await dateChanged(project.id, 'Base del sitio', '2026-12-15', ago(DAY));
		await dateChanged(project.id, 'Base del sitio', '2026-12-01', ago(29 * DAY));
		await dateChanged(project.id, 'Venta en línea', '2026-12-02', ago(30 * DAY));
		await dateChanged(project.id, 'Después del lanzamiento', '2026-12-03', ago(31 * DAY));

		const view = await loadStages(db, await access(member, 'fechas'), member, NOW);
		if (view.kind !== 'ready') throw new Error(view.kind);
		expect(view.stages.map((stage) => stage.dateNotice?.before ?? null)).toEqual([
			'2026-12-01',
			'2026-12-02',
			null
		]);
	});

	it('cuenta para un miembro sus proyectos y para un admin todos (T32), también sin config', async () => {
		await addSampleProject('uno');
		await addSampleProject('dos');
		await addSampleProject('ajeno', { joined: false });
		await insertProject(d1.db, { clientId, slug: 'sin-datos', name: 'Sin datos' });

		for (const [user, projectCount] of [
			[member, 2],
			[admin, 4]
		] as const) {
			const project = await access(user, 'uno');
			const views = [
				await loadReportHeader(db, project, user),
				(await loadSummary(db, project, user, NOW)).header,
				(await loadStages(db, project, user, NOW)).header,
				(await loadHistory(db, project, user, NOW)).header
			];
			expect(views.map((header) => header.project.projectCount)).toEqual(
				Array(4).fill(projectCount)
			);
		}

		const empty = await loadReportHeader(db, await access(admin, 'sin-datos'), admin);
		expect(empty).toMatchObject({ kind: 'empty', project: { projectCount: 4 } });
	});

	it('la última actualización cuenta los specs que ya no están en la config', async () => {
		const project = await addSampleProject('huerfano');
		await addDay(project.id, '2026-12-07', 10, 2);
		await setSpecState(d1.db, project.id, {
			specId: '099-quitado',
			status: 'in_progress',
			total: 100,
			done: 0,
			updatedAt: LATER
		});

		const { summary, stages, history } = await loadAll(member, 'huerfano');

		for (const view of [summary, stages, history]) {
			expect(view.header.lastUpdatedAt).toEqual(LATER);
			expect(view.header.progress).toMatchObject({ total: 29, done: 16 });
		}
		expect(stages.stages.flatMap((stage) => stage.parts)).toHaveLength(7);
		expect(summary.working).toHaveLength(3);
	});

	it('oculta las tareas ya guardadas cuando la config pasa a tecnico: true (principio III)', async () => {
		const project = await addSampleProject('oculta');
		await addDay(project.id, '2026-12-07', 10, 2);
		await setSpecState(d1.db, project.id, {
			specId: '002-catalogo',
			status: 'done',
			total: 5,
			done: 5,
			updatedAt: RECEIVED_AT,
			itemsJson: JSON.stringify([{ text: 'Texto reservado', done: true, phase: null }])
		});

		const before = await loadAll(member, 'oculta');
		expect(before.stages.stages[0]?.parts[1]?.tasks).toEqual([
			{ text: 'Texto reservado', done: true }
		]);

		const config = sampleConfig('oculta');
		const catalog = config.etapas[0]?.specs[1];
		if (catalog) catalog.tecnico = true;
		await setProjectConfig(d1.db, project.id, config, LATER);

		const after = await loadAll(member, 'oculta');
		expect(after.stages.stages[0]?.parts[1]).toMatchObject({ technical: true, tasks: null });
		expect(JSON.stringify(after)).not.toContain('Texto reservado');
	});
});
