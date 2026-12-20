// Prueba de punta a punta (SC-002): el CLI real (`run`) crea admin, cliente, proyecto, invitación y
// token sobre `handleAdminRequest`, envía avance con `push --all` sobre `handleIngest`, y la persona
// invitada entra con `createLoginHarness` y ve el proyecto con su avance en `spec_states`.
import { TempRepo } from '@avances/cli/src/git-repo.test-helper.ts';
import { run } from '@avances/cli/src/index.ts';
import { requestCode, verifyCode } from '#lib/server/auth/login.js';
import { getDb } from '#lib/server/db/index.js';
import { specStates } from '#lib/server/db/schema.js';
import { handleIngest } from '#lib/server/ingest/service.js';
import { findProjectAccess } from '#lib/server/projects.js';
import { flushWaitUntil } from '#lib/server/testing/cloudflare-workers.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import {
	cookieHeaderFrom,
	createLoginHarness,
	formHeaders,
	nextIp
} from '#lib/server/testing/login-helpers.js';
import { createMailbox, type Mailbox } from '#lib/server/testing/mailbox.js';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { handleAdminRequest } from './api.js';
import {
	ADMIN_TEST_ORIGIN,
	ADMIN_TEST_TOKEN,
	adminDeps,
	resetAdminTables
} from './test-fixtures.js';

let d1: TestD1;
let mailbox: Mailbox;
let repo: TempRepo;

beforeAll(async () => {
	d1 = await createTestD1();
	mailbox = createMailbox();
	repo = TempRepo.create();
}, 30_000);

afterAll(async () => {
	repo.dispose();
	await d1.dispose();
});

beforeEach(async () => {
	await flushWaitUntil();
	await resetAdminTables(d1.db);
	mailbox.clear();
});

function createPortalFetch(now: () => Date): typeof fetch {
	return (input: RequestInfo | URL, init?: RequestInit) => {
		const request = new Request(input, init);
		const pathname = new URL(request.url).pathname;
		if (pathname.startsWith('/api/admin')) {
			return handleAdminRequest(adminDeps(d1, mailbox, now), request);
		}
		if (pathname === '/api/ingest') {
			return handleIngest({
				db: getDb(d1.db),
				rateLimiter: { limit: () => Promise.resolve({ success: true }) },
				request,
				now: now().getTime()
			});
		}
		return Promise.resolve(new Response('Not found', { status: 404 }));
	};
}

describe('flujo completo de administración a cliente (SC-002)', () => {
	it('CLI real → /api/admin → push --all → login del invitado → proyecto con avance', async () => {
		const now = () => new Date('2026-12-10T18:00:00Z');
		const portalFetch = createPortalFetch(now);
		// `underway admin` solo admite `https` fuera de la máquina (T182); el `fetch` de la prueba no sale.
		const adminEnv = {
			AVANCES_URL: 'https://portal.test',
			AVANCES_ADMIN_TOKEN: ADMIN_TEST_TOKEN
		};

		const r1 = await run(['admin', 'usuario', 'admin', '--email', 'dueno@example.com'], {
			env: adminEnv,
			fetch: portalFetch,
			now
		});
		expect(r1.code, r1.stderr).toBe(0);

		const r2 = await run(
			['admin', 'cliente', 'crear', '--slug', 'ejemplo', '--nombre', 'Ejemplo S.A.'],
			{ env: adminEnv, fetch: portalFetch, now }
		);
		expect(r2.code, r2.stderr).toBe(0);

		const r3 = await run(
			[
				'admin',
				'proyecto',
				'crear',
				'--cliente',
				'ejemplo',
				'--slug',
				'tienda',
				'--nombre',
				'Tienda en línea'
			],
			{ env: adminEnv, fetch: portalFetch, now }
		);
		expect(r3.code, r3.stderr).toBe(0);

		const r4 = await run(
			['admin', 'invitar', '--proyecto', 'tienda', '--email', 'cliente@example.com'],
			{ env: adminEnv, fetch: portalFetch, now }
		);
		expect(r4.code, r4.stderr).toBe(0);
		expect(mailbox.messagesTo('cliente@example.com')).toHaveLength(1);

		const r5 = await run(['admin', 'token', 'crear', '--proyecto', 'tienda'], {
			env: adminEnv,
			fetch: portalFetch,
			now
		});
		expect(r5.code, r5.stderr).toBe(0);
		const token = r5.stdout.split('\n')[0]?.trim() ?? '';
		expect(token).toMatch(/^avn_/);

		// Repo del cliente con `.avances.yml` y un spec con 2/3 tareas hechas.
		repo
			.write(
				'.avances.yml',
				`proyecto: tienda
etapas:
  - nombre: Catálogo
    specs:
      - id: 001-productos
        titulo: Lista de productos
`
			)
			.write('specs/001-productos/spec.md', '# Productos')
			.write(
				'specs/001-productos/tasks.md',
				'- [x] T001 Crear listado\n- [x] T002 Agregar filtros\n- [ ] T003 Paginación\n'
			)
			.commit('init tienda');

		const rPush = await run(['push', '--all'], {
			cwd: repo.dir,
			env: {
				AVANCES_URL: ADMIN_TEST_ORIGIN,
				AVANCES_TOKEN: token,
				GITHUB_REF_NAME: 'main'
			},
			fetch: portalFetch,
			sleep: () => Promise.resolve(),
			now
		});
		expect(rPush.code, rPush.stderr).toBe(0);

		// La persona invitada pide código y entra con Better Auth real.
		const h = createLoginHarness(d1.db, mailbox);
		const ip = nextIp();
		const reqRes = await requestCode({
			...h,
			email: 'cliente@example.com',
			ip,
			headers: formHeaders(ip)
		});
		expect(reqRes.status).toBe('ok');
		await flushWaitUntil();

		const code = mailbox.lastCodeFor('cliente@example.com');
		expect(code).toMatch(/^\d{6}$/);

		const verRes = await verifyCode({
			...h,
			email: 'cliente@example.com',
			code: code!,
			ip,
			headers: formHeaders(ip)
		});
		expect(verRes.status).toBe('ok');
		if (verRes.status !== 'ok') throw new Error('login fallido');

		const cookie = cookieHeaderFrom(verRes.headers);
		const session = await h.auth.api.getSession({ headers: new Headers({ cookie }) });
		expect(session?.user.email).toBe('cliente@example.com');

		const access = await findProjectAccess(
			getDb(d1.db),
			{
				id: session!.user.id,
				email: session!.user.email,
				isAdmin: Boolean(session!.user.isAdmin)
			},
			'tienda'
		);
		expect(access).toMatchObject({
			slug: 'tienda',
			name: 'Tienda en línea',
			clientName: 'Ejemplo S.A.',
			status: 'active'
		});

		const states = await getDb(d1.db)
			.select()
			.from(specStates)
			.where(eq(specStates.projectId, access!.id));
		expect(states).toHaveLength(1);
		expect(states[0]).toMatchObject({
			specId: '001-productos',
			status: 'in_progress',
			tasksTotal: 3,
			tasksDone: 2
		});
	});
});
