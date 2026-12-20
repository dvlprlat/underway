// US4 (SC-003): el avance de una rama no retrocede al pasar por `main`. Corre el CLI real (`run`) sobre
// un repo de git temporal y le entrega cada petición a `handleIngest` con la D1 del arnés.
import { run } from '@avances/cli/src/index.ts';
import { TempRepo } from '@avances/cli/src/git-repo.test-helper.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '#lib/server/db/index.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import { handleIngest } from './service.js';
import { seedIngestFixtures, type IngestFixtures } from './test-fixtures.js';

// Levantar el proxy de wrangler en frío puede tardar más que el límite por defecto de un hook.
let d1: TestD1;
let fx: IngestFixtures;
let repo: TempRepo;

beforeAll(async () => {
	d1 = await createTestD1();
	fx = await seedIngestFixtures(d1.db);
	repo = TempRepo.create();
}, 30_000);
afterAll(async () => {
	repo.dispose();
	await d1.dispose();
});

const CONFIG = `proyecto: demo
etapas:
  - nombre: Base
    specs:
      - id: 001-setup
        titulo: Servidor
        tecnico: true
  - nombre: Venta
    specs:
      - id: 003-carrito
        titulo: Carrito
`;
const tasks = (done: number) =>
	`## Phase 1\n${Array.from({ length: 20 }, (_, i) => `- [${i < done ? 'x' : ' '}] T${String(i + 1).padStart(3, '0')} Tarea ${i + 1}`).join('\n')}\n`;

let clock = Date.parse('2026-12-15T18:00:00Z');
/** `fetch` del CLI que entrega la petición al servicio de ingesta, sin red. */
const portalFetch = ((url: string, init: RequestInit) => {
	clock += 60_000;
	return handleIngest({
		db: getDb(d1.db),
		rateLimiter: { limit: () => Promise.resolve({ success: true }) },
		request: new Request(url, init),
		now: clock
	});
}) as typeof fetch;

/** Lo que haría el workflow de GitHub en un push: `node .github/avances.mjs push`. */
async function push(branch: string, before: string) {
	repo.push(branch);
	return run(['push'], {
		cwd: repo.dir,
		env: {
			AVANCES_TOKEN: fx.demo.token,
			AVANCES_URL: 'http://portal.test',
			GITHUB_EVENT_BEFORE: before,
			GITHUB_REF_NAME: branch,
			AVANCES_DEFAULT_BRANCH: 'main'
		},
		fetch: portalFetch,
		sleep: () => Promise.resolve(),
		now: () => new Date(clock)
	});
}

const carrito = async () =>
	d1.db
		.prepare(
			"SELECT status, tasks_total, tasks_done, branch FROM spec_states WHERE spec_id = '003-carrito'"
		)
		.first<{ status: string; tasks_total: number; tasks_done: number; branch: string }>();

describe('ramas (US4)', () => {
	it('12/20 en la rama, main sin tocar el spec no lo pisa, el merge deja 20/20 en main', async () => {
		// Estado inicial en main con la config y el spec vacío, cargado con --all.
		repo
			.write('.avances.yml', CONFIG)
			.write('specs/001-setup/spec.md', '# Setup')
			.write('specs/003-carrito/spec.md', '# Carrito')
			.write('specs/003-carrito/tasks.md', tasks(0))
			.commit('init');
		repo.addRemote();
		const all = await run(['push', '--all'], {
			cwd: repo.dir,
			env: {
				AVANCES_TOKEN: fx.demo.token,
				AVANCES_URL: 'http://portal.test',
				GITHUB_REF_NAME: 'main'
			},
			fetch: portalFetch,
			now: () => new Date(clock)
		});
		expect(all.code, all.stderr).toBe(0);
		expect(await carrito()).toMatchObject({ tasks_done: 0, branch: 'main' });

		// 1. Push de la rama 003-carrito con 12 de 20.
		const forkPoint = repo.head();
		repo
			.checkout('003-carrito', true)
			.write('specs/003-carrito/tasks.md', tasks(12))
			.commit('avance');
		const branchPush = await push('003-carrito', '0'.repeat(40));
		expect(branchPush.code, branchPush.stderr).toBe(0);
		expect(branchPush.stdout).toContain('Enviado: 1 spec (003-carrito)');
		expect(await carrito()).toEqual({
			status: 'in_progress',
			tasks_total: 20,
			tasks_done: 12,
			branch: '003-carrito'
		});

		// 2. Push de main que no toca specs/003-carrito: no lo envía y el estado no retrocede.
		repo.checkout('main').write('specs/001-setup/plan.md', '# Plan').commit('otro cambio');
		const mainPush = await push('main', forkPoint);
		expect(mainPush.code, mainPush.stderr).toBe(0);
		expect(mainPush.stdout).toContain('Enviado: 1 spec (001-setup)');
		expect(await carrito()).toEqual({
			status: 'in_progress',
			tasks_total: 20,
			tasks_done: 12,
			branch: '003-carrito'
		});

		// 3. Merge a main con el spec terminado: 20 de 20, done, en main.
		const beforeMerge = repo.head();
		repo.checkout('003-carrito').write('specs/003-carrito/tasks.md', tasks(20)).commit('terminado');
		repo.checkout('main').merge('003-carrito');
		const mergePush = await push('main', beforeMerge);
		expect(mergePush.code, mergePush.stderr).toBe(0);
		expect(await carrito()).toEqual({
			status: 'done',
			tasks_total: 20,
			tasks_done: 20,
			branch: 'main'
		});
	});
});
