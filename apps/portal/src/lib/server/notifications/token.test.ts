import { describe, expect, it } from 'vitest';
import {
	MAX_UNSUBSCRIBE_TOKEN_LENGTH,
	signUnsubscribeToken,
	taskKey,
	verifyTaskKey,
	verifyUnsubscribeToken
} from './token.js';

const SECRET = 'secreto-de-prueba-013-notificaciones-suficientemente-largo';
const OTHER_SECRET = 'otro-secreto-distinto-013-notificaciones-suficientemente-largo';

function flipChar(value: string, index: number): string {
	const current = value[index] ?? 'A';
	const replacement = current === 'A' ? 'B' : 'A';
	return value.slice(0, index) + replacement + value.slice(index + 1);
}

describe('notifications/token.ts · signUnsubscribeToken / verifyUnsubscribeToken', () => {
	it('ida y vuelta devuelve userId y projectId exactos', async () => {
		const token = await signUnsubscribeToken(SECRET, 'usr_01JABC', 'prj_01JXYZ');
		expect(token.split('.')).toHaveLength(3);
		expect(token).toMatch(/^[A-Za-z0-9_.-]+$/);
		await expect(verifyUnsubscribeToken(SECRET, token)).resolves.toEqual({
			userId: 'usr_01JABC',
			projectId: 'prj_01JXYZ'
		});
	});

	it('rechaza cualquier carácter alterado en cualquiera de las tres partes', async () => {
		const token = await signUnsubscribeToken(SECRET, 'u1', 'p2');
		const parts = token.split('.');
		for (let partIndex = 0; partIndex < parts.length; partIndex += 1) {
			const original = parts[partIndex] ?? '';
			for (let charIndex = 0; charIndex < original.length; charIndex += 1) {
				const mutatedParts = [...parts];
				mutatedParts[partIndex] = flipChar(original, charIndex);
				const mutated = mutatedParts.join('.');
				await expect(verifyUnsubscribeToken(SECRET, mutated)).resolves.toBeNull();
			}
		}
	});

	it('soporta ids con caracteres raros (Unicode, barras, signos, puntos)', async () => {
		const cases: [string, string][] = [
			['user:ñandú/🚀', 'proj.con+signos=y/espacios '],
			['id-con.puntos..y_guiones', 'αβγδε-日本語'],
			['a', 'b']
		];
		for (const [userId, projectId] of cases) {
			const token = await signUnsubscribeToken(SECRET, userId, projectId);
			await expect(verifyUnsubscribeToken(SECRET, token)).resolves.toEqual({
				userId,
				projectId
			});
		}
	});

	it('rechaza con otro secreto o secreto vacío', async () => {
		const token = await signUnsubscribeToken(SECRET, 'u1', 'p1');
		await expect(verifyUnsubscribeToken(OTHER_SECRET, token)).resolves.toBeNull();
		await expect(verifyUnsubscribeToken('', token)).resolves.toBeNull();
		await expect(verifyUnsubscribeToken(undefined, token)).resolves.toBeNull();
	});

	it('rechaza cadena vacía, formatos rotos y tokens de más de 300 caracteres', async () => {
		await expect(verifyUnsubscribeToken(SECRET, '')).resolves.toBeNull();
		await expect(verifyUnsubscribeToken(SECRET, undefined)).resolves.toBeNull();
		await expect(verifyUnsubscribeToken(SECRET, 'solo-una-parte')).resolves.toBeNull();
		await expect(verifyUnsubscribeToken(SECRET, 'a.b')).resolves.toBeNull();
		await expect(verifyUnsubscribeToken(SECRET, 'a.b.c.d')).resolves.toBeNull();
		await expect(verifyUnsubscribeToken(SECRET, '..')).resolves.toBeNull();

		const overLimit = 'a'.repeat(MAX_UNSUBSCRIBE_TOKEN_LENGTH + 1);
		await expect(verifyUnsubscribeToken(SECRET, overLimit)).resolves.toBeNull();

		const hugeUser = 'u'.repeat(250);
		await expect(signUnsubscribeToken(SECRET, hugeUser, 'p1')).rejects.toThrow();
	});

	it('la firma es inyectiva incluso con "|" o "." en los ids (P1-7a)', async () => {
		const t1 = await signUnsubscribeToken(SECRET, 'a|b', 'c');
		const t2 = await signUnsubscribeToken(SECRET, 'a', 'b|c');
		const [u1, p1, mac1] = t1.split('.');
		const [u2, p2, mac2] = t2.split('.');

		expect(mac1).not.toBe(mac2);
		await expect(verifyUnsubscribeToken(SECRET, `${u2}.${p2}.${mac1}`)).resolves.toBeNull();
		await expect(verifyUnsubscribeToken(SECRET, `${u1}.${p1}.${mac2}`)).resolves.toBeNull();
		await expect(verifyUnsubscribeToken(SECRET, t1)).resolves.toEqual({
			userId: 'a|b',
			projectId: 'c'
		});
		await expect(verifyUnsubscribeToken(SECRET, t2)).resolves.toEqual({
			userId: 'a',
			projectId: 'b|c'
		});
	});
});

describe('notifications/token.ts · taskKey / verifyTaskKey', () => {
	it('genera clave hex de 64 caracteres determinista y la valida en tiempo constante', async () => {
		const key = await taskKey(SECRET);
		expect(key).toMatch(/^[0-9a-f]{64}$/);
		await expect(verifyTaskKey(SECRET, key)).resolves.toBe(true);
		await expect(verifyTaskKey(SECRET, await taskKey(SECRET))).resolves.toBe(true);
	});

	it('rechaza otro secreto, un carácter alterado, mayúsculas y valores vacíos', async () => {
		const key = await taskKey(SECRET);
		await expect(verifyTaskKey(OTHER_SECRET, key)).resolves.toBe(false);
		await expect(verifyTaskKey(SECRET, flipChar(key, 0).toLowerCase())).resolves.toBe(false);
		await expect(verifyTaskKey(SECRET, key.toUpperCase())).resolves.toBe(false);
		await expect(verifyTaskKey(SECRET, '')).resolves.toBe(false);
		await expect(verifyTaskKey(SECRET, null)).resolves.toBe(false);
		await expect(verifyTaskKey('', key)).resolves.toBe(false);
	});
});
