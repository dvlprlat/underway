// Pruebas de `/admin/clientes` (spec 012, T024; inventario filas 1 a 3).
import { isActionFailure, isHttpError } from '@sveltejs/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import { formatDate } from '#lib/format.js';
import { m } from '#lib/paraglide/messages.js';
import type { AdminActionFailure, AdminActionSuccess } from '#lib/server/admin/page.js';
import { adminPageEvent, adminUser, resetAdminTables } from '#lib/server/admin/test-fixtures.js';
import {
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

describe('/admin/clientes', () => {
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

	it('lista clientes con sus proyectos y enlaza a /admin/nuevo?cliente= cuando no tiene proyectos', async () => {
		const admin = await adminUser(d1.db);
		const cafe = await insertClient(d1.db, { slug: 'cafe-tres-rios', name: 'Café Tres Ríos' });
		await insertClient(d1.db, { slug: 'hotel-del-rio', name: 'Hotel del Río' });
		await insertProject(d1.db, {
			clientId: cafe.id,
			slug: 'tienda-en-linea',
			name: 'Tienda en línea'
		});
		await insertProject(d1.db, {
			clientId: cafe.id,
			slug: 'sitio-anterior',
			name: 'Sitio anterior'
		});

		const data = (await load(
			adminPageEvent({ user: admin, path: '/admin/clientes' }) as Parameters<typeof load>[0]
		)) as Loaded;

		expect(data.clients).toEqual([
			{
				slug: 'cafe-tres-rios',
				name: 'Café Tres Ríos',
				createdAt: expect.any(Date) as Date,
				projects: [
					{ slug: 'sitio-anterior', name: 'Sitio anterior' },
					{ slug: 'tienda-en-linea', name: 'Tienda en línea' }
				]
			},
			{
				slug: 'hotel-del-rio',
				name: 'Hotel del Río',
				createdAt: expect.any(Date) as Date,
				projects: []
			}
		]);

		const { html, text } = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email },
			form: null
		});
		expect(html).toContain('href="/admin/proyectos/tienda-en-linea"');
		expect(html).toContain('href="/admin/proyectos/sitio-anterior"');
		expect(text).toContain('Sin proyectos.');
		expect(html).toContain('href="/admin/nuevo?cliente=hotel-del-rio"');
		expect(text).toContain('Se cambia en sus 2 proyectos y en los próximos correos.');
		// I3: identificador y fecha de alta bajo cada cliente
		expect(text).toContain('cafe-tres-rios');
		expect(text).toContain('hotel-del-rio');
		expect(text).toContain(formatDate(data.clients[0].createdAt));
		// m5: contexto accesible en cada desplegable "Cambiar nombre"
		expect(html).toContain('Cambiar nombre<span class="sr-only"> de Café Tres Ríos</span>');
		expect(html).toContain('Cambiar nombre<span class="sr-only"> de Hotel del Río</span>');
	});

	it('crearCliente genera identificador automático, evita colisiones y permite uno manual', async () => {
		const admin = await adminUser(d1.db);
		const runCreate = (fields: Record<string, string>) =>
			actions.crearCliente(
				adminPageEvent({
					user: admin,
					path: '/admin/clientes',
					action: 'crearCliente',
					fields
				}) as Parameters<typeof actions.crearCliente>[0]
			);

		// Automático a partir del nombre
		const auto1 = (await runCreate({ name: 'Café Norte', slug: '' })) as AdminActionSuccess;
		expect(auto1.ok).toBe(true);

		// Nombre distinto con mismo slug base (símbolo cuenta en nameKey) -> resuelve a cafe-norte-2
		const auto2 = (await runCreate({ name: 'Café Norte!', slug: '' })) as AdminActionSuccess;
		expect(auto2.ok).toBe(true);

		// Repetir el mismo nombre (sin acento ni mayúsculas) -> 409 client_name_exists en campo name
		const dupName: unknown = await runCreate({ name: 'cafe norte', slug: '' });
		expect(isActionFailure(dupName) && dupName.status).toBe(409);
		if (isActionFailure(dupName)) {
			const failure = dupName.data as unknown as AdminActionFailure;
			expect(failure.errors?.name).toBe(m.admin_error_client_name_exists({ name: 'Café Norte' }));
			expect(failure.values).toEqual({ name: 'cafe norte', slug: '' });
		}

		// Doble envío concurrente del mismo cliente -> solo crea uno y el segundo falla con 409
		const [raceA, raceB] = await Promise.all([
			runCreate({ name: 'Hotel del Río', slug: '' }),
			runCreate({ name: 'Hotel del Río', slug: '' })
		]);
		const raceResults = [raceA, raceB];
		expect(raceResults.filter((r) => !isActionFailure(r))).toHaveLength(1);
		const failedRace = raceResults.find((r) => isActionFailure(r));
		expect(isActionFailure(failedRace) && failedRace.status).toBe(409);

		// Manual válido
		const manual = (await runCreate({
			name: 'Clínica Sur',
			slug: 'clinica-sur'
		})) as AdminActionSuccess;
		expect(manual.ok).toBe(true);

		// Manual repetido -> 409 en campo slug conservando lo escrito
		const dup: unknown = await runCreate({ name: 'Otra Clínica', slug: 'clinica-sur' });
		expect(isActionFailure(dup) && dup.status).toBe(409);
		if (isActionFailure(dup)) {
			const failure = dup.data as unknown as AdminActionFailure;
			expect(failure.errors?.slug).toBe(m.admin_error_client_exists());
			expect(failure.values).toEqual({ name: 'Otra Clínica', slug: 'clinica-sur' });
		}

		// Manual inválido -> sugiere slugFromName
		const invalidSlug: unknown = await runCreate({ name: 'Mi Empresa', slug: 'Mi Empresa!' });
		expect(isActionFailure(invalidSlug) && invalidSlug.status).toBe(400);
		if (isActionFailure(invalidSlug)) {
			const failure = invalidSlug.data as unknown as AdminActionFailure;
			expect(failure.errors?.slug).toBe(
				m.admin_error_slug_unusable_manual({ suggestion: 'mi-empresa' })
			);
		}

		// Nombre sin letras/números sin slug manual -> slug_unusable
		const noSlug: unknown = await runCreate({ name: '日本語', slug: '' });
		expect(isActionFailure(noSlug) && noSlug.status).toBe(400);
		if (isActionFailure(noSlug)) {
			const failure = noSlug.data as unknown as AdminActionFailure;
			expect(failure.errors?.slug).toBe(m.admin_error_slug_unusable_name());
		}

		const data = (await load(
			adminPageEvent({ user: admin, path: '/admin/clientes' }) as Parameters<typeof load>[0]
		)) as Loaded;
		expect(data.clients.map((c) => c.slug)).toEqual([
			'cafe-norte',
			'cafe-norte-2',
			'clinica-sur',
			'hotel-del-rio'
		]);
	});

	it('renombrarCliente cambia el nombre y pinta el error solo en el cliente correcto', async () => {
		const admin = await adminUser(d1.db);
		await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		await insertClient(d1.db, { slug: 'hotel', name: 'Hotel' });

		// Error en `hotel`: conserva valor, abre solo el plegable de `hotel` y no mancha a `cafe`
		const failed: unknown = await actions.renombrarCliente(
			adminPageEvent({
				user: admin,
				path: '/admin/clientes',
				action: 'renombrarCliente',
				fields: { slug: 'hotel', name: '   ' }
			}) as Parameters<typeof actions.renombrarCliente>[0]
		);
		expect(isActionFailure(failed) && failed.status).toBe(400);
		if (isActionFailure(failed)) {
			const failure = failed.data as unknown as AdminActionFailure;
			expect(failure.targetSlug).toBe('hotel');
			const data = (await load(
				adminPageEvent({ user: admin, path: '/admin/clientes' }) as Parameters<typeof load>[0]
			)) as Loaded;
			const { html } = renderHtml(Page, {
				data: { ...data, brand, adminEmail: admin.email },
				form: failure
			});
			expect(html).toContain('id="client-name-hotel-err"');
			expect(html).not.toContain('id="client-name-cafe-err"');
			expect(html).toContain('id="client-name-hotel"');
			expect(html).toContain('aria-invalid="true"');
		}

		// Renombrado válido
		const ok = (await actions.renombrarCliente(
			adminPageEvent({
				user: admin,
				path: '/admin/clientes',
				action: 'renombrarCliente',
				fields: { slug: 'hotel', name: 'Hotel del Río' }
			}) as Parameters<typeof actions.renombrarCliente>[0]
		)) as AdminActionSuccess;
		expect(ok.ok).toBe(true);
		expect(ok.targetSlug).toBe('hotel');

		const after = (await load(
			adminPageEvent({ user: admin, path: '/admin/clientes' }) as Parameters<typeof load>[0]
		)) as Loaded;
		expect(after.clients.find((c) => c.slug === 'hotel')?.name).toBe('Hotel del Río');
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
				adminPageEvent({ user: viewer, path: '/admin/clientes' }) as Parameters<typeof load>[0]
			);
		} catch (err) {
			thrown = err;
		}
		expect(isHttpError(thrown) && thrown.status).toBe(404);
		expect(calls).toEqual([]);
	});
});
