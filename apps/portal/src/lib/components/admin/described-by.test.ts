import { describe, expect, it } from 'vitest';
import { describedBy } from './described-by.js';

describe('describedBy', () => {
	it('devuelve un solo id cuando solo hay ayuda', () => {
		expect(describedBy('new-project-slug-help')).toBe('new-project-slug-help');
	});

	it('une ayuda y error con espacio en el orden recibido', () => {
		expect(describedBy('new-project-slug-help', 'new-project-slug-error')).toBe(
			'new-project-slug-help new-project-slug-error'
		);
	});

	it('ignora valores vacíos, false, null y undefined', () => {
		expect(describedBy('', false, 'help-id', null, undefined, '   ', 'error-id')).toBe(
			'help-id error-id'
		);
	});

	it('devuelve undefined cuando no hay ningún id válido', () => {
		expect(describedBy()).toBeUndefined();
		expect(describedBy(false, null, undefined, '', '  ')).toBeUndefined();
	});
});
