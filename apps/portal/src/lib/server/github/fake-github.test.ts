// El falso de GitHub de las pruebas (R14) se comporta como la API en lo que usa el portal.
import { createSign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { API_VERSION, createFakeGithub, FAKE_API } from './fake-github.js';

const HEADERS = {
	'user-agent': 'prueba',
	'x-github-api-version': API_VERSION,
	accept: 'application/vnd.github+json'
};

function jwtFor(pem: string, iss: string) {
	const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
	const now = Math.floor(Date.now() / 1000);
	const unsigned = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({ iat: now - 60, exp: now + 540, iss })}`;
	const signature = createSign('sha256').update(unsigned).sign(pem).toString('base64url');
	return `${unsigned}.${signature}`;
}

function setup() {
	const gh = createFakeGithub();
	gh.addInstallation({ id: 10, account: { id: 500, login: 'acme', type: 'Organization' } });
	const repo = gh.addRepo({ id: 77, fullName: 'acme/tienda', installationId: 10 });
	const call = (path: string, token: string, init: RequestInit = {}) =>
		gh.fetch(`${FAKE_API}${path}`, {
			...init,
			headers: { ...HEADERS, authorization: `Bearer ${token}`, ...init.headers }
		});
	const token = async (body: unknown = { repository_ids: [77] }) => {
		const response = await call(
			'/app/installations/10/access_tokens',
			jwtFor(gh.privateKeyPem, gh.clientId),
			{
				method: 'POST',
				body: JSON.stringify(body)
			}
		);
		return (await response.json<{ token: string }>()).token;
	};
	return { gh, repo, call, token };
}

describe('falso de GitHub', () => {
	it('emite tokens con un JWT válido y rechaza uno de otra llave', async () => {
		const { gh, call, token } = setup();
		expect(await token()).toMatch(/^ghs_/);
		const other = createFakeGithub();
		const bad = await call('/app/installations', jwtFor(other.privateKeyPem, gh.clientId));
		expect(bad.status).toBe(401);
		expect(gh.violations).toEqual([]);
	});

	it('las carpetas sin cambios conservan su SHA entre commits', async () => {
		const { repo, call, token } = setup();
		const first = repo.commit({
			'.avances.yml': 'a',
			'specs/001-a/tasks.md': 'x',
			'specs/002-b/tasks.md': 'y'
		});
		const second = repo.commit({
			'.avances.yml': 'a',
			'specs/001-a/tasks.md': 'x',
			'specs/002-b/tasks.md': 'z'
		});
		const t = await token();
		const specsTree = async (sha: string) => {
			const commit = await (
				await call(`/repos/acme/tienda/git/commits/${sha}`, t)
			).json<{ tree: { sha: string } }>();
			const root = await (
				await call(`/repos/acme/tienda/git/trees/${commit.tree.sha}`, t)
			).json<{
				tree: { path: string; sha: string }[];
			}>();
			const specs = root.tree.find((e) => e.path === 'specs')!;
			return (
				await (
					await call(`/repos/acme/tienda/git/trees/${specs.sha}?recursive=1`, t)
				).json<{
					tree: { path: string; sha: string }[];
				}>()
			).tree;
		};
		const a = await specsTree(first);
		const b = await specsTree(second);
		const shaOf = (tree: { path: string; sha: string }[], path: string) =>
			tree.find((e) => e.path === path)?.sha;
		expect(shaOf(a, '001-a')).toBe(shaOf(b, '001-a'));
		expect(shaOf(a, '002-b')).not.toBe(shaOf(b, '002-b'));
		expect(a.map((e) => e.path)).toEqual(['001-a', '001-a/tasks.md', '002-b', '002-b/tasks.md']);
	});

	it('comparación: base común de dos ramas', async () => {
		const { repo, call, token } = setup();
		const base = repo.commit({ 'a.txt': '1' });
		repo.commit({ 'a.txt': '2' });
		const feature = repo.commit({ 'a.txt': '3' }, { parent: base, branch: 'feature' });
		const response = await call(`/repos/acme/tienda/compare/main...${feature}`, await token());
		expect(await response.json()).toMatchObject({ merge_base_commit: { sha: base } });
	});

	it('anota cabeceras que faltan y tokens de otro repo', async () => {
		const { gh, call, token } = setup();
		gh.addRepo({ id: 78, fullName: 'acme/otro', installationId: 10 });
		const t = await token();
		expect((await call('/repos/acme/otro', t)).status).toBe(404);
		await gh.fetch(`${FAKE_API}/repos/acme/tienda`, { headers: { authorization: `Bearer ${t}` } });
		expect(gh.violations).toEqual([
			'/repos/acme/otro: token de instalación de otro repo',
			'/repos/acme/tienda: falta User-Agent',
			'/repos/acme/tienda: X-GitHub-Api-Version distinta de 2026-03-10',
			'/repos/acme/tienda: falta Accept'
		]);
	});

	it('simula fallas con retry-after y error de red', async () => {
		const { gh, call, token } = setup();
		const t = await token();
		gh.fail({ path: /^\/repos\/acme\/tienda$/ }, { status: 403, retryAfter: 60 }, 1);
		const limited = await call('/repos/acme/tienda', t);
		expect(limited.status).toBe(403);
		expect(limited.headers.get('retry-after')).toBe('60');
		expect((await call('/repos/acme/tienda', t)).status).toBe(200);
		gh.fail({ path: /tienda$/ }, { network: true }, 1);
		await expect(call('/repos/acme/tienda', t)).rejects.toThrow('simulado');
	});
});
