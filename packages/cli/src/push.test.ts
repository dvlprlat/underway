// US2: construcción del envío (escenarios 1 a 7 y 10) y flujo completo (8, 9, 11 y 12).
import { ingestPayloadSchema, type IngestPayload } from '@avances/core';
import { afterEach, describe, expect, it } from 'vitest';
import { TempRepo } from './git-repo.test-helper.ts';
import { run } from './index.ts';
import { buildPush, PushError } from './push.ts';
import { validateRepo } from './validar.ts';

const ZEROS = '0'.repeat(40);
const NOW = new Date('2026-12-15T18:04:00.000Z');
const CONFIG = `proyecto: demo
etapas:
  - nombre: Base
    fecha_estimada: 2026-12-20
    specs:
      - id: 001-setup
        titulo: Servidor
        tecnico: true
      - id: 002-catalogo
        titulo: Catálogo
        detalle: false
  - nombre: Venta
    specs:
      - id: 003-carrito
        titulo: Carrito
`;
const TASKS_12_OF_20 = `## Phase 1: Setup
${Array.from({ length: 20 }, (_, i) => `- [${i < 12 ? 'x' : ' '}] T${String(i + 1).padStart(3, '0')} [P] Tarea ${i + 1} en src/a${i}.ts`).join('\n')}
`;

const repos: TempRepo[] = [];
afterEach(() => {
	while (repos.length) repos.pop()!.dispose();
});

/** Repo con los tres specs en main, subido a origin. */
function clientRepo() {
	const r = TempRepo.create();
	repos.push(r);
	r.write('.avances.yml', CONFIG)
		.write('specs/001-setup/spec.md', '# Setup')
		.write('specs/001-setup/tasks.md', '- [x] T001 Crear base en src/db.ts\n- [ ] T002 Migrar\n')
		.write('specs/002-catalogo/spec.md', '# Catálogo')
		.write('specs/002-catalogo/plan.md', '# Plan')
		.write('specs/002-catalogo/tasks.md', '- [x] T001 Listar productos\n')
		.write('specs/003-carrito/spec.md', '# Carrito')
		.commit('init');
	r.addRemote();
	return r;
}

function plan(
	r: TempRepo,
	env: Record<string, string> = {},
	opts = { all: false, base: null as string | null }
) {
	const validation = validateRepo(r.dir);
	if (!validation.ok) throw new Error(validation.errors.join('\n'));
	return buildPush(r.dir, env, opts, validation.config, validation.specDirs, NOW);
}

const ids = (p: IngestPayload | null) => p?.specs.map((s) => s.id);

describe('buildPush', () => {
	it('escenario 1: solo cambia tasks.md de un spec → solo ese spec, sin config, con items limpios', () => {
		const r = clientRepo();
		const before = r.head();
		r.checkout('003-carrito', true).write('specs/003-carrito/tasks.md', TASKS_12_OF_20);
		r.write('specs/003-carrito/plan.md', '# Plan');
		const commit = r.commit('avance');
		const { payload } = plan(r, { GITHUB_EVENT_BEFORE: before });
		expect(payload).not.toBeNull();
		expect(payload!.config).toBeUndefined();
		expect(payload).toMatchObject({
			schemaVersion: 1,
			project: 'demo',
			branch: '003-carrito',
			commit,
			baseCommit: before,
			sentAt: '2026-12-15T18:04:00.000Z',
			full: false
		});
		expect(payload!.specs).toHaveLength(1);
		const spec = payload!.specs[0]!;
		expect(spec).toMatchObject({
			id: '003-carrito',
			files: { spec: true, plan: true, tasks: true },
			tasks: { total: 20, done: 12 }
		});
		expect(spec.items![0]).toEqual({ text: 'Tarea 1', done: true, phase: 'Phase 1: Setup' });
		expect(ingestPayloadSchema.safeParse(payload).success).toBe(true);
	});

	it('escenario 2: solo cambia .avances.yml → config completa y ningún spec', () => {
		const r = clientRepo();
		const before = r.head();
		r.write('.avances.yml', CONFIG.replace('2026-12-20', '2027-01-10')).commit('fecha');
		const { payload, notes } = plan(r, { GITHUB_EVENT_BEFORE: before });
		expect(payload!.specs).toEqual([]);
		expect(payload!.config?.etapas[0]!.fecha_estimada).toBe('2027-01-10');
		expect(notes).toContain('Specs incluidos: ninguno (solo la configuración).');
	});

	it('escenario 3: sin cambios en specs/ ni .avances.yml → no envía nada', () => {
		const r = clientRepo();
		const before = r.head();
		r.write('README.md', 'x').commit('docs');
		const result = plan(r, { GITHUB_EVENT_BEFORE: before });
		expect(result.payload).toBeNull();
		expect(result.nothingMessage).toBe(
			`Sin cambios en specs/ ni .avances.yml desde ${before.slice(0, 7)}. No se envió nada.`
		);
	});

	it('escenario 4: primer push de una rama nueva → compara contra el punto de separación', () => {
		const r = clientRepo();
		r.checkout('003-carrito', true).write('specs/003-carrito/tasks.md', TASKS_12_OF_20).commit('a');
		r.write('specs/003-carrito/plan.md', '# Plan').commit('b');
		const { payload, notes } = plan(r, {
			GITHUB_EVENT_BEFORE: ZEROS,
			GITHUB_REF_NAME: '003-carrito'
		});
		expect(ids(payload)).toEqual(['003-carrito']);
		expect(notes[0]).toContain('merge-base con origin/main');
	});

	it('escenario 5: base inexistente → merge-base; sin remoto → todos los specs', () => {
		const r = clientRepo();
		r.write('specs/003-carrito/tasks.md', TASKS_12_OF_20).commit('a');
		const withRemote = plan(r, { GITHUB_EVENT_BEFORE: 'a'.repeat(40) });
		expect(ids(withRemote.payload)).toEqual(['003-carrito']);
		expect(withRemote.notes[0]).toContain('se descarta');

		r.git('remote', 'remove', 'origin');
		const noBase = plan(r, { GITHUB_EVENT_BEFORE: 'a'.repeat(40) });
		expect(ids(noBase.payload)).toEqual(['001-setup', '002-catalogo', '003-carrito']);
		expect(noBase.payload!.full).toBe(true);
		expect(noBase.payload!.baseCommit).toBeNull();
		expect(noBase.payload!.config).toBeDefined();
	});

	it('escenario 6: técnico o detalle: false → conteo y estado, sin texto de tareas', () => {
		const r = clientRepo();
		const { payload } = plan(r, {}, { all: true, base: null });
		const byId = new Map(payload!.specs.map((s) => [s.id, s]));
		expect(byId.get('001-setup')).toEqual({
			id: '001-setup',
			files: { spec: true, plan: false, tasks: true },
			tasks: { total: 2, done: 1 }
		});
		expect(byId.get('002-catalogo')).not.toHaveProperty('items');
		expect(byId.get('003-carrito')!.items).toEqual([]);
		expect(JSON.stringify(payload)).not.toContain('Crear base');
	});

	it('escenario 7: --all → todos los specs de la rama y la config, sin mirar el diff', () => {
		const r = clientRepo();
		const { payload, notes } = plan(
			r,
			{ GITHUB_EVENT_BEFORE: r.head() },
			{ all: true, base: null }
		);
		expect(ids(payload)).toEqual(['001-setup', '002-catalogo', '003-carrito']);
		expect(payload!.full).toBe(true);
		expect(payload!.baseCommit).toBeNull();
		expect(payload!.config?.proyecto).toBe('demo');
		expect(notes[0]).toContain('--all');
	});

	it('--base fuerza la base', () => {
		const r = clientRepo();
		const first = r.head();
		r.write('specs/001-setup/tasks.md', '- [x] T001 a\n').commit('a');
		r.write('specs/003-carrito/tasks.md', '- [ ] T001 b\n').commit('b');
		const { payload } = plan(r, {}, { all: false, base: first });
		expect(ids(payload)).toEqual(['001-setup', '003-carrito']);
		expect(payload!.baseCommit).toBe(first);
	});

	it('carpeta borrada en el diff → aviso y no se envía', () => {
		const r = clientRepo();
		const before = r.head();
		r.write('.avances.yml', CONFIG).remove('specs/003-carrito').commit('borrar');
		r.write('specs/001-setup/tasks.md', '- [x] T001 a\n').commit('a');
		const { payload, warnings } = plan(r, { GITHUB_EVENT_BEFORE: before });
		expect(ids(payload)).toEqual(['001-setup']);
		expect(warnings).toEqual([
			'Aviso: specs/003-carrito cambió pero ya no existe en esta rama: no se envía (su estado en el portal no cambia).'
		]);
	});

	it('primer push a main de un repo nuevo (before en ceros) → no envía nada', () => {
		const r = clientRepo();
		const result = plan(r, { GITHUB_EVENT_BEFORE: ZEROS });
		expect(result.payload).toBeNull();
	});

	it('un spec de más de 10 000 tareas no se envía: error con la ruta', () => {
		const r = clientRepo();
		r.write('specs/003-carrito/tasks.md', '- [ ] T001 x\n'.repeat(10_001)).commit('enorme');
		expect(() => plan(r, {}, { all: true, base: null })).toThrow(PushError);
		expect(() => plan(r, {}, { all: true, base: null })).toThrow('specs[2].tasks.total');
	});
});

// Flujo completo con `run` y un fetch falso (escenarios 8 a 12).
describe('underway push (flujo)', () => {
	const json = (status: number, body: unknown) =>
		new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

	function fakeFetch(responses: Response[]) {
		const calls: { url: string; body: unknown; headers: unknown }[] = [];
		const fetch = ((url: string, init: RequestInit) => {
			calls.push({ url, body: JSON.parse(init.body as string), headers: init.headers });
			const next = responses.shift();
			return next ? Promise.resolve(next) : Promise.reject(new TypeError('fetch failed'));
		}) as typeof globalThis.fetch;
		return { fetch, calls };
	}

	const deps = (r: TempRepo, env: Record<string, string>, fetch: typeof globalThis.fetch) => ({
		cwd: r.dir,
		env,
		fetch,
		sleep: () => Promise.resolve(),
		now: () => NOW
	});

	it('escenario 8: --dry-run imprime el envío y no contacta al portal, con o sin token', async () => {
		const r = clientRepo();
		for (const env of [{}, { AVANCES_TOKEN: 'avn_x' }]) {
			const { fetch, calls } = fakeFetch([]);
			const result = await run(['push', '--all', '--dry-run'], deps(r, env, fetch));
			expect(result.code).toBe(0);
			expect(calls).toHaveLength(0);
			const payload = JSON.parse(result.stdout) as IngestPayload;
			expect(ingestPayloadSchema.safeParse(payload).success).toBe(true);
			expect(result.stdout).toContain('\n  "schemaVersion": 1');
			expect(result.stderr).toContain('--all: se envían todos los specs');
			expect(result.stderr).toContain('Specs incluidos: 001-setup, 002-catalogo, 003-carrito.');
		}
	});

	it('escenario 9: sin AVANCES_TOKEN valida, avisa y sale con 0 sin enviar', async () => {
		const r = clientRepo();
		const { fetch, calls } = fakeFetch([]);
		const result = await run(['push', '--all'], deps(r, { AVANCES_TOKEN: '' }, fetch));
		expect(result).toEqual({
			code: 0,
			stdout: '',
			stderr: 'AVANCES_TOKEN no está definido: se validó la configuración y no se envió nada.\n'
		});
		expect(calls).toHaveLength(0);
	});

	it('escenario 10: config inválida o spec sin entrada → código 1 con los mensajes de validar', async () => {
		const r = clientRepo();
		r.write('specs/004-pago/spec.md', '#').commit('nuevo spec');
		const { fetch, calls } = fakeFetch([]);
		const result = await run(['push'], deps(r, { AVANCES_TOKEN: 'avn_x' }, fetch));
		expect(result.code).toBe(1);
		expect(result.stderr).toContain('Faltan en .avances.yml: 004-pago');
		expect(calls).toHaveLength(0);
		const validar = await run(['validar'], { cwd: r.dir });
		expect(result.stderr).toBe(validar.stderr);
	});

	it('envío exitoso: POST a AVANCES_URL con el token y resumen en stdout', async () => {
		const r = clientRepo();
		const { fetch, calls } = fakeFetch([
			json(200, {
				snapshotId: 'snap-1',
				updatedSpecs: ['001-setup', '002-catalogo', '003-carrito'],
				events: 3
			})
		]);
		const result = await run(
			['push', '--all'],
			deps(r, { AVANCES_TOKEN: 'avn_x', AVANCES_URL: 'http://localhost:5173' }, fetch)
		);
		expect(result.code).toBe(0);
		expect(result.stdout).toBe(
			'Enviado: 3 specs (001-setup, 002-catalogo, 003-carrito), 3 eventos. Snapshot snap-1.\n'
		);
		expect(calls[0]!.url).toBe('http://localhost:5173/api/ingest');
		expect(calls[0]!.headers).toMatchObject({ authorization: 'Bearer avn_x' });
		expect((calls[0]!.body as IngestPayload).project).toBe('demo');
	});

	it('push sin cambios: no contacta al portal y sale con 0', async () => {
		const r = clientRepo();
		const { fetch, calls } = fakeFetch([]);
		const result = await run(
			['push'],
			deps(r, { AVANCES_TOKEN: 'avn_x', GITHUB_EVENT_BEFORE: r.head() }, fetch)
		);
		expect(result.code).toBe(0);
		expect(result.stdout).toContain('Sin cambios en specs/ ni .avances.yml desde');
		expect(calls).toHaveLength(0);
	});

	it('escenario 11: 400 missing_config → código 1 y sugiere push --all', async () => {
		const r = clientRepo();
		const before = r.head();
		r.write('specs/003-carrito/tasks.md', '- [ ] T001 x\n').commit('a');
		const { fetch } = fakeFetch([
			json(400, {
				error: 'missing_config',
				message:
					'El portal todavía no tiene la configuración de este proyecto. Haz un envío completo con push --all.'
			})
		]);
		const result = await run(
			['push'],
			deps(r, { AVANCES_TOKEN: 'avn_x', GITHUB_EVENT_BEFORE: before }, fetch)
		);
		expect(result.code).toBe(1);
		expect(result.stderr).toContain('El portal rechazó el envío (HTTP 400 missing_config)');
		expect(result.stderr).toContain(
			"Corre: underway push --all (en GitHub: Actions → avances → Run workflow con 'all')"
		);
	});

	it('otros rechazos muestran error, message y detail; sin reintentos', async () => {
		const r = clientRepo();
		const { fetch, calls } = fakeFetch([
			json(400, {
				error: 'invalid_payload',
				message: 'El envío no tiene el formato esperado.',
				detail: [{ path: 'specs[0].tasks.total', message: 'debe ser 10000 o menos' }]
			})
		]);
		const result = await run(['push', '--all'], deps(r, { AVANCES_TOKEN: 'avn_x' }, fetch));
		expect(result.code).toBe(1);
		expect(result.stderr).toContain(
			'El portal rechazó el envío (HTTP 400 invalid_payload): El envío no tiene el formato esperado.\n  specs[0].tasks.total: debe ser 10000 o menos\n'
		);
		expect(calls).toHaveLength(1);
	});

	it('escenario 12: portal caído o con 500 → 2 reintentos y código 1 con sugerencia', async () => {
		const r = clientRepo();
		const sleeps: number[] = [];
		const { fetch, calls } = fakeFetch([json(500, { error: 'internal_error', message: 'x' })]);
		const result = await run(['push', '--all'], {
			...deps(r, { AVANCES_TOKEN: 'avn_x' }, fetch),
			sleep: (ms: number) => {
				sleeps.push(ms);
				return Promise.resolve();
			}
		});
		expect(result.code).toBe(1);
		expect(calls).toHaveLength(3);
		expect(sleeps).toEqual([1000, 3000]);
		expect(result.stderr).toContain(
			'No se pudo enviar al portal (error de red: fetch failed). Reejecuta el workflow para reenviar.'
		);
	});

	it('git falla (no es un repo) → código 1 con mensaje claro', async () => {
		const r = clientRepo();
		r.remove('.git');
		const { fetch } = fakeFetch([]);
		const result = await run(['push'], deps(r, { AVANCES_TOKEN: 'avn_x' }, fetch));
		expect(result.code).toBe(1);
		expect(result.stderr).toContain('no es un repo de git');
	});
});
