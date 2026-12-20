import { Buffer as NodeBuffer } from 'node:buffer';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createIngestToken, hashIngestToken, INGEST_TOKEN_PATTERN, toBase64Url } from './token.ts';

// El Worker del portal no tiene nodejs_compat: el módulo debe funcionar sin Buffer global.
beforeAll(() => {
	vi.stubGlobal('Buffer', undefined);
});
afterAll(() => {
	vi.unstubAllGlobals();
});

describe('token de ingesta sin Buffer', () => {
	it('el global Buffer no existe durante estas pruebas', () => {
		expect((globalThis as { Buffer?: unknown }).Buffer).toBeUndefined();
	});

	it('createIngestToken cumple el patrón, mide 47 y su hash es el de node:crypto', async () => {
		const { token, hash, prefix } = await createIngestToken();
		expect(token).toMatch(INGEST_TOKEN_PATTERN);
		expect(token).toHaveLength(47);
		expect(NodeBuffer.from(token.slice(4), 'base64url')).toHaveLength(32);
		expect(prefix).toBe(token.slice(0, 6));
		expect(hash).toBe(createHash('sha256').update(token).digest('hex'));
	});

	it('hash de "abc" = vector conocido de SHA-256', async () => {
		expect(await hashIngestToken('abc')).toBe(
			'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
		);
	});

	it('base64url y hash coinciden con node:crypto para 100 entradas al azar', async () => {
		for (let i = 0; i < 100; i++) {
			const bytes = new Uint8Array(randomBytes(1 + (i % 40)));
			expect(toBase64Url(bytes)).toBe(NodeBuffer.from(bytes).toString('base64url'));
			const token = `avn_${toBase64Url(bytes)}`;
			expect(await hashIngestToken(token)).toBe(createHash('sha256').update(token).digest('hex'));
		}
	});

	it('el patrón rechaza tokens mal formados', () => {
		expect(INGEST_TOKEN_PATTERN.test(`avn_${'a'.repeat(42)}`)).toBe(false);
		expect(INGEST_TOKEN_PATTERN.test(`avn_${'a'.repeat(44)}`)).toBe(false);
		expect(INGEST_TOKEN_PATTERN.test(`avx_${'a'.repeat(43)}`)).toBe(false);
		expect(INGEST_TOKEN_PATTERN.test(`avn_${'a'.repeat(42)}=`)).toBe(false);
	});

	it('el código de token.ts no usa Buffer ni módulos node:', () => {
		const source = readFileSync(new URL('./token.ts', import.meta.url), 'utf8');
		expect(source).not.toMatch(/Buffer|node:/);
	});
});
