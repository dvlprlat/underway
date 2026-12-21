// Pruebas de `/correos` (T018, contracts/rutas.md, research R9, FR-017).
import { isHttpError, isRedirect } from '@sveltejs/kit';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import { resetAdminTables } from '#lib/server/admin/test-fixtures.js';
import type { AuthUser } from '#lib/server/auth/types.js';
import { getDb } from '#lib/server/db/index.js';
import {
	notificationGlobalOptouts,
	notificationOptouts,
	projectNotifications
} from '#lib/server/db/schema.js';
import { optOutAll, optOutProject } from '#lib/server/notifications/optout.js';
import {
	addMember,
	fillTestEnv,
	insertClient,
	insertProject,
	insertUser,
	TEST_ORIGIN
} from '#lib/server/testing/access-fixtures.js';
import { resetTestEnv } from '#lib/server/testing/cloudflare-workers.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import { actions, csr, load } from './+page.server.js';
import Page from './+page.svelte';

function makeEvent(user: AuthUser | null, slug?: string) {
	const headers: Record<string, string> = {};
	const form = new FormData();
	if (slug !== undefined) form.set('proyecto', slug);
	const request = new Request(`${TEST_ORIGIN}/correos`, {
		method: 'POST',
		body: form
	});
	return {
		url: new URL(`${TEST_ORIGIN}/correos`),
		locals: { user, session: null, authUnavailable: false },
		request,
		setHeaders: (h: Record<string, string>) => Object.assign(headers, h),
		headers
	};
}

async function catchHttpError(fn: () => Promise<unknown>) {
	try {
		await fn();
		expect.unreachable('debía lanzar error HTTP');
	} catch (caught) {
		expect(isHttpError(caught)).toBe(true);
		if (isHttpError(caught)) {
			return { status: caught.status, body: caught.body };
		}
		throw caught;
	}
}

async function catchRedirect(fn: () => Promise<unknown>) {
	try {
		await fn();
		expect.unreachable('debía redirigir');
	} catch (caught) {
		expect(isRedirect(caught)).toBe(true);
		if (isRedirect(caught)) {
			return { status: caught.status, location: caught.location };
		}
		throw caught;
	}
}

describe('/correos (T018)', () => {
	let d1: TestD1;

	beforeAll(async () => {
		d1 = await createTestD1();
	}, 30_000);

	afterAll(async () => {
		resetTestEnv();
		await d1.dispose();
	});

	beforeEach(async () => {
		await resetAdminTables(d1.db);
		fillTestEnv({ db: d1.db, mailbox: createMailbox() });
	});

	it('desactiva la hidratación (csr = false)', () => {
		expect(csr).toBe(false);
	});

	it('sin sesión redirige a /login?redirectTo=%2Fcorreos en load y acciones', async () => {
		const loadRedir = await catchRedirect(async () =>
			load(makeEvent(null) as unknown as Parameters<typeof load>[0])
		);
		expect(loadRedir).toEqual({ status: 303, location: '/login?redirectTo=%2Fcorreos' });

		const actionRedir = await catchRedirect(async () =>
			actions.dejar(makeEvent(null, 'demo') as unknown as Parameters<typeof actions.dejar>[0])
		);
		expect(actionRedir).toEqual({ status: 303, location: '/login?redirectTo=%2Fcorreos' });
	});

	it('proyecto ajeno o inexistente responde el mismo 404 para viewer y para admin no invitado', async () => {
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café Tres Ríos' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda en línea'
		});
		const viewerRow = await insertUser(d1.db, { email: 'ajeno@example.com' });
		const adminRow = await insertUser(d1.db, { email: 'admin@example.com' });
		const viewer: AuthUser = { id: viewerRow.id, email: viewerRow.email, isAdmin: false };
		const admin: AuthUser = { id: adminRow.id, email: adminRow.email, isAdmin: true };

		// Ninguno es miembro de `tienda`.
		void project;
		const viewerForeign = await catchHttpError(async () =>
			actions.dejar(makeEvent(viewer, 'tienda') as unknown as Parameters<typeof actions.dejar>[0])
		);
		const viewerMissing = await catchHttpError(async () =>
			actions.dejar(
				makeEvent(viewer, 'no-existe') as unknown as Parameters<typeof actions.dejar>[0]
			)
		);
		const adminForeign = await catchHttpError(async () =>
			actions.volver(makeEvent(admin, 'tienda') as unknown as Parameters<typeof actions.volver>[0])
		);

		expect(viewerForeign).toEqual({ status: 404, body: { status: 404, message: 'Not found' } });
		expect(viewerMissing).toEqual(viewerForeign);
		expect(adminForeign).toEqual(viewerForeign);

		// En load, el admin no invitado tampoco ve `tienda` en su lista de /correos (T191).
		const adminData = await load(makeEvent(admin) as unknown as Parameters<typeof load>[0]);
		expect(adminData.projects).toEqual([]);
	});

	it('muestra proyecto apagado sin botón y renderiza sin style en línea', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café Tres Ríos' });
		const enabled = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda en línea'
		});
		const disabled = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'inventario',
			name: 'Inventario'
		});
		const anaRow = await insertUser(d1.db, { email: 'ana@example.com' });
		const ana: AuthUser = { id: anaRow.id, email: anaRow.email, isAdmin: false };
		await addMember(d1.db, enabled.id, ana.id);
		await addMember(d1.db, disabled.id, ana.id);
		await db.insert(projectNotifications).values({
			projectId: enabled.id,
			enabled: true,
			changedAt: new Date('2026-12-01T12:00:00Z')
		});

		const event = makeEvent(ana);
		const data = await load(event as unknown as Parameters<typeof load>[0]);
		expect(event.headers['Cache-Control']).toBe('private, no-store');
		expect(data.projects.map((p) => [p.slug, p.notificationsEnabled])).toEqual([
			['inventario', false],
			['tienda', true]
		]);

		const { html, text } = renderHtml(Page, {
			data: { ...data, brand: { name: 'Underway', hasLogo: false } },
			form: null
		});
		expect(html).not.toContain('style=');
		expect(text).toContain('Este proyecto no manda correos de avance');
		expect(text).toContain('Los recibes');
		// Solo existe botón de cambio para `tienda`, nunca para `inventario`.
		expect(html).toContain('value="tienda"');
		expect(html).not.toContain('value="inventario"');
	});

	it('dejar registra baja con source=portal y volver la quita', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café Tres Ríos' });
		const project = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'tienda',
			name: 'Tienda en línea'
		});
		const anaRow = await insertUser(d1.db, { email: 'ana@example.com' });
		const ana: AuthUser = { id: anaRow.id, email: anaRow.email, isAdmin: false };
		await addMember(d1.db, project.id, ana.id);
		await db.insert(projectNotifications).values({
			projectId: project.id,
			enabled: true,
			changedAt: new Date('2026-12-01T12:00:00Z')
		});

		const left = await actions.dejar(
			makeEvent(ana, 'tienda') as unknown as Parameters<typeof actions.dejar>[0]
		);
		expect(left).toEqual({ changed: 'left', projectName: 'Tienda en línea' });

		const rowsAfterLeave = await db.select().from(notificationOptouts);
		expect(rowsAfterLeave).toHaveLength(1);
		expect(rowsAfterLeave[0]?.source).toBe('portal');

		const resumed = await actions.volver(
			makeEvent(ana, 'tienda') as unknown as Parameters<typeof actions.volver>[0]
		);
		expect(resumed).toEqual({ changed: 'resumed', projectName: 'Tienda en línea' });
		expect(await db.select().from(notificationOptouts)).toHaveLength(0);
	});

	it('volver con baja de todo quita la baja global y deja bajas en los demás proyectos actuales (R9)', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		const p1 = await insertProject(d1.db, { clientId: client.id, slug: 'uno', name: 'Uno' });
		const p2 = await insertProject(d1.db, { clientId: client.id, slug: 'dos', name: 'Dos' });
		const p3 = await insertProject(d1.db, { clientId: client.id, slug: 'tres', name: 'Tres' });
		const anaRow = await insertUser(d1.db, { email: 'ana@example.com' });
		const ana: AuthUser = { id: anaRow.id, email: anaRow.email, isAdmin: false };
		await addMember(d1.db, p1.id, ana.id);
		await addMember(d1.db, p2.id, ana.id);
		await addMember(d1.db, p3.id, ana.id);
		await db.insert(projectNotifications).values({
			projectId: p1.id,
			enabled: true,
			changedAt: new Date('2026-12-01T12:00:00Z')
		});

		// Tenía baja en `uno` y luego baja de todos.
		await optOutProject(db, { userId: ana.id, projectId: p1.id, source: 'link' });
		await optOutAll(db, { userId: ana.id, source: 'link' });

		// Reactiva solo `uno`.
		const res = await actions.volver(
			makeEvent(ana, 'uno') as unknown as Parameters<typeof actions.volver>[0]
		);
		expect(res).toEqual({ changed: 'resumed', projectName: 'Uno' });

		expect(await db.select().from(notificationGlobalOptouts)).toHaveLength(0);
		const remaining = await db.select().from(notificationOptouts);
		expect(remaining.map((r) => r.projectId).sort()).toEqual([p2.id, p3.id].sort());
		expect(remaining.every((r) => r.source === 'portal')).toBe(true);
	});

	it('volver-todos quita la baja global y conserva las bajas previas por proyecto', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		const p1 = await insertProject(d1.db, { clientId: client.id, slug: 'uno', name: 'Uno' });
		const p2 = await insertProject(d1.db, { clientId: client.id, slug: 'dos', name: 'Dos' });
		const anaRow = await insertUser(d1.db, { email: 'ana@example.com' });
		const ana: AuthUser = { id: anaRow.id, email: anaRow.email, isAdmin: false };
		await addMember(d1.db, p1.id, ana.id);
		await addMember(d1.db, p2.id, ana.id);

		await optOutProject(db, { userId: ana.id, projectId: p2.id, source: 'link' });
		await optOutAll(db, { userId: ana.id, source: 'link' });

		const res = await actions['volver-todos'](
			makeEvent(ana) as unknown as Parameters<(typeof actions)['volver-todos']>[0]
		);
		expect(res).toEqual({ changed: 'resumed-all' });

		expect(await db.select().from(notificationGlobalOptouts)).toHaveLength(0);
		const remaining = await db.select().from(notificationOptouts);
		expect(remaining).toHaveLength(1);
		expect(remaining[0]?.projectId).toBe(p2.id);
	});

	it('T2-6: dejar y volver rechazan con 404 proyectos con correos apagados y no tocan bajas', async () => {
		const db = getDb(d1.db);
		const client = await insertClient(d1.db, { slug: 'cafe', name: 'Café' });
		const disabled = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'apagado',
			name: 'Apagado'
		});
		const other = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'encendido',
			name: 'Encendido'
		});
		const anaRow = await insertUser(d1.db, { email: 'ana@example.com' });
		const ana: AuthUser = { id: anaRow.id, email: anaRow.email, isAdmin: false };
		await addMember(d1.db, disabled.id, ana.id);
		await addMember(d1.db, other.id, ana.id);
		await db.insert(projectNotifications).values([
			{ projectId: disabled.id, enabled: false, changedAt: new Date('2026-12-01T12:00:00Z') },
			{ projectId: other.id, enabled: true, changedAt: new Date('2026-12-01T12:00:00Z') }
		]);

		// POST ?/dejar sobre proyecto apagado -> 404 sin crear baja.
		const leaveErr = await catchHttpError(async () =>
			actions.dejar(makeEvent(ana, 'apagado') as unknown as Parameters<typeof actions.dejar>[0])
		);
		expect(leaveErr).toEqual({ status: 404, body: { status: 404, message: 'Not found' } });
		expect(await db.select().from(notificationOptouts)).toHaveLength(0);

		// Con baja de todo, POST ?/volver sobre proyecto apagado -> 404 sin quitar baja global ni crear bajas.
		await optOutAll(db, { userId: ana.id, source: 'link' });
		const resumeErr = await catchHttpError(async () =>
			actions.volver(makeEvent(ana, 'apagado') as unknown as Parameters<typeof actions.volver>[0])
		);
		expect(resumeErr).toEqual({ status: 404, body: { status: 404, message: 'Not found' } });
		expect(await db.select().from(notificationGlobalOptouts)).toHaveLength(1);
		expect(await db.select().from(notificationOptouts)).toHaveLength(0);
	});
});
