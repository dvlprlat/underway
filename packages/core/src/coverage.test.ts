import { describe, expect, it } from 'vitest';
import { avancesConfigSchema } from './config.ts';
import { checkCoverage, specEntries } from './coverage.ts';

const config = avancesConfigSchema.parse({
	proyecto: 'demo',
	etapas: [
		{ nombre: 'Base', specs: [{ id: '001-a', titulo: 'A', tecnico: true }] },
		{
			nombre: 'Venta',
			specs: [
				{ id: '003-c', titulo: 'C' },
				{ id: '004-d', titulo: 'D' }
			]
		}
	]
});

describe('checkCoverage', () => {
	it('todo cubierto', () => {
		expect(checkCoverage(config, ['001-a', '003-c', '004-d'])).toEqual({
			missing: [],
			notInBranch: []
		});
	});

	it('lista los directorios sin entrada, ordenados', () => {
		expect(checkCoverage(config, ['010-z', '001-a', '002-b', '003-c', '004-d']).missing).toEqual([
			'002-b',
			'010-z'
		]);
	});

	it('las entradas sin carpeta son aviso, en el orden de la config', () => {
		expect(checkCoverage(config, ['001-a'])).toEqual({
			missing: [],
			notInBranch: ['003-c', '004-d']
		});
	});

	it('ignora directorios que empiezan con punto', () => {
		expect(checkCoverage(config, ['.git', '.notas', '001-a', '003-c', '004-d']).missing).toEqual(
			[]
		);
	});
});

describe('specEntries', () => {
	it('mapea id → entrada con su etapa y respeta tecnico → detalle false', () => {
		const entries = specEntries(config);
		expect([...entries.keys()]).toEqual(['001-a', '003-c', '004-d']);
		expect(entries.get('001-a')).toEqual({
			id: '001-a',
			titulo: 'A',
			tecnico: true,
			detalle: false,
			etapa: 'Base'
		});
		expect(entries.get('004-d')?.etapa).toBe('Venta');
	});
});
