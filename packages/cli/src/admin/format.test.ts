import { describe, expect, it } from 'vitest';
import { formatDateTime, formatProjectStatus } from './format.ts';

describe('formatDateTime', () => {
	it('convierte ISO UTC a YYYY-MM-DD HH:mm en America/Mexico_City (UTC-6)', () => {
		expect(formatDateTime('2026-12-10T18:05:00.000Z')).toBe('2026-12-10 12:05');
		// Cruce de día hacia atrás en UTC-6
		expect(formatDateTime('2026-12-10T02:30:00Z')).toBe('2026-12-09 20:30');
	});

	it('devuelve "nunca" cuando la fecha es null', () => {
		expect(formatDateTime(null)).toBe('nunca');
	});
});

describe('formatProjectStatus', () => {
	it('traduce active y finished a español', () => {
		expect(formatProjectStatus('active')).toBe('activo');
		expect(formatProjectStatus('finished')).toBe('terminado');
	});
});
