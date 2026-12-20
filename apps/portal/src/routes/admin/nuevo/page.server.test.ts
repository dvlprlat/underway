// Pruebas de `/admin/nuevo` y `Stepper` (spec 012, T026; contracts/direccion.md, research R9).
import { readFileSync } from 'node:fs';
import { isActionFailure, isHttpError, isRedirect } from '@sveltejs/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import { m } from '#lib/paraglide/messages.js';
import type { AdminActionFailure } from '#lib/server/admin/page.js';
import { adminPageEvent, adminUser, resetAdminTables } from '#lib/server/admin/test-fixtures.js';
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

describe('/admin/nuevo', () => {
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

	it('sin clientes existentes muestra directo el campo de cliente nuevo y anuncia pasos en <ol>', async () => {
		const admin = await adminUser(d1.db);
		const data = (await load(
			adminPageEvent({ user: admin, path: '/admin/nuevo' }) as Parameters<typeof load>[0]
		)) as Loaded;

		expect(data.clients).toEqual([]);
		expect(data.selectedClientSlug).toBe('');

		const { html, text } = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email },
			form: null
		});
		expect(html).toContain('<ol ');
		expect(html).toContain('aria-current="step"');
		expect(text).toContain(m.admin_step_state_current());
		expect(text).toContain(m.admin_step_state_pending());
		expect(html).toContain('name="clientMode" value="new"');
		expect(html).not.toContain('<select');
		expect(html).not.toContain(m.admin_onboarding_client_existing());
	});

	it('con clientes preselecciona ?cliente= y deja ambos campos presentes sin required para fallback sin :has()', async () => {
		const admin = await adminUser(d1.db);
		await insertClient(d1.db, { slug: 'cafe', name: 'Café Tres Ríos' });
		await insertClient(d1.db, { slug: 'hotel', name: 'Hotel del Río' });

		const data = (await load(
			adminPageEvent({ user: admin, path: '/admin/nuevo?cliente=hotel' }) as Parameters<
				typeof load
			>[0]
		)) as Loaded;

		expect(data.selectedClientSlug).toBe('hotel');
		const { html } = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email },
			form: null
		});
		expect(html).toContain('<option value="hotel" selected');
		// Fallback sin :has() (research R9): ambos contenedores están en el DOM sin `hidden` ni `required`
		expect(html).toContain('class="client-existing-field');
		expect(html).toContain('class="client-new-field');
		expect(html).not.toMatch(/<select[^>]*required/);
		expect(html).not.toMatch(/id="new-client-name"[^>]*required/);

		const css = readFileSync(new URL('../../layout.css', import.meta.url), 'utf8');
		expect(css).toContain('@supports selector(:has(*))');
	});

	it('crear redirige 303 en alta nueva, con ?retomado=1 al continuar y ?direccion= si se ignoró slug manual', async () => {
		const admin = await adminUser(d1.db);
		const runCreate = (fields: Record<string, string>) =>
			actions.crear(
				adminPageEvent({
					user: admin,
					path: '/admin/nuevo',
					action: 'crear',
					fields
				}) as Parameters<typeof actions.crear>[0]
			);

		// Alta nueva con cliente nuevo
		let thrown1: unknown;
		try {
			await runCreate({
				clientMode: 'new',
				clientName: 'Café Tres Ríos',
				name: 'Tienda en línea',
				slug: ''
			});
		} catch (err) {
			thrown1 = err;
		}
		expect(isRedirect(thrown1) && thrown1.status).toBe(303);
		if (isRedirect(thrown1)) {
			expect(thrown1.location).toBe('/admin/nuevo/tienda-en-linea');
		}

		// Doble clic / retomar sin estrenar -> resumed sin ignoredSlug
		let thrown2: unknown;
		try {
			await runCreate({
				clientMode: 'new',
				clientName: 'Café Tres Ríos',
				name: 'Tienda en línea',
				slug: ''
			});
		} catch (err) {
			thrown2 = err;
		}
		expect(isRedirect(thrown2) && thrown2.status).toBe(303);
		if (isRedirect(thrown2)) {
			expect(thrown2.location).toBe('/admin/nuevo/tienda-en-linea?retomado=1');
		}

		// Retomar escribiendo otra dirección a mano -> resumed con ignoredSlug
		let thrown3: unknown;
		try {
			await runCreate({
				clientMode: 'existing',
				clientSlug: 'cafe-tres-rios',
				name: 'Tienda en línea',
				slug: 'mi-otra-tienda'
			});
		} catch (err) {
			thrown3 = err;
		}
		expect(isRedirect(thrown3) && thrown3.status).toBe(303);
		if (isRedirect(thrown3)) {
			expect(thrown3.location).toBe(
				'/admin/nuevo/tienda-en-linea?retomado=1&direccion=mi-otra-tienda'
			);
		}
	});

	it('asigna cada error a su campo, conserva lo escrito, abre el plegable de dirección y enlaza el proyecto existente', async () => {
		const admin = await adminUser(d1.db);
		const cafe = await insertClient(d1.db, { slug: 'cafe', name: 'Café Tres Ríos' });
		const usedProject = await insertProject(d1.db, {
			clientId: cafe.id,
			slug: 'tienda',
			name: 'Tienda en línea'
		});
		const viewer = await insertUser(d1.db, { email: 'cliente@example.com' });
		await addMember(d1.db, usedProject.id, viewer.id);

		const runCreate = (fields: Record<string, string>) =>
			actions.crear(
				adminPageEvent({
					user: admin,
					path: '/admin/nuevo',
					action: 'crear',
					fields
				}) as Parameters<typeof actions.crear>[0]
			);
		const loadData = async () =>
			(await load(
				adminPageEvent({ user: admin, path: '/admin/nuevo' }) as Parameters<typeof load>[0]
			)) as Loaded;

		// 1. client_not_found
		const missingClient: unknown = await runCreate({
			clientMode: 'existing',
			clientSlug: 'no-existe',
			name: 'Nuevo sitio',
			slug: ''
		});
		expect(isActionFailure(missingClient) && missingClient.status).toBe(404);
		if (isActionFailure(missingClient)) {
			const f = missingClient.data as unknown as AdminActionFailure;
			expect(f.errors?.clientSlug).toBe(m.admin_onboarding_client_not_found());
			expect(f.values?.name).toBe('Nuevo sitio');
		}

		// 2. client_name_exists
		const dupClient: unknown = await runCreate({
			clientMode: 'new',
			clientName: 'Cafe tres rios',
			name: 'Otro proyecto',
			slug: ''
		});
		expect(isActionFailure(dupClient) && dupClient.status).toBe(409);
		if (isActionFailure(dupClient)) {
			const f = dupClient.data as unknown as AdminActionFailure;
			expect(f.errors?.clientName).toBe(
				m.admin_error_client_name_exists({ name: 'Café Tres Ríos' })
			);
			expect(f.values?.clientName).toBe('Cafe tres rios');
			expect(f.values?.name).toBe('Otro proyecto');
			const rendered = renderHtml(Page, {
				data: { ...(await loadData()), brand, adminEmail: admin.email },
				form: f
			});
			expect(rendered.head).toContain('Error:');
			expect(rendered.text).toContain(m.admin_onboarding_error_lead());
			expect(rendered.html).toContain('value="Cafe tres rios"');
		}

		// 3. project_name_exists -> enlaza al proyecto existente
		const dupProject: unknown = await runCreate({
			clientMode: 'existing',
			clientSlug: 'cafe',
			name: 'tienda en linea',
			slug: ''
		});
		expect(isActionFailure(dupProject) && dupProject.status).toBe(409);
		if (isActionFailure(dupProject)) {
			const f = dupProject.data as unknown as AdminActionFailure;
			expect(f.errors?.name).toBe(
				m.admin_error_project_name_exists({ client: 'Café Tres Ríos', name: 'Tienda en línea' })
			);
			expect(f.existingProjectSlug).toBe('tienda');
			const rendered = renderHtml(Page, {
				data: { ...(await loadData()), brand, adminEmail: admin.email },
				form: f
			});
			expect(rendered.html).toContain('href="/admin/proyectos/tienda"');
			expect(rendered.text).toContain(m.admin_onboarding_open_existing_project());
		}

		// 4. slug_unusable desde nombre -> abre plegable de dirección
		const unusableName: unknown = await runCreate({
			clientMode: 'existing',
			clientSlug: 'cafe',
			name: '日本語',
			slug: ''
		});
		expect(isActionFailure(unusableName) && unusableName.status).toBe(400);
		if (isActionFailure(unusableName)) {
			const f = unusableName.data as unknown as AdminActionFailure;
			expect(f.errors?.slug).toBe(m.admin_error_slug_unusable_name());
			const rendered = renderHtml(Page, {
				data: { ...(await loadData()), brand, adminEmail: admin.email },
				form: f
			});
			expect(rendered.html).toContain('<details class="disclosure" open');
		}

		// 5. project_exists manual -> sugiere libre y conserva lo escrito
		const slugTaken: unknown = await runCreate({
			clientMode: 'existing',
			clientSlug: 'cafe',
			name: 'Tienda 2',
			slug: 'tienda'
		});
		expect(isActionFailure(slugTaken) && slugTaken.status).toBe(409);
		if (isActionFailure(slugTaken)) {
			const f = slugTaken.data as unknown as AdminActionFailure;
			expect(f.errors?.slug).toBe(m.admin_error_slug_taken({ suggestion: 'tienda-cafe' }));
			expect(f.values?.slug).toBe('tienda');
		}
	});

	it('no-admin recibe 404 en load sin consultar D1', async () => {
		const viewer = await insertUser(d1.db, { email: 'cliente@example.com' });
		const calls: string[] = [];
		const spyDb = new Proxy(d1.db, {
			get(target, prop, receiver) {
				calls.push(String(prop));
				return Reflect.get(target, prop, receiver) as unknown;
			}
		});
		fillTestEnv({ db: spyDb, mailbox });

		let thrown: unknown;
		try {
			await load(
				adminPageEvent({ user: viewer, path: '/admin/nuevo' }) as Parameters<typeof load>[0]
			);
		} catch (err) {
			thrown = err;
		}
		expect(isHttpError(thrown) && thrown.status).toBe(404);
		expect(calls).toEqual([]);
	});

	it('muestra juntos los errores de cliente y de dirección en los dos sentidos sin crear nada (D1)', async () => {
		const admin = await adminUser(d1.db);
		const cafe = await insertClient(d1.db, { slug: 'cafe', name: 'Café Tres Ríos' });
		await insertProject(d1.db, { clientId: cafe.id, slug: 'ocupada', name: 'Otro sitio' });

		const runCreate = (fields: Record<string, string>) =>
			actions.crear(
				adminPageEvent({
					user: admin,
					path: '/admin/nuevo',
					action: 'crear',
					fields
				}) as Parameters<typeof actions.crear>[0]
			);
		const loadData = async () =>
			(await load(
				adminPageEvent({ user: admin, path: '/admin/nuevo' }) as Parameters<typeof load>[0]
			)) as Loaded;

		// Sentido 1: cliente repetido + nombre sin dirección (como maqueta admin-nuevo-1-error)
		const bothAuto: unknown = await runCreate({
			clientMode: 'new',
			clientName: 'Cafe tres rios',
			name: '日本語',
			slug: ''
		});
		expect(isActionFailure(bothAuto)).toBe(true);
		if (isActionFailure(bothAuto)) {
			const f = bothAuto.data as unknown as AdminActionFailure;
			expect(f.errors?.clientName).toBe(
				m.admin_error_client_name_exists({ name: 'Café Tres Ríos' })
			);
			expect(f.errors?.slug).toBe(m.admin_error_slug_unusable_name());
			const rendered = renderHtml(Page, {
				data: { ...(await loadData()), brand, adminEmail: admin.email },
				form: f
			});
			expect(rendered.text).toContain(m.admin_error_client_name_exists({ name: 'Café Tres Ríos' }));
			expect(rendered.text).toContain(m.admin_error_slug_unusable_name());
			expect(rendered.html).toContain('<details class="disclosure" open');
		}

		// Sentido 2: dirección escrita inválida + cliente repetido
		const bothManualInvalid: unknown = await runCreate({
			clientMode: 'new',
			clientName: 'Cafe tres rios',
			name: 'Tienda',
			slug: 'Mala Direccion!'
		});
		expect(isActionFailure(bothManualInvalid)).toBe(true);
		if (isActionFailure(bothManualInvalid)) {
			const f = bothManualInvalid.data as unknown as AdminActionFailure;
			expect(f.errors?.clientName).toBe(
				m.admin_error_client_name_exists({ name: 'Café Tres Ríos' })
			);
			expect(f.errors?.slug).toBe(
				m.admin_error_slug_unusable_manual({ suggestion: 'mala-direccion' })
			);
		}

		// Sentido 3: cliente repetido + dirección manual ya ocupada
		const bothManualTaken: unknown = await runCreate({
			clientMode: 'new',
			clientName: 'Cafe tres rios',
			name: 'Tienda',
			slug: 'ocupada'
		});
		expect(isActionFailure(bothManualTaken)).toBe(true);
		if (isActionFailure(bothManualTaken)) {
			const f = bothManualTaken.data as unknown as AdminActionFailure;
			expect(f.errors?.clientName).toBe(
				m.admin_error_client_name_exists({ name: 'Café Tres Ríos' })
			);
			expect(f.errors?.slug).toContain('ocupada');
		}

		// Sin nombre de cliente, el error de la dirección también sale de una vez
		for (const fields of [
			{ name: '日本語', slug: '' },
			{ name: 'Tienda', slug: 'ocupada' }
		]) {
			const noClient: unknown = await runCreate({ clientMode: 'new', clientName: '', ...fields });
			expect(isActionFailure(noClient) && noClient.status).toBe(400);
			if (isActionFailure(noClient)) {
				const f = noClient.data as unknown as AdminActionFailure;
				expect(f.errors?.clientName).toBe(m.admin_field_name());
				expect(f.errors?.slug).toBe(
					fields.slug
						? m.admin_error_slug_taken({ suggestion: 'ocupada-2' })
						: m.admin_error_slug_unusable_name()
				);
			}
		}

		// Confirmar que no se creó ningún cliente ni proyecto adicional
		const clientsCount = await d1.db
			.prepare('SELECT count(*) AS n FROM clients')
			.first<{ n: number }>();
		const projectsCount = await d1.db
			.prepare('SELECT count(*) AS n FROM projects')
			.first<{ n: number }>();
		expect(clientsCount?.n).toBe(1);
		expect(projectsCount?.n).toBe(1);
	});
});
