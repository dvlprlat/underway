// Pruebas de `/admin` (inicio nuevo, spec 012, T031; contracts/avisos.md, contracts/rutas.md).
import { isHttpError, isRedirect } from '@sveltejs/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import { m } from '#lib/paraglide/messages.js';
import {
	adminPageEvent,
	adminUser,
	resetAdminTables,
	viewerUser
} from '#lib/server/admin/test-fixtures.js';
import { resetGithubTables, seedConnection } from '#lib/server/github/test-fixtures.js';
import { setProjectConfig, setSpecState } from '#lib/server/project-view-fixtures.js';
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
import * as pageServer from './+page.server.js';
import Page from './+page.svelte';

const brand = { name: 'Underway', hasLogo: false };
type Loaded = Omit<PageData, 'brand' | 'adminEmail'>;

function sampleConfig(slug: string) {
	return {
		proyecto: slug,
		etapas: [
			{
				nombre: 'Base',
				specs: [{ id: '001-base', titulo: 'Base', tecnico: false, detalle: true }]
			}
		],
		pendientes_cliente: []
	};
}

describe('/admin · inicio', () => {
	let d1: TestD1;
	const mailbox = createMailbox();

	beforeAll(async () => {
		d1 = await createTestD1();
	});

	afterAll(() => d1.dispose());

	beforeEach(async () => {
		await resetGithubTables(d1.db);
		await resetAdminTables(d1.db);
		fillTestEnv({ db: d1.db, mailbox });
		mailbox.clear();
	});

	it('sin proyectos muestra el estado vacío con enlace a /admin/nuevo y /admin/clientes', async () => {
		const admin = await adminUser(d1.db);
		const data = (await pageServer.load(
			adminPageEvent({ user: admin, path: '/admin' }) as Parameters<typeof pageServer.load>[0]
		)) as Loaded;

		expect(data.attention).toEqual([]);
		expect(data.upToDate).toEqual([]);
		expect(data.finishedCount).toBe(0);
		expect('actions' in pageServer).toBe(false);

		const { html, text } = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email }
		});
		expect(text).toContain(m.admin_home_empty_heading());
		expect(html).toContain('href="/admin/nuevo"');
		expect(html).toContain('href="/admin/clientes"');
	});

	it('sin avisos pendientes muestra «Nada pendiente» y la lista «Al corriente»', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'ref', name: 'Refacciones Sur' });
		const proj = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'inventario',
			name: 'Inventario'
		});
		const person = await insertUser(d1.db, { email: 'cliente@example.com' });
		await d1.db.prepare('UPDATE user SET email_verified = 1 WHERE id = ?').bind(person.id).run();
		await addMember(d1.db, proj.id, person.id);
		await d1.db
			.prepare(
				"INSERT INTO ingest_tokens (id, project_id, token_hash, prefix, created_at) VALUES ('k1', ?, 'h1', 'avn_11', ?)"
			)
			.bind(proj.id, Date.now())
			.run();
		await setProjectConfig(d1.db, proj.id, sampleConfig('inventario'), new Date());
		await setSpecState(d1.db, proj.id, {
			specId: '001-base',
			status: 'in_progress',
			total: 10,
			done: 8,
			updatedAt: new Date()
		});

		const data = (await pageServer.load(
			adminPageEvent({ user: admin, path: '/admin' }) as Parameters<typeof pageServer.load>[0]
		)) as Loaded;
		expect(data.attention).toEqual([]);
		expect(data.upToDate).toHaveLength(1);

		const { text, html } = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email }
		});
		expect(text).toContain(m.admin_home_all_clear());
		expect(text).toContain(m.admin_home_uptodate_heading());
		expect(text).toContain('Inventario');
		expect(text).toContain('80%');
		expect(text).toContain('1 persona con acceso');
		expect(html).toContain('href="/admin/proyectos/inventario"');
	});

	it('agrupa y ordena los seis avisos, uno al corriente y oculta/muestra terminados con ?terminados=1', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cli', name: 'Cliente Demo' });
		const now = Date.now();
		const oldDays = now - 5 * 86_400_000;

		const mkActive = async (slug: string, name: string) =>
			insertProject(d1.db, { clientId: client.id, slug, name });
		const entered = await insertUser(d1.db, { email: 'entro@example.com' });
		await d1.db.prepare('UPDATE user SET email_verified = 1 WHERE id = ?').bind(entered.id).run();
		const notEntered = await insertUser(d1.db, { email: 'pendiente@example.com' });

		// 1. no_access
		const p1 = await mkActive('p-no-access', 'Sin permiso');
		await addMember(d1.db, p1.id, entered.id);
		await seedConnection(d1.db, p1.id, { status: 'no_access', repoId: 1001, repoFullName: 'a/r1' });

		// 2. read_failed
		const p2 = await mkActive('p-read-failed', 'Lectura rota');
		await addMember(d1.db, p2.id, entered.id);
		await seedConnection(d1.db, p2.id, {
			status: 'active',
			repoId: 1002,
			repoFullName: 'a/r2',
			lastErrorCode: 'config_missing',
			lastErrorAt: new Date(now - 3600_000)
		});

		// 3. no_source (+ no_people = 2 avisos -> «y 1 aviso más»)
		await mkActive('p-no-source', 'Sin fuente');

		// 4. no_progress
		const p4 = await mkActive('p-no-progress', 'Sin avance');
		await addMember(d1.db, p4.id, entered.id);
		await d1.db
			.prepare(
				"INSERT INTO ingest_tokens (id, project_id, token_hash, prefix, created_at) VALUES ('k4', ?, 'h4', 'avn_44', ?)"
			)
			.bind(p4.id, now - 7200_000)
			.run();

		// 5. no_people (con fuente y avance)
		const p5 = await mkActive('p-no-people', 'Sin personas');
		await d1.db
			.prepare(
				"INSERT INTO ingest_tokens (id, project_id, token_hash, prefix, created_at) VALUES ('k5', ?, 'h5', 'avn_55', ?)"
			)
			.bind(p5.id, now)
			.run();
		await setProjectConfig(d1.db, p5.id, sampleConfig('p-no-people'), new Date(now));

		// 6. not_entered (invitación hace 5 días)
		const p6 = await mkActive('p-not-entered', 'No entra');
		await d1.db
			.prepare(
				"INSERT INTO ingest_tokens (id, project_id, token_hash, prefix, created_at) VALUES ('k6', ?, 'h6', 'avn_66', ?)"
			)
			.bind(p6.id, now)
			.run();
		await setProjectConfig(d1.db, p6.id, sampleConfig('p-not-entered'), new Date(now));
		await d1.db
			.prepare('INSERT INTO project_members (project_id, user_id, created_at) VALUES (?, ?, ?)')
			.bind(p6.id, notEntered.id, oldDays)
			.run();

		// Al corriente
		const ok = await mkActive('p-ok', 'Al día');
		await addMember(d1.db, ok.id, entered.id);
		await d1.db
			.prepare(
				"INSERT INTO ingest_tokens (id, project_id, token_hash, prefix, created_at) VALUES ('k7', ?, 'h7', 'avn_77', ?)"
			)
			.bind(ok.id, now)
			.run();
		await setProjectConfig(d1.db, ok.id, sampleConfig('p-ok'), new Date(now));

		// Terminado (aunque no tenga repo ni personas, no sale en atención)
		const fin = await mkActive('p-fin', 'Proyecto cerrado');
		await d1.db
			.prepare("UPDATE projects SET status = 'finished', closed_at = ? WHERE id = ?")
			.bind(now - 86_400_000, fin.id)
			.run();

		// Vista por defecto: terminados ocultos con contador
		const data = (await pageServer.load(
			adminPageEvent({ user: admin, path: '/admin' }) as Parameters<typeof pageServer.load>[0]
		)) as Loaded;

		expect(data.attention.map((a) => [a.facts.slug, a.notices[0].kind])).toEqual([
			['p-no-access', 'no_access'],
			['p-read-failed', 'read_failed'],
			['p-no-source', 'no_source'],
			['p-no-progress', 'no_progress'],
			['p-no-people', 'no_people'],
			['p-not-entered', 'not_entered']
		]);
		expect(data.upToDate.map((p) => p.slug)).toEqual(['p-ok']);
		expect(data.finished).toEqual([]);
		expect(data.finishedCount).toBe(1);

		const defaultView = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email }
		});
		expect(defaultView.html).toContain('href="/admin/proyectos/p-no-access/repositorio"');
		expect(defaultView.html).toContain('href="/admin/proyectos/p-read-failed/repositorio"');
		expect(defaultView.html).toContain('href="/admin/proyectos/p-no-source/repositorio"');
		expect(defaultView.html).toContain('href="/admin/proyectos/p-no-progress/repositorio"');
		expect(defaultView.html).toContain('href="/admin/proyectos/p-no-people/personas"');
		expect(defaultView.html).toContain('href="/admin/proyectos/p-not-entered/personas"');
		expect(defaultView.text).toContain('y 1 aviso más');
		expect(defaultView.text).toContain('Ver 1 proyecto terminado');
		expect(defaultView.text).not.toContain('Proyecto cerrado');

		// Con ?terminados=1 aparece el grupo Terminados
		const withFin = (await pageServer.load(
			adminPageEvent({ user: admin, path: '/admin?terminados=1' }) as Parameters<
				typeof pageServer.load
			>[0]
		)) as Loaded;
		expect(withFin.showFinished).toBe(true);
		expect(withFin.finished.map((p) => p.slug)).toEqual(['p-fin']);
		const finView = renderHtml(Page, {
			data: { ...withFin, brand, adminEmail: admin.email }
		});
		expect(finView.text).toContain(m.admin_home_finished_heading());
		expect(finView.text).toContain('Proyecto cerrado');
		// Inventario fila 5: la fecha de cierre
		expect(finView.text).toMatch(/Terminado el \d{1,2} de \p{L}+/u);
		expect(finView.text).toContain(m.admin_home_hide_finished());
	});

	it('?state= regresa al paso 2 si es un proyecto existente e ignora inexistentes, formatos raros y no-admin (R8)', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		await insertProject(d1.db, { clientId: client.id, slug: 'tienda', name: 'Tienda' });

		let validRedirect: unknown;
		try {
			await pageServer.load(
				adminPageEvent({
					user: admin,
					path: '/admin?state=tienda&installation_id=999999'
				}) as Parameters<typeof pageServer.load>[0]
			);
		} catch (err) {
			validRedirect = err;
		}
		expect(isRedirect(validRedirect) && validRedirect.status).toBe(303);
		if (isRedirect(validRedirect)) {
			expect(validRedirect.location).toBe('/admin/nuevo/tienda?paso=repo');
		}

		const missing = await pageServer.load(
			adminPageEvent({ user: admin, path: '/admin?state=no-existe' }) as Parameters<
				typeof pageServer.load
			>[0]
		);
		expect(missing).toBeDefined();

		const malformed = await pageServer.load(
			adminPageEvent({
				user: admin,
				path: '/admin?state=..%2Fevil%3Fx%3D1'
			}) as Parameters<typeof pageServer.load>[0]
		);
		expect(malformed).toBeDefined();

		const viewer = await viewerUser(d1.db);
		const calls: string[] = [];
		const spyDb = new Proxy(d1.db, {
			get(target, prop, receiver) {
				calls.push(String(prop));
				return Reflect.get(target, prop, receiver) as unknown;
			}
		});
		fillTestEnv({ db: spyDb, mailbox });
		let viewerErr: unknown;
		try {
			await pageServer.load(
				adminPageEvent({ user: viewer, path: '/admin?state=tienda' }) as Parameters<
					typeof pageServer.load
				>[0]
			);
		} catch (err) {
			viewerErr = err;
		}
		expect(isHttpError(viewerErr) && viewerErr.status).toBe(404);
		expect(calls).toEqual([]);
	});

	it('sin sesión redirige 303 a /login?redirectTo=%2Fadmin', async () => {
		let caught: unknown;
		try {
			await pageServer.load(
				adminPageEvent({ user: null, path: '/admin' }) as Parameters<typeof pageServer.load>[0]
			);
		} catch (err) {
			caught = err;
		}
		expect(isRedirect(caught) && caught.status).toBe(303);
		if (isRedirect(caught)) {
			expect(caught.location).toBe('/login?redirectTo=%2Fadmin');
		}
	});

	it('con solo proyectos terminados muestra el aviso de sin pendientes y el enlace a terminados (m4)', async () => {
		const admin = await adminUser(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		const proj = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'cerrado',
			name: 'Sitio anterior'
		});
		await d1.db
			.prepare("UPDATE projects SET status = 'finished', closed_at = ? WHERE id = ?")
			.bind(Date.now(), proj.id)
			.run();

		const data = (await pageServer.load(
			adminPageEvent({ user: admin, path: '/admin' }) as Parameters<typeof pageServer.load>[0]
		)) as Loaded;
		expect(data.attention).toEqual([]);
		expect(data.upToDate).toEqual([]);
		expect(data.finishedCount).toBe(1);

		const { text } = renderHtml(Page, {
			data: { ...data, brand, adminEmail: admin.email }
		});
		expect(text).toContain(m.admin_home_all_clear());
		expect(text).toContain('Ver 1 proyecto terminado');
	});
});
