import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { createGithubClient, GithubError, repoPath } from './client.js';
import { createFakeGithub } from './fake-github.js';
import { GithubKeyError } from './jwt.js';

const NOW = Date.parse('2026-12-14T12:00:00Z');

function setup() {
	const gh = createFakeGithub();
	const installation = gh.addInstallation({
		id: 10,
		account: { id: 500, login: 'acme', type: 'Organization' }
	});
	const repo = gh.addRepo({ id: 77, fullName: 'acme/tienda', installationId: 10 });
	repo.commit({ 'specs/001-a/tasks.md': '- [ ] T001 A' });
	const client = createGithubClient({
		fetch: gh.fetch,
		config: { clientId: gh.clientId, privateKey: gh.privateKeyPem },
		now: () => NOW
	});
	return { gh, installation, repo, client };
}

const repoSchema = z.object({ id: z.number(), default_branch: z.string() });

async function errorOf(promise: Promise<unknown>): Promise<GithubError> {
	const error: unknown = await promise.then(
		() => null,
		(e: unknown) => e
	);
	if (!(error instanceof GithubError)) throw new Error('se esperaba un GithubError');
	return error;
}

describe('createGithubClient', () => {
	it('pide el token limitado al repo y a lectura, con las cabeceras de R6', async () => {
		const { gh, client } = setup();
		const token = await client.installationToken(10, 77);
		expect(token).toMatch(/^ghs_/);
		const request = gh.requestsTo(/access_tokens$/)[0];
		expect(request.method).toBe('POST');
		expect(request.body).toEqual({
			repository_ids: [77],
			permissions: { contents: 'read', metadata: 'read' }
		});
		expect(request.headers).toMatchObject({
			accept: 'application/vnd.github+json',
			'x-github-api-version': '2026-03-10',
			'user-agent': 'avances-portal',
			'content-type': 'application/json'
		});
		expect(request.url).toBe('https://api.github.com/app/installations/10/access_tokens');
		expect(gh.violations).toEqual([]);
	});

	it('sin repo pide un token de solo metadata (sincronizar la lista)', async () => {
		const { gh, client } = setup();
		await client.installationToken(10);
		expect(gh.requestsTo(/access_tokens$/)[0].body).toEqual({ permissions: { metadata: 'read' } });
	});

	it('no supone el largo ni el formato del token (V7)', async () => {
		const { client } = setup();
		const fetchLong: typeof fetch = () =>
			Promise.resolve(
				Response.json({ token: `ghs_${'x'.repeat(400)}_otro.formato` }, { status: 201 })
			);
		const long = createGithubClient({
			fetch: fetchLong,
			config: { clientId: 'x', privateKey: setup().gh.privateKeyPem },
			now: () => NOW
		});
		expect(await long.installationToken(10, 77)).toHaveLength(4 + 400 + 13);
		expect(client).toBeDefined();
	});

	it('JSON con esquema y contenido crudo con tope', async () => {
		const { gh, client } = setup();
		const token = await client.installationToken(10, 77);
		expect(await client.json(repoPath('acme/tienda'), repoSchema, { token })).toEqual({
			id: 77,
			default_branch: 'main'
		});
		const repo = gh.repos.get(77)!;
		const blobSha = [...repo.blobs.keys()][0];
		const bytes = await client.raw(`${repoPath('acme/tienda')}/git/blobs/${blobSha}`, {
			token,
			maxBytes: 1000
		});
		expect(new TextDecoder().decode(bytes)).toBe('- [ ] T001 A');
		const tooLarge = await errorOf(
			client.raw(`${repoPath('acme/tienda')}/git/blobs/${blobSha}`, { token, maxBytes: 5 })
		);
		expect(tooLarge.kind).toBe('too_large');
		expect(gh.violations).toEqual([]);
	});

	it('pagina instalaciones y repos de 100 en 100', async () => {
		const { gh, client } = setup();
		for (let i = 0; i < 130; i++) {
			gh.addInstallation({ id: 1000 + i, account: { id: 2000 + i, login: `u${i}`, type: 'User' } });
		}
		for (let i = 0; i < 205; i++) {
			gh.addRepo({ id: 5000 + i, fullName: `acme/r${i}`, installationId: 10 });
		}
		gh.installations.get(1000)!.suspended = true;
		const installations = await client.listInstallations();
		expect(installations).toHaveLength(131);
		expect(installations.find((i) => i.id === 1000)?.suspended).toBe(true);
		expect(installations.find((i) => i.id === 10)).toEqual({
			id: 10,
			account: { id: 500, login: 'acme', type: 'Organization' },
			suspended: false
		});
		const repos = await client.listInstallationRepos(await client.installationToken(10));
		expect(repos).toHaveLength(206);
		expect(repos[0]).toEqual({
			id: 77,
			fullName: 'acme/tienda',
			owner: { id: 500, login: 'acme', type: 'Organization' }
		});
		expect(gh.requestsTo(/^\/installation\/repositories$/)).toHaveLength(3);
		expect(gh.requestsTo(/^\/app\/installations$/)).toHaveLength(2);
	});

	it.each([
		[{ status: 404 }, 'not_found'],
		[{ status: 401 }, 'unauthorized'],
		[{ status: 403, retryAfter: 60 }, 'rate_limited'],
		[{ status: 403, rateLimitRemaining: 0 }, 'rate_limited'],
		[{ status: 429 }, 'rate_limited'],
		[{ status: 403 }, 'forbidden'],
		[{ status: 502 }, 'unavailable'],
		[{ network: true as const }, 'unavailable']
	])('%o → %s', async (failure, kind) => {
		const { gh, client } = setup();
		const token = await client.installationToken(10, 77);
		gh.fail({ path: /^\/repos\/acme\/tienda$/ }, failure);
		const error = await errorOf(client.json(repoPath('acme/tienda'), repoSchema, { token }));
		expect(error.kind).toBe(kind);
		if ('retryAfter' in failure) expect(error.retryAfter).toBe(60);
	});

	it('un repo que no es de la instalación da 422 → not_found al crear el token', async () => {
		const { client } = setup();
		expect((await errorOf(client.installationToken(10, 999))).kind).toBe('not_found');
	});

	it('GithubError no guarda cabeceras, cuerpo ni token (T127)', async () => {
		const { gh, client } = setup();
		const token = await client.installationToken(10, 77);
		gh.fail({ path: /^\/repos\/acme\/tienda$/ }, { status: 403, retryAfter: 5 });
		const error = await errorOf(client.json(repoPath('acme/tienda'), repoSchema, { token }));
		expect(Object.keys(error).sort()).toEqual(['kind', 'name', 'retryAfter', 'status']);
		expect(error.cause).toBeUndefined();
		const text = `${error.message} ${error.stack ?? ''} ${JSON.stringify(error)}`;
		expect(text).not.toContain(token);
		expect(text).not.toContain('falla simulada');
	});

	it('una respuesta con otra forma es invalid_response', async () => {
		const { client } = setup();
		const token = await client.installationToken(10, 77);
		const error = await errorOf(
			client.json(repoPath('acme/tienda'), z.object({ nada: z.string() }), { token })
		);
		expect(error.kind).toBe('invalid_response');
	});

	it('una llave que no sirve da GithubKeyError', async () => {
		const { gh } = setup();
		const client = createGithubClient({
			fetch: gh.fetch,
			config: { clientId: gh.clientId, privateKey: 'no es una llave' },
			now: () => NOW
		});
		await expect(client.installationToken(10, 77)).rejects.toBeInstanceOf(GithubKeyError);
		expect(gh.requests).toHaveLength(0);
	});

	it('repoPath codifica cada segmento y rechaza nombres raros', () => {
		expect(repoPath('acme/mi repo')).toBe('/repos/acme/mi%20repo');
		expect(() => repoPath('acme/a/b')).toThrow(GithubError);
		expect(() => repoPath('acme')).toThrow(GithubError);
	});
});
