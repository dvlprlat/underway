// El `load` del Resumen (`/p/[slug]`) contra D1 local (T023).
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '#lib/server/auth/types.js';
import {
	SAMPLE_STATES,
	sampleConfig,
	setProjectConfig,
	setSpecState
} from '#lib/server/project-view-fixtures.js';
import type { SummaryView } from '#lib/server/report.js';
import {
	addMember,
	fillTestEnv,
	insertClient,
	insertProject,
	insertUser,
	type UserFixture
} from '#lib/server/testing/access-fixtures.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { createMailbox } from '#lib/server/testing/mailbox.js';
import { csr } from './+layout.server.js';
import { load } from './+page.server.js';

const RECEIVED_AT = new Date('2026-12-09T20:05:00Z');
const asUser = (u: UserFixture): AuthUser => ({ id: u.id, email: u.email, isAdmin: u.isAdmin });

async function visit(user: AuthUser | null, slug: string) {
	const setHeaders = vi.fn();
	const event = {
		url: new URL(`https://avances.astel.mx/p/${slug}`),
		params: { slug },
		locals: { user, session: null, authUnavailable: false },
		setHeaders
	} as unknown as Parameters<typeof load>[0];
	const data = (await load(event)) as { summary: SummaryView; now: Date; isAdmin?: true };
	return { summary: data.summary, now: data.now, data, setHeaders };
}

describe('load de /p/[slug] (Resumen)', () => {
	const mailbox = createMailbox();
	let d1: TestD1;
	let member: AuthUser;
	let admin: AuthUser;

	beforeAll(async () => {
		d1 = await createTestD1();
		const client = await insertClient(d1.db, { slug: 'ejemplo', name: 'Cliente de ejemplo' });
		const demo = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'demo',
			name: 'Proyecto demo'
		});
		await insertProject(d1.db, { clientId: client.id, slug: 'ajeno', name: 'Proyecto ajeno' });

		const person = await insertUser(d1.db, { email: 'cliente@example.com' });
		member = asUser(person);
		admin = asUser(await insertUser(d1.db, { email: 'admin@example.com', isAdmin: true }));
		await addMember(d1.db, demo.id, person.id);

		await setProjectConfig(d1.db, demo.id, sampleConfig('demo'), RECEIVED_AT);
		for (const state of SAMPLE_STATES) {
			await setSpecState(d1.db, demo.id, { ...state, updatedAt: RECEIVED_AT });
		}
	}, 30_000);

	afterAll(() => d1.dispose());
	beforeEach(() => fillTestEnv({ db: d1.db, mailbox }));

	it('el layout del reporte desactiva la hidratación (csr = false, T76/T158)', () => {
		expect(csr).toBe(false);
	});

	it('devuelve el Resumen con el porcentaje real, partes y encabezado del proyecto', async () => {
		const { summary, setHeaders } = await visit(member, 'demo');
		expect(setHeaders).toHaveBeenCalledWith({ 'cache-control': 'private, no-store' });
		expect(summary).toMatchObject({
			kind: 'ready',
			header: {
				kind: 'ready',
				project: {
					slug: 'demo',
					name: 'Proyecto demo',
					clientName: 'Cliente de ejemplo',
					status: 'active',
					projectCount: 1
				},
				progress: { total: 29, done: 16, percent: 55, pendingSpecs: 3 },
				lastUpdatedAt: RECEIVED_AT
			},
			parts: { done: 1, inProgress: 3, pending: 3, total: 7 }
		});
	});

	it('sin config válida devuelve kind empty sin error', async () => {
		const client = await insertClient(d1.db, { slug: 'cli-vacio', name: 'Vacío' });
		await insertProject(d1.db, { clientId: client.id, slug: 'sin-datos', name: 'Sin datos' });
		const { summary } = await visit(admin, 'sin-datos');
		expect(summary).toMatchObject({
			kind: 'empty',
			header: { kind: 'empty', project: { name: 'Sin datos' } }
		});
	});

	it('el porcentaje baja cuando crece el alcance y una fila huérfana no cuenta', async () => {
		const client = await insertClient(d1.db, { slug: 'otro-cliente', name: 'Otro cliente' });
		const growing = await insertProject(d1.db, {
			clientId: client.id,
			slug: 'crece',
			name: 'Crece'
		});
		await addMember(d1.db, growing.id, member.id);
		await setProjectConfig(d1.db, growing.id, sampleConfig('crece'), RECEIVED_AT);
		const set = (specId: string, total: number, done: number) =>
			setSpecState(d1.db, growing.id, {
				specId,
				status: done === total ? 'done' : 'in_progress',
				total,
				done,
				updatedAt: RECEIVED_AT
			});
		await set('001-base', 4, 3);
		await set('002-catalogo', 5, 5);
		await set('003-carrito', 6, 2);
		await set('004-pagos', 5, 2);
		await set('099-quitado', 500, 0);

		const before = (await visit(member, 'crece')).summary;
		expect(before.kind === 'ready' && before.header.progress).toMatchObject({
			total: 20,
			done: 12,
			percent: 60
		});

		await set('004-pagos', 9, 2);
		const after = (await visit(member, 'crece')).summary;
		expect(after.kind === 'ready' && after.header.progress).toMatchObject({
			total: 24,
			done: 12,
			percent: 50
		});
	});
});
