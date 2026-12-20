import { describe, expect, it } from 'vitest';
import { avancesConfigSchema } from './config.ts';
import { specEntries } from './coverage.ts';
import { toPayloadSpec } from './payload-spec.ts';
import { readSpec } from './spec-reading.ts';

const reading = readSpec({
	id: '001-a',
	specMd: '# A',
	planMd: null,
	tasksMd: '- [x] T001 Tarea secreta\n- [ ] T002 Otra'
});

const entriesFor = (spec: Record<string, unknown>) =>
	specEntries(
		avancesConfigSchema.parse({
			proyecto: 'demo',
			etapas: [{ nombre: 'Base', specs: [{ id: '001-a', titulo: 'A', ...spec }] }]
		})
	);

describe('toPayloadSpec', () => {
	it('normal (detalle por defecto): lleva files, tasks e items', () => {
		expect(toPayloadSpec(reading, entriesFor({}).get('001-a'))).toEqual({
			id: '001-a',
			files: { spec: true, plan: false, tasks: true },
			tasks: { total: 2, done: 1 },
			items: [
				{ text: 'Tarea secreta', done: true, phase: null },
				{ text: 'Otra', done: false, phase: null }
			]
		});
	});

	it('técnico: sin items', () => {
		const spec = toPayloadSpec(reading, entriesFor({ tecnico: true }).get('001-a'));
		expect(spec).not.toHaveProperty('items');
		expect(spec.tasks).toEqual({ total: 2, done: 1 });
		expect(JSON.stringify(spec)).not.toContain('secreta');
	});

	it('detalle: false: sin items', () => {
		const spec = toPayloadSpec(reading, entriesFor({ detalle: false }).get('001-a'));
		expect(spec).not.toHaveProperty('items');
		expect(JSON.stringify(spec)).not.toContain('secreta');
	});

	it('sin entrada en la config: sin items', () => {
		const spec = toPayloadSpec(reading, undefined);
		expect(spec).toEqual({
			id: '001-a',
			files: { spec: true, plan: false, tasks: true },
			tasks: { total: 2, done: 1 }
		});
	});
});
