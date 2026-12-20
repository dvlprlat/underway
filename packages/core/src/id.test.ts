import { describe, expect, it, vi, afterEach } from 'vitest';
import { newId } from './id.ts';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('newId', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('genera un UUID v7 válido', () => {
		const id = newId();
		expect(id).toMatch(UUID_V7);
		// el nibble de versión (posición 14) es 7
		expect(id[14]).toBe('7');
	});

	it('genera ids distintos en llamadas seguidas', () => {
		const ids = new Set(Array.from({ length: 1000 }, () => newId()));
		expect(ids.size).toBe(1000);
	});

	it('codifica el tiempo en los primeros 48 bits', () => {
		vi.useFakeTimers({ now: 1_765_000_000_000 });
		const id = newId();
		const ms = parseInt(id.replace(/-/g, '').slice(0, 12), 16);
		expect(ms).toBe(1_765_000_000_000);
	});

	it('ordena de forma creciente ids generados en milisegundos distintos', () => {
		vi.useFakeTimers({ now: 1_765_000_000_000 });
		const ids: string[] = [];
		for (let i = 0; i < 50; i++) {
			ids.push(newId());
			vi.advanceTimersByTime(1);
		}
		expect([...ids].sort()).toEqual(ids);
	});
});
