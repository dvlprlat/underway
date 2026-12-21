// Pruebas de `/admin/proyectos/[slug]/ajustes` (spec 012, T019, FR-014, FR-024; inventario filas 6, 8, 9, 24, 25).
import { avancesConfigSchema, dayState } from '@avances/core';
import { isActionFailure, isHttpError, isRedirect } from '@sveltejs/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import { m } from '#lib/paraglide/messages.js';
import type {
	AdminActionConfirm,
	AdminActionFailure,
	AdminActionSuccess
} from '#lib/server/admin/page.js';
import {
	adminPageEvent,
	adminUser,
	resetAdminTables,
	viewerUser
} from '#lib/server/admin/test-fixtures.js';
import { getDb } from '#lib/server/db/index.js';
import { notificationOptouts, projectDays } from '#lib/server/db/schema.js';
import { optOutProject } from '#lib/server/notifications/optout.js';
import { runProgressEmails } from '#lib/server/notifications/run.js';
import { loadNotificationSettings } from '#lib/server/notifications/settings.js';
import { sampleConfig, setProjectConfig, setSpecState } from '#lib/server/project-view-fixtures.js';
import {
	addMember,
	fillTestEnv,
	insertClient,
	insertProject,
	insertUser
} from '#lib/server/testing/access-fixtures.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import type { PageData } from './$types.js';
import { actions, load } from './+page.server.js';
import Page from './+page.svelte';

const brand = { name: 'Underway', hasLogo: false };
type Loaded = Omit<PageData, 'brand' | 'adminEmail'>;

describe('/admin/proyectos/[slug]/ajustes', () => {
	let d1: TestD1;
	const mailbox = createMailbox();

	beforeAll(async () => {
		d1 = await createTestD1();
	});

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await resetAdminTables(d1.db);
		fillTestEnv({ db: d1.db, mailbox });
	});

	const loadPage = async (admin: Awaited<ReturnType<typeof adminUser>>, slug: string) =>
		(await load(
			adminPageEvent({
				user: admin,
				path: `/admin/proyectos/${slug}/ajustes`,
				params: { slug }
			}) as Parameters<typeof load>[0]
		)) as Loaded;

	const runAction = <K extends keyof typeof actions>(
		admin: Awaited<ReturnType<typeof adminUser>>,
		slug: string,
		name: K,
		fields: Record<string, string>
	) =>
		actions[name](
			adminPageEvent({
				user: admin,
				path: `/admin/proyectos/${slug}/ajustes`,
				params: { slug },
				action: name,
				fields
			}) as Parameters<(typeof actions)[K]>[0]
		);

	it('proyecto sin estrenar: muestra el campo de dirección, la cambia con 303 y valida errores en el campo', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café Tres Ríos' });
		await insertProject(d1.db, { clientId: client.id, slug: 'tienda', name: 'Tienda en línea' });
		await insertProject(d1.db, { clientId: client.id, slug: 'ocupada', name: 'Otra' });

		const data = await loadPage(admin, 'tienda');
		expect(data.isUntouched).toBe(true);
		const rendered = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email },
			form: null
		});
		expect(rendered.html).toContain('action="?/cambiarDireccion"');
		expect(rendered.text).toContain(m.admin_settings_slug_editable_help());
		expect(rendered.html).toContain('href="/admin/clientes"');
		expect(rendered.html).not.toContain('style=');

		// Dirección ocupada → 409 en campo slug con sugerencia
		const taken: unknown = await runAction(admin, 'tienda', 'cambiarDireccion', {
			slug: 'ocupada'
		});
		expect(isActionFailure(taken)).toBe(true);
		if (isActionFailure(taken)) {
			const failure = taken.data as unknown as AdminActionFailure;
			expect(taken.status).toBe(409);
			expect(failure.errors?.slug).toContain('ocupada-2');
			expect(failure.values?.slug).toBe('ocupada');
		}

		// Misma dirección → ok sin cambios
		const same = (await runAction(admin, 'tienda', 'cambiarDireccion', {
			slug: 'tienda'
		})) as AdminActionSuccess;
		expect(same).toEqual({
			action: 'cambiarDireccion',
			ok: true,
			message: m.admin_slug_unchanged()
		});

		// Dirección nueva → 303 a la ruta con la nueva dirección
		await expect(
			runAction(admin, 'tienda', 'cambiarDireccion', {
				projectId: data.project.id,
				slug: 'tienda-nueva'
			})
		).rejects.toSatisfy(
			(err: unknown) =>
				isRedirect(err) &&
				err.status === 303 &&
				err.location === '/admin/proyectos/tienda-nueva/ajustes'
		);
		// m1: doble clic a la dirección vieja con el mismo projectId → 303 a la nueva
		await expect(
			runAction(admin, 'tienda', 'cambiarDireccion', {
				projectId: data.project.id,
				slug: 'tienda-nueva'
			})
		).rejects.toSatisfy(
			(err: unknown) =>
				isRedirect(err) &&
				err.status === 303 &&
				err.location === '/admin/proyectos/tienda-nueva/ajustes'
		);
		// Con dirección de otro proyecto o sin projectId → 404 (no adivina)
		const wrongTarget: unknown = await runAction(admin, 'tienda', 'cambiarDireccion', {
			projectId: data.project.id,
			slug: 'ocupada'
		});
		expect(isActionFailure(wrongTarget) && wrongTarget.status).toBe(404);
		const after = await loadPage(admin, 'tienda-nueva');
		expect(after.project.slug).toBe('tienda-nueva');
	});

	it('proyecto con uso (persona agregada): la dirección queda fija y explica por qué', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		const proj = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda en línea'
		});
		const person = await insertUser(d1.db, { email: 'cliente@example.com' });
		await addMember(d1.db, proj.id, person.id);

		const data = await loadPage(admin, 'tienda');
		expect(data.isUntouched).toBe(false);
		const { html, text } = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email },
			form: null
		});
		expect(html).not.toContain('action="?/cambiarDireccion"');
		expect(text).toContain('avances.astel.mx/p/tienda');
		expect(text).toContain(m.admin_settings_slug_locked_help());

		const blocked: unknown = await runAction(admin, 'tienda', 'cambiarDireccion', {
			slug: 'otro-slug'
		});
		expect(isActionFailure(blocked) && blocked.status).toBe(409);
	});

	it('renombrar, terminar, reabrir y borrar avance de una parte (registrando el día en project_days)', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		const proj = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda'
		});
		const at = new Date('2026-12-19T18:00:00Z');
		await setProjectConfig(d1.db, proj.id, sampleConfig('tienda'), at);
		await setSpecState(d1.db, proj.id, {
			specId: '001-base',
			status: 'in_progress',
			total: 10,
			done: 4,
			updatedAt: at
		});
		await d1.db
			.prepare('UPDATE spec_states SET branch = ? WHERE project_id = ? AND spec_id = ?')
			.bind('001-base', proj.id, '001-base')
			.run();

		const renamed = (await runAction(admin, 'tienda', 'renombrarProyecto', {
			name: 'Tienda en línea'
		})) as AdminActionSuccess;
		expect(renamed.ok).toBe(true);

		const finished = (await runAction(admin, 'tienda', 'cambiarEstado', {
			status: 'finished'
		})) as AdminActionSuccess;
		expect(finished.ok).toBe(true);
		const dataFinished = await loadPage(admin, 'tienda');
		expect(dataFinished.project.status).toBe('finished');
		const finishedHtml = renderHtml(Page, {
			data: { ...dataFinished, brand, adminEmail: admin.email },
			form: null
		});
		expect(finishedHtml.text).toContain(m.admin_project_reopen());
		expect(finishedHtml.text).toContain('001-base');
		expect(finishedHtml.text).toContain('En desarrollo');
		expect(finishedHtml.text).toContain('rama 001-base');
		expect(finishedHtml.html).toContain('Borrar avance<span class="sr-only"> de ');

		const reopened = (await runAction(admin, 'tienda', 'cambiarEstado', {
			status: 'active'
		})) as AdminActionSuccess;
		expect(reopened.ok).toBe(true);

		// Borrar avance: paso 1 pide confirmación, paso 2 borra spec_states y escribe project_days.
		const step1 = (await runAction(admin, 'tienda', 'reiniciarSpec', {
			specId: '001-base'
		})) as AdminActionConfirm;
		expect(step1.confirm.title).toBe('Borrar el avance de 001-base');
		expect(step1.confirm.confirmLabel).toBe('Sí, borrar');

		const step2 = (await runAction(admin, 'tienda', 'reiniciarSpec', {
			specId: '001-base',
			confirmar: 'si'
		})) as AdminActionSuccess;
		expect(step2.ok).toBe(true);

		const days = (
			await d1.db
				.prepare('SELECT project_id, day FROM project_days WHERE project_id = ?')
				.bind(proj.id)
				.all<{ project_id: string; day: string }>()
		).results;
		expect(days).toHaveLength(1);

		const afterReset = await loadPage(admin, 'tienda');
		expect(afterReset.specs).toEqual([]);
	});

	it('proyecto inexistente responde 404', async () => {
		const admin = await adminUser(d1.db);
		await expect(loadPage(admin, 'no-existe')).rejects.toSatisfy(
			(err: unknown) => isHttpError(err) && err.status === 404
		);
	});

	it('correos-encender y correos-apagar: fija línea base (lo anterior no se anuncia), conserva bajas, registra T179 y bloquea viewer/anónimo (T020)', async () => {
		const db = getDb(d1.db);
		const admin = await adminUser(d1.db, 'admin@example.com');
		const viewer = await viewerUser(d1.db, 'cliente@example.com');
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café Tres Ríos' });
		const proj = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda en línea'
		});
		await addMember(d1.db, proj.id, viewer.id);

		// Avance previo al encendido: 001-base ya terminada ayer.
		const yesterday = new Date('2026-12-19T18:00:00Z');
		const cfg = avancesConfigSchema.parse(sampleConfig('tienda'));
		await setProjectConfig(d1.db, proj.id, cfg, yesterday);
		await setSpecState(d1.db, proj.id, {
			specId: '001-base',
			status: 'done',
			total: 4,
			done: 4,
			updatedAt: yesterday
		});
		const yesterdayState = dayState(
			cfg,
			new Map([['001-base', { status: 'done', total: 4, done: 4 }]])
		);
		await db.insert(projectDays).values({
			projectId: proj.id,
			day: '2026-12-19',
			stagesJson: JSON.stringify(yesterdayState),
			recordedAt: yesterday
		});

		// Viewer → 404; sin sesión → 303 a /login.
		await expect(
			actions['correos-encender'](
				adminPageEvent({
					user: viewer,
					path: '/admin/proyectos/tienda/ajustes',
					params: { slug: 'tienda' },
					action: 'correos-encender'
				}) as Parameters<(typeof actions)['correos-encender']>[0]
			)
		).rejects.toSatisfy((err: unknown) => isHttpError(err) && err.status === 404);

		await expect(
			actions['correos-apagar'](
				adminPageEvent({
					user: null,
					path: '/admin/proyectos/tienda/ajustes',
					params: { slug: 'tienda' },
					action: 'correos-apagar'
				}) as Parameters<(typeof actions)['correos-apagar']>[0]
			)
		).rejects.toSatisfy((err: unknown) => isRedirect(err) && err.status === 303);

		// Estado inicial apagado y orden de secciones: Cliente → Correos de avance → Terminar.
		const initial = await loadPage(admin, 'tienda');
		expect(initial.notificationsEnabled).toBe(false);
		const offView = renderHtml(Page, {
			data: { ...initial, brand, adminEmail: admin.email },
			form: null
		});
		expect(offView.text).toContain('Apagados.');
		expect(offView.html).toContain('action="?/correos-encender"');
		expect(offView.html.indexOf(m.admin_settings_client_heading())).toBeLessThan(
			offView.html.indexOf(m.admin_notify_heading())
		);
		expect(offView.html.indexOf(m.admin_notify_heading())).toBeLessThan(
			offView.html.indexOf(m.admin_settings_finish_heading())
		);

		// Encender: registra T179, guarda changedBy y fija la línea base (lo de ayer no se anuncia).
		const logs: string[] = [];
		const logSpy = vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
			logs.push(args.map(String).join(' '));
		});
		const enabledRes = (await runAction(
			admin,
			'tienda',
			'correos-encender',
			{}
		)) as AdminActionSuccess;
		logSpy.mockRestore();

		expect(enabledRes).toEqual({
			action: 'correos-encender',
			ok: true,
			message: m.admin_notify_turned_on({ project: 'Tienda en línea' })
		});
		expect(
			logs.some(
				(line) =>
					line.includes('acción=correos-encender') &&
					line.includes(`admin=${admin.id}`) &&
					line.includes('proyecto=tienda') &&
					line.includes('resultado=ok')
			)
		).toBe(true);
		expect(logs.join('\n')).not.toContain('admin@example.com');

		const settingsOn = await loadNotificationSettings(db, proj.id);
		expect(settingsOn.enabled).toBe(true);
		expect(settingsOn.changedBy).toBe(admin.id);
		expect(settingsOn.baseline).not.toBeNull();

		// Correr hoy a las 8:00: lo que ya estaba terminado antes de encender NO se anuncia.
		const runResult = await runProgressEmails(
			{
				db,
				send: async () => {}
			},
			new Date('2026-12-20T14:00:00Z')
		);
		expect(runResult.sent).toBe(0);
		expect(runResult.decided).toBe(0);

		// Registrar una baja y luego apagar: la baja se conserva.
		await optOutProject(db, { userId: viewer.id, projectId: proj.id, source: 'link' });
		const disabledRes = (await runAction(
			admin,
			'tienda',
			'correos-apagar',
			{}
		)) as AdminActionSuccess;
		expect(disabledRes).toEqual({
			action: 'correos-apagar',
			ok: true,
			message: m.admin_notify_turned_off({ project: 'Tienda en línea' })
		});

		const settingsOff = await loadNotificationSettings(db, proj.id);
		expect(settingsOff.enabled).toBe(false);
		expect(settingsOff.changedBy).toBe(admin.id);
		expect(await db.select().from(notificationOptouts)).toHaveLength(1);

		// El aviso de estado se pinta con role="status" en la página.
		const afterOff = await loadPage(admin, 'tienda');
		const bannerView = renderHtml(Page, {
			data: { ...afterOff, brand, adminEmail: admin.email },
			form: disabledRes
		});
		expect(bannerView.html).toContain('role="status"');
		expect(bannerView.text).toContain(m.admin_notify_turned_off({ project: 'Tienda en línea' }));
	});

	it('T2-4: un segundo POST a correos-encender con correos ya encendidos no reinicia la línea base ni pierde el hito pendiente', async () => {
		const db = getDb(d1.db);
		const admin = await adminUser(d1.db, 'admin@example.com');
		const viewer = await viewerUser(d1.db, 'cliente@example.com');
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café Tres Ríos' });
		const proj = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda en línea'
		});
		await addMember(d1.db, proj.id, viewer.id);

		const day18 = new Date('2026-12-18T18:00:00Z');
		const cfg = avancesConfigSchema.parse(sampleConfig('tienda'));
		await setProjectConfig(d1.db, proj.id, cfg, day18);
		await setSpecState(d1.db, proj.id, {
			specId: '001-base',
			status: 'in_progress',
			total: 4,
			done: 2,
			updatedAt: day18
		});

		// Primer encendido el 18: fija línea base con 001-base en 2/4.
		vi.useFakeTimers({ toFake: ['Date'] });
		try {
			vi.setSystemTime(day18);
			await runAction(admin, 'tienda', 'correos-encender', {});
			const initialBaseline = await loadNotificationSettings(db, proj.id);

			// El 19 termina 001-base y se guarda su día en project_days.
			const day19 = new Date('2026-12-19T20:00:00Z');
			vi.setSystemTime(day19);
			await setSpecState(d1.db, proj.id, {
				specId: '001-base',
				status: 'done',
				total: 4,
				done: 4,
				updatedAt: day19
			});
			const day19State = dayState(
				cfg,
				new Map([['001-base', { status: 'done', total: 4, done: 4 }]])
			);
			await db.insert(projectDays).values({
				projectId: proj.id,
				day: '2026-12-19',
				stagesJson: JSON.stringify(day19State),
				recordedAt: day19
			});

			// Doble envío / pestaña vieja vuelve a mandar correos-encender el 19.
			const secondRes = (await runAction(
				admin,
				'tienda',
				'correos-encender',
				{}
			)) as AdminActionSuccess;
			expect(secondRes.ok).toBe(true);

			// La línea base y changedAt siguen intactos.
			expect(await loadNotificationSettings(db, proj.id)).toEqual(initialBaseline);

			// El 20 a las 8:00, el hito del 19 sigue anunciándose.
			const sentEmails: string[] = [];
			const runResult = await runProgressEmails(
				{
					db,
					render: ({ recipient }) => ({
						to: recipient.email,
						subject: 's',
						text: 't',
						html: '<p>t</p>',
						headers: {}
					}),
					send: (msg) => {
						sentEmails.push(msg.to);
						return Promise.resolve();
					}
				},
				new Date('2026-12-20T14:00:00Z')
			);
			expect(runResult.decided).toBe(1);
			expect(sentEmails).toEqual(['cliente@example.com']);
		} finally {
			vi.useRealTimers();
		}
	});
});
