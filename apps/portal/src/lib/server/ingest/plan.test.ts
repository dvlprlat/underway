// Cálculo puro de la ingesta, sin base (data-model.md §4 y §5).
import { avancesConfigSchema, ingestPayloadSchema, type IngestPayload } from '@avances/core';
import { describe, expect, it } from 'vitest';
import type { IngestAuth } from './auth.js';
import { checkIngest, planIngest, sanitizePayload, type PrevSpecState } from './plan.js';

const config = (estado = 'activo', fecha = '2026-12-20') =>
	avancesConfigSchema.parse({
		proyecto: 'demo',
		estado,
		etapas: [
			{
				nombre: 'Base',
				fecha_estimada: fecha,
				specs: [
					{ id: '001-setup', titulo: 'Servidor', tecnico: true },
					{ id: '002-catalogo', titulo: 'Catálogo', detalle: false }
				]
			},
			{ nombre: 'Venta', specs: [{ id: '003-carrito', titulo: 'Carrito' }] }
		]
	});

const auth = (configJson: string | null = null): IngestAuth => ({
	tokenId: 'tok',
	projectId: 'p1',
	projectSlug: 'demo',
	configJson,
	status: 'active'
});

const items = (total: number, done: number, text = 'T001 [P] Tarea en src/x.ts') =>
	Array.from({ length: total }, (_, i) => ({ text, done: i < done, phase: ' Fase 1 ' }));

function payload(overrides: Partial<Record<string, unknown>> = {}): IngestPayload {
	return ingestPayloadSchema.parse({
		schemaVersion: 1,
		project: 'demo',
		branch: '003-carrito',
		commit: 'a1b2c3d',
		baseCommit: null,
		sentAt: '2026-12-15T18:04:00Z',
		full: false,
		config: config(),
		specs: [
			{
				id: '001-setup',
				files: { spec: true, plan: true, tasks: true },
				tasks: { total: 2, done: 1 },
				items: items(2, 1, 'Secreto técnico del cliente')
			},
			{
				id: '003-carrito',
				files: { spec: true, plan: true, tasks: true },
				tasks: { total: 12, done: 3 },
				items: items(12, 3)
			}
		],
		...overrides
	});
}

let seq = 0;
const newId = () => `id-${++seq}`;
const NOW = new Date('2026-12-15T18:05:00Z');

describe('checkIngest (comprobaciones 6 a 9)', () => {
	it('payload.project distinto del token → project_mismatch, con o sin config', () => {
		expect(checkIngest(auth(), payload({ project: 'otro' }))).toEqual({
			ok: false,
			code: 'project_mismatch'
		});
		const sinConfig = payload({ project: 'otro' });
		delete sinConfig.config;
		expect(checkIngest(auth(), sinConfig)).toMatchObject({ code: 'project_mismatch' });
	});

	it('sin config en el envío ni guardada → missing_config', () => {
		const p = payload();
		delete p.config;
		expect(checkIngest(auth(), p)).toEqual({ ok: false, code: 'missing_config' });
	});

	it('config efectiva de otro proyecto → project_mismatch', () => {
		const other = { ...config(), proyecto: 'otro' };
		expect(checkIngest(auth(), payload({ config: other }))).toMatchObject({
			code: 'project_mismatch'
		});
	});

	it('spec fuera de la config efectiva → unknown_spec con la lista', () => {
		const p = payload();
		p.specs.push({
			id: '999-x',
			files: { spec: true, plan: false, tasks: false },
			tasks: { total: 0, done: 0 }
		});
		expect(checkIngest(auth(), p)).toEqual({
			ok: false,
			code: 'unknown_spec',
			detail: { specs: ['999-x'] }
		});
	});

	it('sin config en el envío usa la guardada (FR-023)', () => {
		const p = payload();
		delete p.config;
		const check = checkIngest(auth(JSON.stringify(config())), p);
		expect(check.ok).toBe(true);
		if (check.ok) expect(check.effectiveConfig.proyecto).toBe('demo');
	});
});

describe('planIngest', () => {
	function plan(p: IngestPayload, stored: string | null, prev = new Map<string, PrevSpecState>()) {
		const check = checkIngest(auth(stored), p);
		if (!check.ok) throw new Error(check.code);
		return planIngest({
			auth: auth(stored),
			payload: p,
			...check,
			prevStates: prev,
			now: NOW,
			newId
		});
	}

	it('descarta el texto de un spec técnico del snapshot y del estado (principio III)', () => {
		const result = plan(payload(), null);
		expect(result.snapshot.payloadJson).not.toContain('Secreto técnico');
		const setup = result.specStates.find((s) => s.specId === '001-setup')!;
		expect(setup.itemsJson).toBeNull();
		expect(setup).toMatchObject({ tasksTotal: 2, tasksDone: 1, status: 'in_progress' });
	});

	it('vuelve a limpiar textos y fases y recalcula el estado', () => {
		const result = plan(payload(), null);
		const carrito = result.specStates.find((s) => s.specId === '003-carrito')!;
		const saved = JSON.parse(carrito.itemsJson!) as { text: string; phase: string }[];
		expect(saved[0]).toEqual({ text: 'Tarea', done: true, phase: 'Fase 1' });
		expect(carrito).toMatchObject({
			status: 'in_progress',
			branch: '003-carrito',
			commit: 'a1b2c3d',
			snapshotId: result.snapshot.id,
			updatedAt: NOW
		});
	});

	it('primera config: guarda config, reabre como activo y un status_changed por spec', () => {
		const result = plan(payload(), null);
		expect(result.project).toEqual({
			configJson: JSON.stringify(config()),
			configReceivedAt: NOW,
			status: 'active',
			closedAt: null
		});
		expect(result.events.map((e) => [e.type, e.specId])).toEqual([
			['status_changed', '001-setup'],
			['status_changed', '003-carrito']
		]);
		expect(result.response).toEqual({
			snapshotId: result.snapshot.id,
			updatedSpecs: ['001-setup', '003-carrito'],
			events: 2
		});
	});

	it('orden de eventos: por spec (tasks_* antes que status_changed) y luego fechas', () => {
		const prev = new Map<string, PrevSpecState>([
			['001-setup', { status: 'done', total: 1 }],
			['003-carrito', { status: 'in_progress', total: 10 }]
		]);
		const result = plan(
			payload({ config: config('terminado', '2027-01-10') }),
			JSON.stringify(config()),
			prev
		);
		expect(result.events.map((e) => [e.type, e.specId ?? e.stageName, e.detailJson])).toEqual([
			['tasks_added', '001-setup', '{"from":1,"to":2}'],
			['status_changed', '001-setup', '{"from":"done","to":"in_progress"}'],
			['tasks_added', '003-carrito', '{"from":10,"to":12}'],
			['date_changed', 'Base', '{"from":"2026-12-20","to":"2027-01-10"}']
		]);
		expect(result.project).toMatchObject({ status: 'finished', closedAt: NOW });
		expect(result.events.every((e) => e.snapshotId === result.snapshot.id)).toBe(true);
	});

	it('sin config en el envío no toca el proyecto; mismo estado tampoco cambia status', () => {
		const p = payload();
		delete p.config;
		expect(plan(p, JSON.stringify(config())).project).toBeNull();
		expect(plan(payload(), JSON.stringify(config())).project).toEqual({
			configJson: JSON.stringify(config()),
			configReceivedAt: NOW
		});
	});

	it('sanitizePayload no toca specs con detalle sin items', () => {
		const p = payload();
		delete p.specs[1].items;
		expect(sanitizePayload(p, config()).specs[1]).not.toHaveProperty('items');
	});
});
