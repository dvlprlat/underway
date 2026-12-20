// Lector con lista permitida (T015, R5, T122), contra el falso de GitHub.
import { afterEach, describe, expect, it } from 'vitest';
import { createGithubClient } from './client.js';
import { ReadFailure } from './errors.js';
import { createFakeGithub, type FakeFiles } from './fake-github.js';
import { chooseBase, readBlob, readCommit, type PushRef } from './reader.js';

const NOW = Date.parse('2026-12-14T12:00:00Z');
let violations: string[] = [];
afterEach(() => expect(violations).toEqual([]));

async function setup(files: FakeFiles) {
	const gh = createFakeGithub();
	violations = gh.violations;
	gh.addInstallation({ id: 10, account: { id: 500, login: 'acme', type: 'Organization' } });
	const repo = gh.addRepo({ id: 77, fullName: 'acme/tienda', installationId: 10 });
	const sha = repo.commit(files);
	const client = createGithubClient({
		fetch: gh.fetch,
		config: { clientId: gh.clientId, privateKey: gh.privateKeyPem },
		now: () => NOW
	});
	const token = await client.installationToken(10, 77);
	return { gh, repo, sha, client, token };
}

async function failureOf(promise: Promise<unknown>): Promise<ReadFailure> {
	const error: unknown = await promise.then(
		() => null,
		(e: unknown) => e
	);
	if (!(error instanceof ReadFailure)) throw new Error(`se esperaba ReadFailure: ${String(error)}`);
	return error;
}

const REPO: FakeFiles = {
	'.avances.yml': 'proyecto: demo\n',
	'README.md': 'secreto del repo',
	'src/index.ts': 'código privado',
	'specs/001-a/spec.md': '# A',
	'specs/001-a/plan.md': '# plan',
	'specs/001-a/tasks.md': '- [x] T001 Hecha',
	'specs/001-a/notas/x.md': 'nota',
	'specs/002-b/spec.md': '# B',
	'specs/.oculto/tasks.md': 'oculto',
	'specs/suelto.md': 'suelto'
};

describe('readCommit', () => {
	it('arma la estructura con tres peticiones y sin bajar archivos', async () => {
		const { gh, sha, client, token } = await setup(REPO);
		const before = gh.requests.length;
		const reading = await readCommit(client, token, 'acme/tienda', sha);
		expect(gh.requests.length - before).toBe(3);
		expect(gh.blobRequests(77)).toEqual([]);
		expect(reading.commit).toBe(sha);
		expect(reading.config?.path).toBe('.avances.yml');
		expect(reading.unsupported).toEqual([]);
		expect([...reading.specs.keys()]).toEqual(['001-a', '002-b']);
		expect(reading.specs.get('001-a')).toMatchObject({
			hasSpec: true,
			hasPlan: true,
			tasks: { path: 'specs/001-a/tasks.md' }
		});
		expect(reading.specs.get('002-b')).toMatchObject({
			hasSpec: true,
			hasPlan: false,
			tasks: null
		});
	});

	it('sin .avances.yml ni specs/', async () => {
		const { sha, client, token } = await setup({ 'README.md': 'x' });
		const reading = await readCommit(client, token, 'acme/tienda', sha);
		expect(reading.config).toBeNull();
		expect(reading.specs.size).toBe(0);
	});

	it.each([
		[
			'.avances.yml como enlace simbólico',
			{ '.avances.yml': { symlink: 'otro.yml' } },
			['.avances.yml']
		],
		[
			'tasks.md como enlace simbólico',
			{ 'specs/001-a/tasks.md': { symlink: '../../README.md' } },
			['specs/001-a/tasks.md']
		],
		[
			'tasks.md como submódulo',
			{ 'specs/001-a/tasks.md': { submodule: 'abc' } },
			['specs/001-a/tasks.md']
		],
		['tasks.md como directorio', { 'specs/001-a/tasks.md/x.md': 'x' }, ['specs/001-a/tasks.md']],
		['specs/<id> como submódulo', { 'specs/001-a': { submodule: 'abc' } }, ['specs/001-a']],
		['specs/<id> como enlace simbólico', { 'specs/001-a': { symlink: '../src' } }, ['specs/001-a']],
		['specs como enlace simbólico', { specs: { symlink: 'docs' } }, ['specs']],
		['specs como submódulo', { specs: { submodule: 'abc' } }, ['specs']]
	] satisfies [string, FakeFiles, string[]][])(
		'%s → unsupported',
		async (_name, files, expected) => {
			const { sha, client, token } = await setup({ ...files });
			const reading = await readCommit(client, token, 'acme/tienda', sha);
			expect(reading.unsupported).toEqual(expected);
		}
	);

	it('tasks.md ejecutable (100755) se admite', async () => {
		const { sha, client, token } = await setup({
			'specs/001-a/tasks.md': { content: '- [ ] T001 X', mode: '100755' }
		});
		const reading = await readCommit(client, token, 'acme/tienda', sha);
		expect(reading.unsupported).toEqual([]);
		expect(await readBlob(reading, { specId: '001-a' })).toBe('- [ ] T001 X');
	});

	it('árbol de specs truncado → tree_truncated', async () => {
		const { repo, sha, client, token } = await setup(REPO);
		repo.truncatedSpecsTree = true;
		const failure = await failureOf(readCommit(client, token, 'acme/tienda', sha));
		expect(failure.code).toBe('tree_truncated');
	});
});

describe('readBlob', () => {
	it('solo baja .avances.yml y tasks.md del árbol leído', async () => {
		const { gh, sha, client, token } = await setup(REPO);
		const reading = await readCommit(client, token, 'acme/tienda', sha);
		expect(await readBlob(reading, 'config')).toBe('proyecto: demo\n');
		expect(await readBlob(reading, { specId: '001-a' })).toBe('- [x] T001 Hecha');
		expect(gh.blobRequests(77)).toEqual(['.avances.yml', 'specs/001-a/tasks.md']);
		expect(
			gh
				.requestsTo(/\/git\/blobs\//)
				.every((r) => r.headers.accept === 'application/vnd.github.raw+json')
		).toBe(true);
	});

	it('un spec que no existe o no tiene tasks.md da error sin pedir nada', async () => {
		const { gh, sha, client, token } = await setup(REPO);
		const reading = await readCommit(client, token, 'acme/tienda', sha);
		const before = gh.requests.length;
		await expect(readBlob(reading, { specId: '999-x' })).rejects.toThrow('no está en el árbol');
		await expect(readBlob(reading, { specId: '002-b' })).rejects.toThrow('no está en el árbol');
		await expect(readBlob(reading, { specId: '../README.md' })).rejects.toThrow();
		expect(gh.requests.length).toBe(before);
	});

	it('archivo de más de 1 MB → file_too_large con la ruta, sin bajarlo', async () => {
		const big = `- [ ] T001 ${'x'.repeat(1_048_576)}`;
		const { gh, sha, client, token } = await setup({ 'specs/001-a/tasks.md': big });
		const reading = await readCommit(client, token, 'acme/tienda', sha);
		const failure = await failureOf(readBlob(reading, { specId: '001-a' }));
		expect(failure.code).toBe('file_too_large');
		expect(failure.detail).toEqual({ files: ['specs/001-a/tasks.md'] });
		expect(gh.blobRequests(77)).toEqual([]);
	});

	it('si el árbol no trae el tamaño, el tope se aplica al leer', async () => {
		const big = 'y'.repeat(1_048_577);
		const { sha, client, token } = await setup({ '.avances.yml': big });
		const reading = await readCommit(client, token, 'acme/tienda', sha);
		if (reading.config) reading.config.size = null;
		expect((await failureOf(readBlob(reading, 'config'))).code).toBe('file_too_large');
	});

	it('conserva el BOM como el CLI', async () => {
		const { sha, client, token } = await setup({ '.avances.yml': '﻿proyecto: demo\n' });
		const reading = await readCommit(client, token, 'acme/tienda', sha);
		expect(await readBlob(reading, 'config')).toBe('﻿proyecto: demo\n');
	});

	it('la lectura no lleva el token como propiedad', async () => {
		const { sha, client, token } = await setup(REPO);
		const reading = await readCommit(client, token, 'acme/tienda', sha);
		expect(JSON.stringify({ ...reading, specs: [...reading.specs] })).not.toContain(token);
	});
});

describe('chooseBase (R4, T102)', () => {
	const ZERO = '0'.repeat(40);

	async function scenario() {
		const ctx = await setup({ 'a.txt': '1' });
		const main1 = ctx.sha;
		const main2 = ctx.repo.commit({ 'a.txt': '2' });
		const feature1 = ctx.repo.commit({ 'a.txt': '3' }, { parent: main1, branch: 'feature/x' });
		const feature2 = ctx.repo.commit({ 'a.txt': '4' }, { branch: 'feature/x' });
		return { ...ctx, main1, main2, feature1, feature2 };
	}

	const push = (over: Partial<PushRef>): PushRef => ({
		ref: 'refs/heads/feature/x',
		before: ZERO,
		after: ZERO,
		created: false,
		deleted: false,
		forced: false,
		...over
	});

	it('push normal → before', async () => {
		const { client, token, feature1, feature2 } = await scenario();
		expect(
			await chooseBase(
				client,
				token,
				'acme/tienda',
				push({ before: feature1, after: feature2 }),
				'main'
			)
		).toEqual({ kind: 'base', branch: 'feature/x', sha: feature1, source: 'before' });
	});

	it('rama nueva (created) → base común con la principal', async () => {
		const { gh, client, token, main1, feature2 } = await scenario();
		expect(
			await chooseBase(
				client,
				token,
				'acme/tienda',
				push({ created: true, before: ZERO, after: feature2 }),
				'main'
			)
		).toEqual({ kind: 'base', branch: 'feature/x', sha: main1, source: 'merge_base' });
		expect(gh.requestsTo(/\/compare\/main\.\.\./)).toHaveLength(1);
	});

	it('push forzado → base común aunque before exista', async () => {
		const { gh, client, token, main1, feature1, feature2 } = await scenario();
		expect(
			await chooseBase(
				client,
				token,
				'acme/tienda',
				push({ forced: true, before: feature1, after: feature2 }),
				'main'
			)
		).toEqual({ kind: 'base', branch: 'feature/x', sha: main1, source: 'merge_base' });
		expect(gh.requestsTo(/\/git\/commits\//)).toHaveLength(0);
	});

	it('before que da 404 → base común', async () => {
		const { client, token, main1, feature2 } = await scenario();
		expect(
			await chooseBase(
				client,
				token,
				'acme/tienda',
				push({ before: 'f'.repeat(40), after: feature2 }),
				'main'
			)
		).toEqual({ kind: 'base', branch: 'feature/x', sha: main1, source: 'merge_base' });
	});

	it('comparación con 404 o 422 → lectura completa de la rama', async () => {
		const { gh, client, token, feature2 } = await scenario();
		for (const status of [404, 422]) {
			gh.fail({ path: /\/compare\// }, { status }, 1);
			expect(
				await chooseBase(
					client,
					token,
					'acme/tienda',
					push({ created: true, after: feature2 }),
					'main'
				)
			).toEqual({ kind: 'full', branch: 'feature/x' });
		}
	});

	it('rama principal sin cambios (base común = after) → unchanged', async () => {
		const { client, token, main2 } = await scenario();
		expect(
			await chooseBase(
				client,
				token,
				'acme/tienda',
				push({ ref: 'refs/heads/main', forced: true, after: main2 }),
				'main'
			)
		).toEqual({ kind: 'unchanged', branch: 'main' });
	});

	it('etiqueta y rama borrada → ignore, sin peticiones', async () => {
		const { gh, client, token, main2 } = await scenario();
		const before = gh.requests.length;
		expect(
			await chooseBase(
				client,
				token,
				'acme/tienda',
				push({ ref: 'refs/tags/v1', after: main2 }),
				'main'
			)
		).toEqual({ kind: 'ignore' });
		expect(
			await chooseBase(client, token, 'acme/tienda', push({ deleted: true, before: main2 }), 'main')
		).toEqual({ kind: 'ignore' });
		expect(gh.requests.length).toBe(before);
	});

	it('otros errores de GitHub no se tragan', async () => {
		const { gh, client, token, feature1, feature2 } = await scenario();
		gh.fail({ path: /\/git\/commits\// }, { status: 502 }, 1);
		await expect(
			chooseBase(client, token, 'acme/tienda', push({ before: feature1, after: feature2 }), 'main')
		).rejects.toMatchObject({ kind: 'unavailable' });
	});
});
