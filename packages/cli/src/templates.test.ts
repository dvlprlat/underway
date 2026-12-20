// Plantillas de templates/ (US5, FR-019) y auto-reporte del portal (US6, FR-028 y FR-029).
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { avancesConfigSchema, ingestPayloadSchema, MAX_TASK_TEXT } from '@avances/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { run } from './index.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const TEMPLATES = path.join(ROOT, 'templates');

interface Step {
	uses?: string;
	run?: string;
	with?: Record<string, unknown>;
	env?: Record<string, string>;
}
interface Workflow {
	on: { push: { branches: string[] }; workflow_dispatch: { inputs: { all: { type: string } } } };
	jobs: { push: { if?: string; 'runs-on': string; steps: Step[] } };
}

describe('templates/avances.yml', () => {
	let dir: string;
	beforeAll(() => {
		dir = mkdtempSync(path.join(tmpdir(), 'avances-plantilla-'));
	});
	afterAll(() => rmSync(dir, { recursive: true, force: true }));

	it('cumple el esquema y usa todos los campos de §2', () => {
		const raw = parse(readFileSync(path.join(TEMPLATES, 'avances.yml'), 'utf8')) as Record<
			string,
			unknown
		>;
		const config = avancesConfigSchema.parse(raw);
		expect(Object.keys(raw).sort()).toEqual(['estado', 'etapas', 'pendientes_cliente', 'proyecto']);
		const specs = config.etapas.flatMap((e) => e.specs);
		expect(specs.some((s) => s.tecnico)).toBe(true);
		expect(specs.some((s) => !s.tecnico && !s.detalle)).toBe(true);
		expect(config.etapas.some((e) => e.fecha_estimada)).toBe(true);
		expect(config.pendientes_cliente).toHaveLength(1);
	});

	it('pasa validar en un repo con los specs que declara', async () => {
		copyFileSync(path.join(TEMPLATES, 'avances.yml'), path.join(dir, '.avances.yml'));
		for (const id of ['001-setup', '002-catalogo', '003-carrito']) {
			mkdirSync(path.join(dir, 'specs', id), { recursive: true });
			writeFileSync(path.join(dir, 'specs', id, 'spec.md'), '# Spec\n');
		}
		expect(await run(['validar'], { cwd: dir })).toEqual({
			code: 0,
			stdout: 'Configuración válida: 3 specs en 2 etapas.\n',
			stderr: ''
		});
	});
});

describe('templates/github-workflow.yml (§4.2)', () => {
	const workflow = parse(
		readFileSync(path.join(TEMPLATES, 'github-workflow.yml'), 'utf8')
	) as Workflow;
	const steps = workflow.jobs.push.steps;

	it('corre en push a cualquier rama y a mano con la opción all', () => {
		expect(workflow.on.push.branches).toEqual(['**']);
		expect(workflow.on.workflow_dispatch.inputs.all.type).toBe('boolean');
	});

	it('clona la historia completa y usa Node 24', () => {
		expect(steps[0]).toEqual({ uses: 'actions/checkout@v7', with: { 'fetch-depth': 0 } });
		expect(steps[1]).toEqual({ uses: 'actions/setup-node@v7', with: { 'node-version': 24 } });
	});

	it('corre node .github/avances.mjs push y deja a la vista la dirección del portal', () => {
		const step = steps[2]!;
		expect(step.run).toBe("node .github/avances.mjs push ${{ inputs.all && '--all' || '' }}");
		expect(step.env).toEqual({
			AVANCES_TOKEN: '${{ secrets.AVANCES_TOKEN }}',
			AVANCES_URL: 'https://avances.astel.mx',
			GITHUB_EVENT_BEFORE: '${{ github.event.before }}',
			AVANCES_DEFAULT_BRANCH: '${{ github.event.repository.default_branch }}'
		});
	});
});

describe('el portal se reporta a sí mismo (US6)', () => {
	it('.github/workflows/avances.yml es la plantilla con templates/avances.mjs, sin AVANCES_URL y solo en el repo de Astel', () => {
		const template = readFileSync(path.join(TEMPLATES, 'github-workflow.yml'), 'utf8');
		const own = readFileSync(path.join(ROOT, '.github/workflows/avances.yml'), 'utf8');
		// El portal es la instancia de Astel: usa la dirección por defecto del CLI (spec 010, T145).
		const expected = template
			.replace('node .github/avances.mjs push', 'node templates/avances.mjs push')
			.replace(/^ *AVANCES_URL:.*\n/m, '');
		// La única otra diferencia: el job solo corre en el repo privado de la instancia de Astel. La copia
		// pública (dvlprlat/underway) no tiene el secreto AVANCES_TOKEN y fallaría en cada push. La
		// plantilla de los clientes no lleva esta condición.
		const ownWorkflow = parse(own) as Workflow;
		expect(ownWorkflow.jobs.push.if).toBe("github.repository == 'dvlprlat/underway-astel'");
		delete ownWorkflow.jobs.push.if;
		expect(ownWorkflow).toEqual(parse(expected));
	});

	it('validar pasa sobre la raíz del repo del portal (FR-029)', async () => {
		const result = await run(['validar'], { cwd: ROOT });
		expect(result.code, result.stderr).toBe(0);
	});

	it('push --all --dry-run da un envío válido, sin textos de más de 500 (FR-029)', async () => {
		const result = await run(['push', '--all', '--dry-run'], { cwd: ROOT, env: {} });
		expect(result.code, result.stderr).toBe(0);
		const payload = ingestPayloadSchema.parse(JSON.parse(result.stdout));
		expect(payload.project).toBe('avances');
		const texts = payload.specs.flatMap((s) => s.items ?? []).map((i) => i.text);
		expect(texts.length).toBeGreaterThan(0);
		expect(Math.max(...texts.map((t) => t.length))).toBeLessThanOrEqual(MAX_TASK_TEXT);
		// 001-base es técnico: manda su conteo pero no el texto de sus tareas (principio III).
		const base = payload.specs.find((s) => s.id === '001-base');
		expect(base?.tasks.total).toBeGreaterThan(0);
		expect(base).not.toHaveProperty('items');
	});
});
