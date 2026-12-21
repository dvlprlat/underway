// Pruebas de integración de punta a punta para US2 (T015) y US5 (T024) con D1 local,
// `runProgressEmails`, `createProgressEmailRenderer` y `progressEmail`.
import { avancesConfigSchema, type AvancesConfig } from '@avances/core';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createProjectWithClient } from '#lib/server/admin/onboarding.js';
import { resetSpec } from '#lib/server/admin/specs.js';
import { resetAdminTables } from '#lib/server/admin/test-fixtures.js';
import { readBrand } from '#lib/server/brand.js';
import { getDb, type Db } from '#lib/server/db/index.js';
import { projectDays, projects } from '#lib/server/db/schema.js';
import { createSendEmail } from '#lib/server/email/send.js';
import { recordProjectDay } from '#lib/server/history/record.js';
import { setSpecState } from '#lib/server/project-view-fixtures.js';
import {
	addMember,
	insertClient,
	insertProject,
	insertUser,
	TEST_ORIGIN,
	TEST_SECRET
} from '#lib/server/testing/access-fixtures.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { createMailbox, type Mailbox } from '#lib/server/testing/mailbox.js';
import { createProgressEmailRenderer, runProgressEmails } from './run.js';
import { enableNotifications } from './settings.js';

async function setupProject(
	db: Db,
	rawD1: D1Database,
	config: AvancesConfig,
	at: Date,
	initialSpecs: { specId: string; status: 'in_progress' | 'done'; total: number; done: number }[]
) {
	const client = await insertClient(rawD1, { slug: 'cafe', name: 'Café Tres Ríos' });
	const project = await insertProject(rawD1, {
		clientId: client.id,
		slug: config.proyecto,
		name: 'Tienda en línea'
	});
	const ana = await insertUser(rawD1, { email: 'ana@example.com' });
	await addMember(rawD1, project.id, ana.id);

	await db
		.update(projects)
		.set({ configJson: JSON.stringify(config), configReceivedAt: at })
		.where(eq(projects.id, project.id));

	for (const spec of initialSpecs) {
		await setSpecState(rawD1, project.id, { ...spec, updatedAt: at });
	}
	await recordProjectDay(db, project.id, at, () => at);
	await enableNotifications(db, project.id, { now: at });

	return { project, ana };
}

function runWithMailbox(db: Db, mailbox: Mailbox, at: Date) {
	const brand = readBrand({});
	return runProgressEmails(
		{
			db,
			render: createProgressEmailRenderer({ origin: TEST_ORIGIN, secret: TEST_SECRET, brand }),
			send: createSendEmail(mailbox, 'avances@astel.mx', brand.name),
			log: () => {}
		},
		at
	);
}

describe('US2 · Que el correo diga también lo que no salió bien (T015)', () => {
	let d1: TestD1;

	beforeAll(async () => {
		d1 = await createTestD1();
	});

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await resetAdminTables(d1.db);
	});

	it('escenarios 1 y 4: termina una parte y a la vez baja el porcentaje (72 % → 65 % por +14 tareas), dice ambas cosas, sin "avanzó" y sin redondear arriba', async () => {
		const db = getDb(d1.db);
		const mailbox = createMailbox();
		const config = avancesConfigSchema.parse({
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
		const d18 = new Date('2026-12-18T18:00:00Z');
		// Base: 9/10 + 63/90 = 72/100 = 72 %.
		const { project } = await setupProject(db, d1.db, config, d18, [
			{ specId: '001-base', status: 'in_progress', total: 10, done: 9 },
			{ specId: '002-catalogo', status: 'in_progress', total: 90, done: 63 }
		]);

		// Día 19: termina 001-base (10/10) y se agregan 14 tareas a 002-catalogo (65/104) → 75/114 = 65.78 % → 65 % (nunca 66 %).
		const d19 = new Date('2026-12-19T18:00:00Z');
		await setSpecState(d1.db, project.id, {
			specId: '001-base',
			status: 'done',
			total: 10,
			done: 10,
			updatedAt: d19
		});
		await setSpecState(d1.db, project.id, {
			specId: '002-catalogo',
			status: 'in_progress',
			total: 104,
			done: 65,
			updatedAt: d19
		});
		await recordProjectDay(db, project.id, d19, () => d19);

		await runWithMailbox(db, mailbox, new Date('2026-12-20T14:00:00Z'));
		expect(mailbox.messages).toHaveLength(1);

		const mail = mailbox.messages[0];
		for (const body of [mail.html, mail.text]) {
			expect(body).toContain('Base del sitio');
			expect(body).toContain('65 %');
			expect(body).not.toContain('66 %');
			expect(body).toContain('75 de 114 tareas');
			expect(body).toContain('El avance bajó de 72 % a 65 %.');
			expect(body).toContain('Se agregaron 14 tareas al plan.');
			expect(body.toLowerCase()).not.toContain('avanzó');
		}
	});

	it('escenario 2: una etapa cambia su fecha estimada y el correo dice la anterior y la nueva', async () => {
		const db = getDb(d1.db);
		const mailbox = createMailbox();
		const configBefore = avancesConfigSchema.parse({
			proyecto: 'tienda',
			etapas: [
				{
					nombre: 'Tienda abierta',
					fecha_estimada: '2026-12-20',
					specs: [{ id: '001-base', titulo: 'Base del sitio' }]
				}
			]
		});
		const d18 = new Date('2026-12-18T18:00:00Z');
		const { project } = await setupProject(db, d1.db, configBefore, d18, [
			{ specId: '001-base', status: 'in_progress', total: 10, done: 5 }
		]);

		const configAfter = avancesConfigSchema.parse({
			proyecto: 'tienda',
			etapas: [
				{
					nombre: 'Tienda abierta',
					fecha_estimada: '2027-01-10',
					specs: [{ id: '001-base', titulo: 'Base del sitio' }]
				}
			]
		});
		const d19 = new Date('2026-12-19T18:00:00Z');
		await db
			.update(projects)
			.set({ configJson: JSON.stringify(configAfter), configReceivedAt: d19 })
			.where(eq(projects.id, project.id));
		await recordProjectDay(db, project.id, d19, () => d19);

		await runWithMailbox(db, mailbox, new Date('2026-12-20T14:00:00Z'));
		expect(mailbox.messages).toHaveLength(1);
		const mail = mailbox.messages[0];
		expect(mail.subject).toBe('Tienda en línea: cambió la fecha de Tienda abierta');
		for (const body of [mail.html, mail.text]) {
			expect(body).toContain(
				'La fecha de Tienda abierta cambió del 20 de diciembre al 10 de enero.'
			);
		}
	});

	it('escenario 3: una parte terminada vuelve a desarrollo (+3 tareas) y el correo lo dice', async () => {
		const db = getDb(d1.db);
		const mailbox = createMailbox();
		const config = avancesConfigSchema.parse({
			proyecto: 'tienda',
			etapas: [
				{
					nombre: 'Base',
					specs: [
						{ id: '001-acceso', titulo: 'Acceso' },
						{ id: '002-carrito', titulo: 'Carrito' },
						{ id: '003-pagos', titulo: 'Pagos' }
					]
				}
			]
		});
		const d18 = new Date('2026-12-18T18:00:00Z');
		const { project } = await setupProject(db, d1.db, config, d18, [
			{ specId: '001-acceso', status: 'done', total: 10, done: 10 },
			{ specId: '002-carrito', status: 'in_progress', total: 10, done: 9 },
			{ specId: '003-pagos', status: 'in_progress', total: 80, done: 61 }
		]);

		// Día 19: Acceso vuelve a desarrollo con +3 tareas; Carrito termina.
		const d19 = new Date('2026-12-19T18:00:00Z');
		await setSpecState(d1.db, project.id, {
			specId: '001-acceso',
			status: 'in_progress',
			total: 13,
			done: 10,
			updatedAt: d19
		});
		await setSpecState(d1.db, project.id, {
			specId: '002-carrito',
			status: 'done',
			total: 10,
			done: 10,
			updatedAt: d19
		});
		await recordProjectDay(db, project.id, d19, () => d19);

		await runWithMailbox(db, mailbox, new Date('2026-12-20T14:00:00Z'));
		expect(mailbox.messages).toHaveLength(1);
		const mail = mailbox.messages[0];
		for (const body of [mail.html, mail.text]) {
			expect(body).toContain('Acceso volvió a desarrollo: se agregaron 3 tareas.');
			expect(body).not.toContain('no porque se deshiciera trabajo');
		}
	});

	it('escenario 5: bajada de 80 % a 74 % sale sola; bajada de 62 % a 61 % no sale y el siguiente correo la cuenta', async () => {
		const db = getDb(d1.db);
		const mailbox = createMailbox();
		const configBig = avancesConfigSchema.parse({
			proyecto: 'tienda-bajada',
			etapas: [
				{
					nombre: 'Base',
					specs: [
						{ id: '001-base', titulo: 'Base' },
						{ id: '002-nueva', titulo: 'Parte nueva' }
					]
				}
			]
		});
		const d18 = new Date('2026-12-18T18:00:00Z');
		// Base: 300/375 = 80 %.
		const { project: pBig } = await setupProject(db, d1.db, configBig, d18, [
			{ specId: '001-base', status: 'in_progress', total: 375, done: 300 }
		]);

		// Día 19: entra 002-nueva con 30 tareas → 300/405 = 74 %. Nada termina.
		const d19 = new Date('2026-12-19T18:00:00Z');
		await setSpecState(d1.db, pBig.id, {
			specId: '002-nueva',
			status: 'in_progress',
			total: 30,
			done: 0,
			updatedAt: d19
		});
		await recordProjectDay(db, pBig.id, d19, () => d19);

		await runWithMailbox(db, mailbox, new Date('2026-12-20T14:00:00Z'));
		expect(mailbox.messages).toHaveLength(1);
		expect(mailbox.messages[0].subject).toBe('Tienda en línea: el avance bajó a 74 %');
		expect(mailbox.messages[0].text).toContain('El avance bajó de 80 % a 74 %');
		expect(mailbox.messages[0].text).toContain('Se agregaron 30 tareas al plan.');

		// Ahora probamos bajada pequeña: 62 % → 61 % (no sale); al día siguiente termina una parte
		// mientras el porcentaje sigue por debajo de 62 % → ese correo cuenta la bajada desde 62 %.
		await resetAdminTables(d1.db);
		mailbox.clear();

		const configSmall = avancesConfigSchema.parse({
			proyecto: 'tienda-chica',
			etapas: [
				{
					nombre: 'Base',
					specs: [
						{ id: '001-base', titulo: 'Base' },
						{ id: '002-otra', titulo: 'Otra parte' }
					]
				}
			]
		});
		// Base: 9/10 + 53/90 = 62/100 = 62 %.
		const { project: pSmall } = await setupProject(db, d1.db, configSmall, d18, [
			{ specId: '001-base', status: 'in_progress', total: 10, done: 9 },
			{ specId: '002-otra', status: 'in_progress', total: 90, done: 53 }
		]);

		// Día 19: se agregan 2 tareas en 002-otra → 62/102 = 60.78 % → 60 % (bajada de 2 < 5).
		// Con 1 tarea agregada → 62/101 = 61.38 % → 61 % (bajada de 1 < 5).
		await setSpecState(d1.db, pSmall.id, {
			specId: '002-otra',
			status: 'in_progress',
			total: 91,
			done: 53,
			updatedAt: d19
		});
		await recordProjectDay(db, pSmall.id, d19, () => d19);

		// Día 20: no sale correo y la línea base sigue en 62 %.
		await runWithMailbox(db, mailbox, new Date('2026-12-20T14:00:00Z'));
		expect(mailbox.messages).toHaveLength(0);

		// Día 20 tarde: termina 001-base (+1 hecha) y se agregan 3 tareas más a 002-otra → 63/104 = 60 %.
		const d20Pm = new Date('2026-12-20T20:00:00Z');
		await setSpecState(d1.db, pSmall.id, {
			specId: '001-base',
			status: 'done',
			total: 10,
			done: 10,
			updatedAt: d20Pm
		});
		await setSpecState(d1.db, pSmall.id, {
			specId: '002-otra',
			status: 'in_progress',
			total: 94,
			done: 53,
			updatedAt: d20Pm
		});
		await recordProjectDay(db, pSmall.id, d20Pm, () => d20Pm);

		// Día 21: sale correo que anuncia Base y cuenta la bajada acumulada desde 62 % a 60 % (+4 tareas).
		await runWithMailbox(db, mailbox, new Date('2026-12-21T14:00:00Z'));
		expect(mailbox.messages).toHaveLength(1);
		const msg = mailbox.messages[0];
		expect(msg.text).toContain('El avance bajó de 62 % a 60 %.');
		expect(msg.text).toContain('Se agregaron 4 tareas al plan.');
	});

	it('T2-1: si se desmarcan tareas en una parte (A 5/10→3/12, B 4/10→5/10), nunca dice "no porque se deshiciera trabajo" y avisa las desmarcadas', async () => {
		const db = getDb(d1.db);
		const mailbox = createMailbox();
		const config = avancesConfigSchema.parse({
			proyecto: 'tienda-deshecho',
			etapas: [
				{
					nombre: 'Base',
					specs: [
						{ id: '001-a', titulo: 'Parte A' },
						{ id: '002-b', titulo: 'Parte B' }
					]
				}
			]
		});
		const d18 = new Date('2026-12-18T18:00:00Z');
		// Base: 5/10 + 4/10 = 9/20 = 45 %.
		const { project } = await setupProject(db, d1.db, config, d18, [
			{ specId: '001-a', status: 'in_progress', total: 10, done: 5 },
			{ specId: '002-b', status: 'in_progress', total: 10, done: 4 }
		]);

		// Día 19: A queda en 3/12 (-2 hechas, +2 tareas) y B en 5/10 (+1 hecha) → 8/22 = 36 %.
		const d19 = new Date('2026-12-19T18:00:00Z');
		await setSpecState(d1.db, project.id, {
			specId: '001-a',
			status: 'in_progress',
			total: 12,
			done: 3,
			updatedAt: d19
		});
		await setSpecState(d1.db, project.id, {
			specId: '002-b',
			status: 'in_progress',
			total: 10,
			done: 5,
			updatedAt: d19
		});
		await recordProjectDay(db, project.id, d19, () => d19);

		await runWithMailbox(db, mailbox, new Date('2026-12-20T14:00:00Z'));
		expect(mailbox.messages).toHaveLength(1);
		const mail = mailbox.messages[0];
		expect(mail.subject).toBe('Tienda en línea: el avance bajó a 36 %');
		for (const body of [mail.html, mail.text]) {
			expect(body).toContain('Se desmarcaron 2 tareas.');
			expect(body).not.toContain('no porque se deshiciera trabajo');
		}
	});
});

describe('US5 · Sin inundar a nadie (T024)', () => {
	let d1: TestD1;

	beforeAll(async () => {
		d1 = await createTestD1();
	});

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await resetAdminTables(d1.db);
	});

	it('escenario 1: diez avances en un día que terminan tres partes generan un solo correo con las tres', async () => {
		const db = getDb(d1.db);
		const mailbox = createMailbox();
		const config = avancesConfigSchema.parse({
			proyecto: 'tienda-diez',
			etapas: [
				{
					nombre: 'Tienda abierta',
					specs: [
						{ id: '001-base', titulo: 'Base del sitio' },
						{ id: '002-catalogo', titulo: 'Catálogo' },
						{ id: '003-carrito', titulo: 'Carrito' },
						{ id: '004-pagos', titulo: 'Pagos' }
					]
				}
			]
		});
		const d18 = new Date('2026-12-18T18:00:00Z');
		const { project } = await setupProject(db, d1.db, config, d18, [
			{ specId: '001-base', status: 'in_progress', total: 5, done: 1 },
			{ specId: '002-catalogo', status: 'in_progress', total: 5, done: 1 },
			{ specId: '003-carrito', status: 'in_progress', total: 5, done: 1 },
			{ specId: '004-pagos', status: 'in_progress', total: 5, done: 1 }
		]);

		// Diez avances a lo largo del 19 de diciembre (hora de México).
		const steps: {
			hourUtc: number;
			specId: string;
			status: 'in_progress' | 'done';
			done: number;
		}[] = [
			{ hourUtc: 15, specId: '001-base', status: 'in_progress', done: 2 },
			{ hourUtc: 16, specId: '001-base', status: 'in_progress', done: 4 },
			{ hourUtc: 17, specId: '001-base', status: 'done', done: 5 },
			{ hourUtc: 18, specId: '002-catalogo', status: 'in_progress', done: 3 },
			{ hourUtc: 19, specId: '002-catalogo', status: 'in_progress', done: 4 },
			{ hourUtc: 20, specId: '002-catalogo', status: 'done', done: 5 },
			{ hourUtc: 21, specId: '003-carrito', status: 'in_progress', done: 2 },
			{ hourUtc: 22, specId: '003-carrito', status: 'in_progress', done: 4 },
			{ hourUtc: 23, specId: '003-carrito', status: 'done', done: 5 },
			{ hourUtc: 24, specId: '004-pagos', status: 'in_progress', done: 3 }
		];
		for (const step of steps) {
			const at = new Date(Date.UTC(2026, 11, 19, step.hourUtc, 0, 0));
			await setSpecState(d1.db, project.id, {
				specId: step.specId,
				status: step.status,
				total: 5,
				done: step.done,
				updatedAt: at
			});
			await recordProjectDay(db, project.id, at, () => at);
		}

		// Las corridas de las 8:00, 9:00, 10:00 y 11:00 MX mandan en total un solo correo.
		for (const utcHour of [14, 15, 16, 17]) {
			await runWithMailbox(db, mailbox, new Date(Date.UTC(2026, 11, 20, utcHour, 0, 0)));
		}
		expect(mailbox.messages).toHaveLength(1);
		const mail = mailbox.messages[0];
		expect(mail.subject).toBe('Tienda en línea: terminaron 3 partes');
		for (const body of [mail.html, mail.text]) {
			expect(body).toContain('Base del sitio');
			expect(body).toContain('Catálogo');
			expect(body).toContain('Carrito');
			expect(body).not.toContain('Pagos');
		}
	});

	it('escenario 2: una parte que termina y vuelve a desarrollo el mismo día no se anuncia como terminada', async () => {
		const db = getDb(d1.db);
		const mailbox = createMailbox();
		const config = avancesConfigSchema.parse({
			proyecto: 'tienda-reabre',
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
		const d18 = new Date('2026-12-18T18:00:00Z');
		const { project } = await setupProject(db, d1.db, config, d18, [
			{ specId: '001-base', status: 'in_progress', total: 10, done: 8 },
			{ specId: '002-catalogo', status: 'in_progress', total: 10, done: 8 }
		]);

		// 19 a las 10:00 MX: 001-base termina.
		const d19Am = new Date('2026-12-19T16:00:00Z');
		await setSpecState(d1.db, project.id, {
			specId: '001-base',
			status: 'done',
			total: 10,
			done: 10,
			updatedAt: d19Am
		});
		await recordProjectDay(db, project.id, d19Am, () => d19Am);

		// 19 a las 15:00 MX: 001-base vuelve a desarrollo (se agregaron 2 tareas), sin otros hitos.
		const d19Pm = new Date('2026-12-19T21:00:00Z');
		await setSpecState(d1.db, project.id, {
			specId: '001-base',
			status: 'in_progress',
			total: 12,
			done: 10,
			updatedAt: d19Pm
		});
		await recordProjectDay(db, project.id, d19Pm, () => d19Pm);

		// Al cierre del 19, 001-base sigue en desarrollo (18/22 = 81 % vs 16/20 = 80 %) → 0 correos.
		await runWithMailbox(db, mailbox, new Date('2026-12-20T14:00:00Z'));
		expect(mailbox.messages).toHaveLength(0);

		// Al día siguiente (20), 002-catalogo termina mientras 001-base sigue en desarrollo:
		// el correo anuncia solo Catálogo y nunca Base del sitio.
		const d20Pm = new Date('2026-12-20T20:00:00Z');
		await setSpecState(d1.db, project.id, {
			specId: '002-catalogo',
			status: 'done',
			total: 10,
			done: 10,
			updatedAt: d20Pm
		});
		await recordProjectDay(db, project.id, d20Pm, () => d20Pm);

		await runWithMailbox(db, mailbox, new Date('2026-12-21T14:00:00Z'));
		expect(mailbox.messages).toHaveLength(1);
		expect(mailbox.messages[0].text).toContain('Catálogo');
		expect(mailbox.messages[0].text).not.toContain('Base del sitio');
	});

	it('escenario 3: la primera carga de un proyecto guiado y la primera después de encender fijan la línea base sin mandar correo', async () => {
		const db = getDb(d1.db);
		const mailbox = createMailbox();
		const admin = await insertUser(d1.db, { email: 'admin@example.com', isAdmin: true });
		const ana = await insertUser(d1.db, { email: 'ana@example.com' });

		// Caso A: proyecto creado por alta guiada (encendido con línea base vacía).
		const d18 = new Date('2026-12-18T18:00:00Z');
		const created = await createProjectWithClient(
			{ db, now: () => d18 },
			{ client: { newName: 'Café Tres Ríos' }, name: 'Tienda guiada', changedBy: admin.id }
		);
		const [guided] = await db.select().from(projects).where(eq(projects.slug, created.slug));
		await addMember(d1.db, guided.id, ana.id);

		// Caso B: proyecto sin config al que se le encienden los correos antes de su primera carga.
		const client2 = await insertClient(d1.db, { slug: 'clinica', name: 'Clínica Norte' });
		const manual = await insertProject(d1.db, {
			clientId: client2.id,
			slug: 'portal-citas',
			name: 'Portal de citas'
		});
		await addMember(d1.db, manual.id, ana.id);
		await enableNotifications(db, manual.id, { changedBy: admin.id, now: d18 });

		// Primera carga de ambos el día 19 con partes ya terminadas.
		const d19 = new Date('2026-12-19T18:00:00Z');
		for (const proj of [guided, manual]) {
			const cfg = avancesConfigSchema.parse({
				proyecto: proj.slug,
				etapas: [
					{
						nombre: 'Base',
						specs: [
							{ id: '001-base', titulo: 'Base del sitio' },
							{ id: '002-nueva', titulo: 'Catálogo nuevo' },
							{ id: '003-pagos', titulo: 'Pagos' }
						]
					}
				]
			});
			await db
				.update(projects)
				.set({ configJson: JSON.stringify(cfg), configReceivedAt: d19 })
				.where(eq(projects.id, proj.id));
			await setSpecState(d1.db, proj.id, {
				specId: '001-base',
				status: 'done',
				total: 10,
				done: 10,
				updatedAt: d19
			});
			await setSpecState(d1.db, proj.id, {
				specId: '002-nueva',
				status: 'in_progress',
				total: 10,
				done: 2,
				updatedAt: d19
			});
			await setSpecState(d1.db, proj.id, {
				specId: '003-pagos',
				status: 'in_progress',
				total: 10,
				done: 0,
				updatedAt: d19
			});
			await recordProjectDay(db, proj.id, d19, () => d19);
		}

		// Día 20 a las 8:00 MX: la primera carga solo establece la línea base → 0 correos.
		await runWithMailbox(db, mailbox, new Date('2026-12-20T14:00:00Z'));
		expect(mailbox.messages).toHaveLength(0);

		// Día 20 tarde: termina 002-nueva en el proyecto guiado → día 21 anuncia solo 002-nueva.
		const d20Pm = new Date('2026-12-20T20:00:00Z');
		await setSpecState(d1.db, guided.id, {
			specId: '002-nueva',
			status: 'done',
			total: 10,
			done: 10,
			updatedAt: d20Pm
		});
		await recordProjectDay(db, guided.id, d20Pm, () => d20Pm);

		await runWithMailbox(db, mailbox, new Date('2026-12-21T14:00:00Z'));
		expect(mailbox.messages).toHaveLength(1);
		expect(mailbox.messages[0].text).toContain('Catálogo nuevo');
		expect(mailbox.messages[0].text).not.toContain('Base del sitio');
	});

	it('escenario 4: borrar el avance guardado de una parte (resetSpec) no cuenta como hito ni como bajada', async () => {
		const db = getDb(d1.db);
		const mailbox = createMailbox();
		const config = avancesConfigSchema.parse({
			proyecto: 'tienda-reset',
			etapas: [
				{
					nombre: 'Base',
					specs: [
						{ id: '001-base', titulo: 'Base del sitio' },
						{ id: '002-catalogo', titulo: 'Catálogo' },
						{ id: '003-carrito', titulo: 'Carrito' }
					]
				}
			]
		});
		const d18 = new Date('2026-12-18T18:00:00Z');
		const { project } = await setupProject(db, d1.db, config, d18, [
			{ specId: '001-base', status: 'done', total: 10, done: 10 },
			{ specId: '002-catalogo', status: 'in_progress', total: 10, done: 5 },
			{ specId: '003-carrito', status: 'in_progress', total: 10, done: 5 }
		]);

		// Día 19: quien administra borra el avance de 001-base (de 66 % pasa a 50 % sin ella).
		const d19 = new Date('2026-12-19T18:00:00Z');
		await resetSpec(
			{
				db,
				now: () => d19,
				recordDay: (targetDb, projectId, at) => recordProjectDay(targetDb, projectId, at, () => at)
			},
			'tienda-reset',
			'001-base'
		);

		// Día 20: no sale correo (ni bajada falsa ni "volvió a desarrollo").
		await runWithMailbox(db, mailbox, new Date('2026-12-20T14:00:00Z'));
		expect(mailbox.messages).toHaveLength(0);

		// Día 20 tarde: termina 002-catalogo → día 21 anuncia solo Catálogo sin mención falsa a Base.
		const d20Pm = new Date('2026-12-20T20:00:00Z');
		await setSpecState(d1.db, project.id, {
			specId: '002-catalogo',
			status: 'done',
			total: 10,
			done: 10,
			updatedAt: d20Pm
		});
		await recordProjectDay(db, project.id, d20Pm, () => d20Pm);

		await runWithMailbox(db, mailbox, new Date('2026-12-21T14:00:00Z'));
		expect(mailbox.messages).toHaveLength(1);
		expect(mailbox.messages[0].text).toContain('Catálogo');
		expect(mailbox.messages[0].text).not.toContain('Base del sitio');
	});

	it('escenario 5: martes con 6 avances y 2 partes terminadas → miércoles 8:00 MX 1 correo; miércoles sin novedades → jueves 0 correos (incluye patrón --ayer)', async () => {
		const db = getDb(d1.db);
		const mailbox = createMailbox();
		const config = avancesConfigSchema.parse({
			proyecto: 'tienda-martes',
			etapas: [
				{
					nombre: 'Base',
					specs: [
						{ id: '001-base', titulo: 'Base del sitio' },
						{ id: '002-catalogo', titulo: 'Catálogo' },
						{ id: '003-carrito', titulo: 'Carrito' }
					]
				}
			]
		});
		// Lunes 14 de diciembre de 2026: línea base.
		const mon = new Date('2026-12-14T18:00:00Z');
		const { project } = await setupProject(db, d1.db, config, mon, [
			{ specId: '001-base', status: 'in_progress', total: 6, done: 1 },
			{ specId: '002-catalogo', status: 'in_progress', total: 6, done: 1 },
			{ specId: '003-carrito', status: 'in_progress', total: 6, done: 1 }
		]);

		// Seis avances registrados el miércoles y fechados como martes (como `--ayer` de T014).
		const wedMorningPush = new Date('2026-12-16T13:00:00Z');
		const sixSteps: { specId: string; status: 'in_progress' | 'done'; done: number }[] = [
			{ specId: '001-base', status: 'in_progress', done: 3 },
			{ specId: '001-base', status: 'in_progress', done: 5 },
			{ specId: '001-base', status: 'done', done: 6 },
			{ specId: '002-catalogo', status: 'in_progress', done: 3 },
			{ specId: '002-catalogo', status: 'in_progress', done: 5 },
			{ specId: '002-catalogo', status: 'done', done: 6 }
		];
		for (const [idx, step] of sixSteps.entries()) {
			const at = new Date(wedMorningPush.getTime() + idx * 60_000);
			await setSpecState(d1.db, project.id, {
				specId: step.specId,
				status: step.status,
				total: 6,
				done: step.done,
				updatedAt: at
			});
			await recordProjectDay(db, project.id, at, () => at);
		}
		// Mismo efecto que `demo-data --ayer`: fecha la fila de hoy (`2026-12-16`) como ayer (`2026-12-15`, martes).
		await db
			.update(projectDays)
			.set({ day: '2026-12-15' })
			.where(and(eq(projectDays.projectId, project.id), eq(projectDays.day, '2026-12-16')));

		// Miércoles 16 de diciembre, 8:00 MX (14:00 UTC): sale 1 correo con las 2 partes terminadas el martes.
		await runWithMailbox(db, mailbox, new Date('2026-12-16T14:00:00Z'));
		expect(mailbox.messages).toHaveLength(1);
		const wedMail = mailbox.messages[0];
		expect(wedMail.subject).toBe('Tienda en línea: terminaron 2 partes');
		expect(wedMail.text).toContain('Novedades del martes 15 de diciembre.');
		expect(wedMail.text).toContain('Base del sitio');
		expect(wedMail.text).toContain('Catálogo');
		expect(wedMail.text).not.toContain('Carrito');

		// Miércoles sin novedades → jueves 17 de diciembre a las 8:00 MX: no sale ningún correo.
		await runWithMailbox(db, mailbox, new Date('2026-12-17T14:00:00Z'));
		expect(mailbox.messages).toHaveLength(1);
	});
});
