// Pruebas de integración de clientes y proyectos (US2, US5, US8).
import { projects } from '#lib/server/db/schema.js';
import { handleIngest } from '#lib/server/ingest/service.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { createMailbox, type Mailbox } from '#lib/server/testing/mailbox.js';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createClient, listClients, renameClient } from './clients.js';
import { addMember } from './members.js';
import { createProject, updateProject } from './projects.js';
import { adminDeps, countAllRows, resetAdminTables } from './test-fixtures.js';
import { createToken } from './tokens.js';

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

describe('clientes y proyectos (US2)', () => {
	it('crea cliente y proyecto activo sin config ni avance (US2.1, US2.2)', async () => {
		const deps = adminDeps(d1, mailbox);
		const client = await createClient(deps, { slug: 'ejemplo', name: '  Ejemplo S.A.  ' });
		expect(client).toEqual({
			slug: 'ejemplo',
			name: 'Ejemplo S.A.',
			createdAt: deps.now()
		});

		const project = await createProject(deps, {
			clientSlug: 'ejemplo',
			slug: 'tienda',
			name: 'Tienda en línea'
		});
		expect(project).toEqual({
			slug: 'tienda',
			name: 'Tienda en línea',
			clientSlug: 'ejemplo',
			status: 'active',
			closedAt: null,
			createdAt: deps.now()
		});
	});

	it('rechaza cliente o proyecto duplicado y cliente inexistente sin cambiar nada (US2.3, US2.4)', async () => {
		const deps = adminDeps(d1, mailbox);
		await createClient(deps, { slug: 'ejemplo', name: 'Ejemplo' });
		await createProject(deps, { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' });

		const before = await countAllRows(d1.db);

		await expect(createClient(deps, { slug: 'ejemplo', name: 'Otro' })).rejects.toMatchObject({
			code: 'client_exists'
		});
		await expect(
			createProject(deps, { clientSlug: 'ejemplo', slug: 'tienda', name: 'Otra' })
		).rejects.toMatchObject({ code: 'project_exists' });
		await expect(
			createProject(deps, { clientSlug: 'no-existe', slug: 'nuevo', name: 'Nuevo' })
		).rejects.toMatchObject({ code: 'client_not_found' });

		expect(await countAllRows(d1.db)).toEqual(before);
	});

	it('rechaza slug o nombre inválidos sin escribir nada (US2.5)', async () => {
		const deps = adminDeps(d1, mailbox);
		const before = await countAllRows(d1.db);

		await expect(createClient(deps, { slug: 'Mayuscula', name: 'Ok' })).rejects.toMatchObject({
			code: 'invalid_body'
		});
		await expect(createClient(deps, { slug: 'ok', name: '   ' })).rejects.toMatchObject({
			code: 'invalid_body'
		});
		await expect(createClient(deps, { slug: 'a'.repeat(65), name: 'Ok' })).rejects.toMatchObject({
			code: 'invalid_body'
		});

		expect(await countAllRows(d1.db)).toEqual(before);
	});

	it('renombra cliente y proyecto devolviendo previousName y changed, sin cambiar slug (US2.6, US2.7)', async () => {
		const deps = adminDeps(d1, mailbox);
		await createClient(deps, { slug: 'ejemplo', name: 'Ejemplo SA' });
		await createProject(deps, { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda en linea' });

		const renamedClient = await renameClient(deps, 'ejemplo', '  Ejemplo S.A.  ');
		expect(renamedClient.changed).toBe(true);
		expect(renamedClient.previousName).toBe('Ejemplo SA');
		expect(renamedClient.client.slug).toBe('ejemplo');
		expect(renamedClient.client.name).toBe('Ejemplo S.A.');

		const sameClient = await renameClient(deps, 'ejemplo', 'Ejemplo S.A.');
		expect(sameClient.changed).toBe(false);
		expect(sameClient.previousName).toBe('Ejemplo S.A.');

		const renamedProject = await updateProject(deps, 'tienda', { name: 'Tienda en línea' });
		expect(renamedProject.changed).toEqual({ status: false, name: true });
		expect(renamedProject.previousName).toBe('Tienda en linea');
		expect(renamedProject.project.slug).toBe('tienda');
		expect(renamedProject.project.name).toBe('Tienda en línea');

		const sameProject = await updateProject(deps, 'tienda', { name: 'Tienda en línea' });
		expect(sameProject.changed).toEqual({ status: false, name: false });

		await expect(renameClient(deps, 'inexistente', 'Nombre')).rejects.toMatchObject({
			code: 'client_not_found'
		});
		await expect(renameClient(deps, 'MalSlug', 'Nombre')).rejects.toMatchObject({
			code: 'client_not_found'
		});
		await expect(renameClient(deps, 'ejemplo', '')).rejects.toMatchObject({
			code: 'invalid_body'
		});
		await expect(updateProject(deps, 'inexistente', { name: 'Nombre' })).rejects.toMatchObject({
			code: 'project_not_found'
		});
	});
});

describe('estado de proyecto (US5, T41)', () => {
	it('termina, repite sin cambiar closedAt y reabre borrando closedAt (US5.1-US5.3)', async () => {
		const t1 = new Date('2026-12-10T12:00:00Z');
		const t2 = new Date('2026-12-10T15:00:00Z');
		let current = t1;
		const deps = adminDeps(d1, mailbox, () => current);
		await createClient(deps, { slug: 'ejemplo', name: 'Ejemplo' });
		await createProject(deps, { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' });

		const finished = await updateProject(deps, 'tienda', { status: 'finished' });
		expect(finished.changed).toEqual({ status: true, name: false });
		expect(finished.project.status).toBe('finished');
		expect(finished.project.closedAt).toEqual(t1);

		current = t2;
		const repeated = await updateProject(deps, 'tienda', { status: 'finished' });
		expect(repeated.changed).toEqual({ status: false, name: false });
		expect(repeated.project.closedAt).toEqual(t1);

		const reopened = await updateProject(deps, 'tienda', { status: 'active' });
		expect(reopened.changed).toEqual({ status: true, name: false });
		expect(reopened.project.status).toBe('active');
		expect(reopened.project.closedAt).toBeNull();
	});

	it('respeta T41 frente a handleIngest: mismo estado en config no pisa al admin; estado distinto sí cambia (US5.4)', async () => {
		const t1 = new Date('2026-12-10T12:00:00Z');
		const deps = adminDeps(d1, mailbox, () => t1);
		await createClient(deps, { slug: 'ejemplo', name: 'Ejemplo' });
		await createProject(deps, { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' });
		const { token } = await createToken(deps, 'tienda');
		const allowAll = { limit: () => Promise.resolve({ success: true }) };

		const sendConfig = (estado: 'activo' | 'terminado', fecha?: string) =>
			handleIngest({
				db: deps.db,
				rateLimiter: allowAll,
				request: new Request('http://portal.test/api/ingest', {
					method: 'POST',
					headers: {
						'content-type': 'application/json',
						authorization: `Bearer ${token}`
					},
					body: JSON.stringify({
						schemaVersion: 1,
						project: 'tienda',
						branch: 'main',
						commit: 'abc1234',
						baseCommit: null,
						sentAt: '2026-12-10T12:00:00Z',
						full: true,
						config: {
							proyecto: 'tienda',
							estado,
							etapas: [
								{
									nombre: 'Base',
									...(fecha ? { fecha_estimada: fecha } : {}),
									specs: [{ id: '001-a', titulo: 'A' }]
								}
							]
						},
						specs: []
					})
				}),
				now: t1.getTime()
			});

		// 1. El repo envía la config inicial con estado: activo.
		expect((await sendConfig('activo', '2026-12-20')).status).toBe(200);

		// 2. El admin cierra el proyecto.
		await updateProject(deps, 'tienda', { status: 'finished' });

		// 3. El repo reenvía la config cambiando la fecha pero con el mismo estado: activo → sigue cerrado.
		expect((await sendConfig('activo', '2026-12-25')).status).toBe(200);
		const [afterSame] = await deps.db.select().from(projects).where(eq(projects.slug, 'tienda'));
		expect(afterSame?.status).toBe('finished');

		// 4. El repo cambia estado a terminado y luego a activo → al cambiar en la config, reabre.
		expect((await sendConfig('terminado', '2026-12-25')).status).toBe(200);
		expect((await sendConfig('activo', '2026-12-25')).status).toBe(200);
		const [afterChanged] = await deps.db.select().from(projects).where(eq(projects.slug, 'tienda'));
		expect(afterChanged?.status).toBe('active');
	});
});

describe('listClients (US8)', () => {
	it('devuelve lista vacía si no hay datos, y clientes/proyectos ordenados con conteo de miembros (US8.1, US8.5)', async () => {
		const deps = adminDeps(d1, mailbox);
		expect(await listClients(deps)).toEqual([]);

		await createClient(deps, { slug: 'zeta', name: 'Zeta Corp' });
		await createClient(deps, { slug: 'alfa', name: 'Alfa S.A.' });
		await createClient(deps, { slug: 'vacio', name: 'Beta Sin Proyectos' });

		await createProject(deps, { clientSlug: 'alfa', slug: 'p2', name: 'Web' });
		await createProject(deps, { clientSlug: 'alfa', slug: 'p1', name: 'App' });
		await createProject(deps, { clientSlug: 'zeta', slug: 'p3', name: 'ERP' });
		await addMember(deps, 'p1', 'uno@example.com');
		await addMember(deps, 'p1', 'dos@example.com');

		const list = await listClients(deps);
		expect(list.map((c) => c.slug)).toEqual(['alfa', 'vacio', 'zeta']);
		expect(list[0]?.projects.map((p) => `${p.slug}:${p.memberCount}`)).toEqual(['p1:2', 'p2:0']);
		expect(list[1]?.projects).toEqual([]);
		expect(list[2]?.projects.map((p) => `${p.slug}:${p.memberCount}`)).toEqual(['p3:0']);
	});
});
