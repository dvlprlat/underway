// Pruebas de `/admin/proyectos/[slug]/ajustes` (spec 012, T019, FR-014, FR-024; inventario filas 6, 8, 9, 24, 25).
import { isActionFailure, isHttpError, isRedirect } from '@sveltejs/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import { m } from '#lib/paraglide/messages.js';
import type {
	AdminActionConfirm,
	AdminActionFailure,
	AdminActionSuccess
} from '#lib/server/admin/page.js';
import { adminPageEvent, adminUser, resetAdminTables } from '#lib/server/admin/test-fixtures.js';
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
});
