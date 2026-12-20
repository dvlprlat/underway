// Prueba comparativa CLI/App (SC-004, R14, T031): el mismo contenido leído por el CLI real (`buildPush`
// sobre un repo de git temporal, guardado con `applyIngest` origen token) y por la App (`readRepo` sobre
// el falso de GitHub) deja iguales `spec_states`, `events` y `payload_json`. Se ignoran ids, fechas,
// `sentAt` y `source`, y también los SHA de commit: el falso no calcula SHA de git.
import { buildPush } from '@avances/cli/src/push.ts';
import { listSpecDirs, readConfig } from '@avances/cli/src/repo.ts';
import { TempRepo } from '@avances/cli/src/git-repo.test-helper.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '#lib/server/db/index.js';
import { applyIngest } from '#lib/server/ingest/service.js';
import { seedIngestFixtures, type IngestFixtures } from '#lib/server/ingest/test-fixtures.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import type { FakeFiles, FakeGithub, FakeRepo } from './fake-github.js';
import { readRepo } from './read-repo.js';
import { fakeWithRepo, githubDeps, seedConnection, testClock } from './test-fixtures.js';

const SECRET_TECH = 'FRASE-TECNICA-PARIDAD-11aa';
const SECRET_BRANCH = 'FRASE-RAMA-SIN-DETALLE-22bb';

const config = (detalleCarrito: boolean) => `proyecto: demo
etapas:
  - nombre: Base
    fecha_estimada: 2026-12-20
    specs:
      - id: 001-setup
        titulo: Servidor
        tecnico: true
      - id: 002-catalogo
        titulo: Catálogo
  - nombre: Venta
    specs:
      - id: 003-carrito
        titulo: Carrito
        detalle: ${String(detalleCarrito)}
`;

const MAIN: FakeFiles = {
	'.avances.yml': config(true),
	'specs/001-setup/spec.md': '# Setup',
	'specs/001-setup/plan.md': '# Plan',
	'specs/001-setup/tasks.md': `## Phase 1\n- [x] T001 ${SECRET_TECH}\n- [ ] T002 Otra\n`,
	'specs/002-catalogo/spec.md': '# Catálogo',
	'specs/003-carrito/spec.md': '# Carrito',
	'specs/003-carrito/plan.md': '# Plan',
	'specs/003-carrito/tasks.md':
		'## Phase 1: Setup\n- [x] T001 [P] [US1] Crear el carrito en `src/cart.ts`\n- [ ] T002 Pagar\n',
	'README.md': 'no se lee'
};

let gitRepo: TempRepo;
let cliD1: TestD1;
let appD1: TestD1;
let cliFx: IngestFixtures;
let appFx: IngestFixtures;
let gh: FakeGithub;
let fake: FakeRepo;
let connectionId: string;
const clock = testClock();

function writeAll(files: FakeFiles) {
	for (const [rel, content] of Object.entries(files)) {
		if (typeof content !== 'string') throw new Error('solo texto en esta prueba');
		gitRepo.write(rel, content);
	}
}

beforeAll(async () => {
	cliD1 = await createTestD1();
	appD1 = await createTestD1();
	cliFx = await seedIngestFixtures(cliD1.db);
	appFx = await seedIngestFixtures(appD1.db);
	gitRepo = TempRepo.create();
	({ gh, repo: fake } = fakeWithRepo());
	connectionId = await seedConnection(appD1.db, appFx.demo.projectId);
}, 60_000);
afterAll(async () => {
	gitRepo.dispose();
	await cliD1.dispose();
	await appD1.dispose();
});

/** Lo que manda el CLI en `cwd` con `env`, guardado por el camino del token. */
async function cliPush(env: Record<string, string>, all: boolean) {
	const read = readConfig(gitRepo.dir);
	if (!read.ok) throw new Error(read.errors.join('\n'));
	const plan = buildPush(
		gitRepo.dir,
		env,
		{ all, base: null },
		read.config,
		listSpecDirs(gitRepo.dir),
		new Date(clock.now())
	);
	if (!plan.payload) throw new Error('el CLI no armó envío');
	return applyIngest(
		{ db: getDb(cliD1.db), now: clock.now() },
		{ projectId: cliFx.demo.projectId, projectSlug: 'demo', configJson: await storedConfig(cliD1) },
		{ kind: 'token', tokenId: cliFx.demo.tokenId },
		plan.payload
	);
}

async function storedConfig(d1: TestD1) {
	const row = await d1.db
		.prepare("SELECT config_json FROM projects WHERE slug = 'demo'")
		.first<{ config_json: string | null }>();
	return row?.config_json ?? null;
}

/** Todo lo que guardaron los dos caminos, sin ids, fechas, `sentAt`, `source` ni SHA de commit. */
async function stored(d1: TestD1) {
	const states = await d1.db
		.prepare(
			'SELECT spec_id, status, tasks_total, tasks_done, items_json, has_spec, has_plan, has_tasks, branch FROM spec_states ORDER BY spec_id'
		)
		.all();
	const events = await d1.db
		.prepare(
			'SELECT e.spec_id, e.stage_name, e.type, e.detail_json FROM events e JOIN snapshots s ON s.id = e.snapshot_id ORDER BY s.received_at, e.rowid'
		)
		.all();
	const snapshots = await d1.db
		.prepare('SELECT branch, payload_json FROM snapshots ORDER BY received_at')
		.all<{ branch: string; payload_json: string }>();
	const payloads = snapshots.results.map((row) => {
		const payload = JSON.parse(row.payload_json) as Record<string, unknown>;
		delete payload.sentAt;
		delete payload.commit;
		payload.baseCommit = payload.baseCommit === null ? null : 'base';
		return { branch: row.branch, payload };
	});
	const project = await storedConfig(d1);
	return { states: states.results, events: events.results, payloads, project };
}

async function dump(d1: TestD1): Promise<string> {
	const tables = await d1.db
		.prepare(
			"SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'"
		)
		.all<{ name: string }>();
	const parts: string[] = [];
	for (const { name } of tables.results) {
		parts.push(JSON.stringify((await d1.db.prepare(`SELECT * FROM "${name}"`).all()).results));
	}
	return parts.join('\n');
}

describe('CLI y App guardan lo mismo (SC-004)', () => {
	it('lectura completa y push incremental con config divergente en la rama', async () => {
		// 1. main: --all por el CLI y lectura completa por la App.
		writeAll(MAIN);
		gitRepo.commit('main');
		const m1 = fake.commit(MAIN);
		clock.advance(60_000);
		expect(await cliPush({ GITHUB_REF_NAME: 'main' }, true)).toMatchObject({ ok: true });
		expect(
			await readRepo(githubDeps(appD1.db, gh, clock), { id: connectionId }, { kind: 'full' })
		).toMatchObject({ ok: true });

		// 2. Rama: un commit pone `detalle: false` en 003-carrito (la config guardada dice `true`) y el
		//    siguiente cambia su tasks.md sin tocar .avances.yml respecto de su base.
		gitRepo.checkout('feature', true);
		const branchConfig = { ...MAIN, '.avances.yml': config(false) };
		writeAll(branchConfig);
		const f1 = gitRepo.commit('detalle false');
		const branchTasks = {
			...branchConfig,
			'specs/003-carrito/tasks.md': `## Phase 1\n- [x] T001 ${SECRET_BRANCH}\n- [x] T002 Pagar\n- [ ] T003 Enviar\n`
		};
		writeAll(branchTasks);
		gitRepo.commit('tareas');
		const fakeF1 = fake.commit(branchConfig, { parent: m1, branch: 'feature' });
		const fakeF2 = fake.commit(branchTasks, { branch: 'feature' });

		clock.advance(60_000);
		expect(
			await cliPush({ GITHUB_REF_NAME: 'feature', GITHUB_EVENT_BEFORE: f1 }, false)
		).toMatchObject({ ok: true, updatedSpecs: ['003-carrito'] });
		expect(
			await readRepo(
				githubDeps(appD1.db, gh, clock),
				{ id: connectionId },
				{
					kind: 'push',
					push: {
						ref: 'refs/heads/feature',
						before: fakeF1,
						after: fakeF2,
						created: false,
						deleted: false,
						forced: false
					}
				}
			)
		).toMatchObject({ ok: true, updatedSpecs: ['003-carrito'] });

		// 3. Lo guardado es igual por los dos caminos.
		const cli = await stored(cliD1);
		const app = await stored(appD1);
		expect(app).toEqual(cli);
		expect(cli.payloads).toHaveLength(2);
		expect(cli.payloads[1].payload).not.toHaveProperty('config');

		// 4. Regla 3: ni el texto del técnico ni el de la rama con `detalle: false` están en ninguna tabla.
		for (const d1 of [cliD1, appD1]) {
			const all = await dump(d1);
			expect(all).not.toContain(SECRET_TECH);
			expect(all).not.toContain(SECRET_BRANCH);
		}
		expect(gh.violations).toEqual([]);
	});
});
