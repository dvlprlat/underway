// Falso de GitHub en memoria para pruebas (spec 009, R14). Solo lo importan las pruebas: nada de red.
//
// Implementa las rutas de la API REST que usa el portal (instalaciones, token de instalación, repo,
// punta de una rama, commit, árbol, blob crudo y comparación) con su forma documentada, y además:
// - verifica el JWT de la App (RS256 con la llave de prueba, `iss`, `iat` y `exp`);
// - limita cada token de instalación a sus repos y permisos, como GitHub;
// - registra cada petición y anota en `violations` lo que GitHub rechazaría o lo que el portal nunca
//   debe hacer (falta `Authorization`, `User-Agent` o `X-GitHub-Api-Version: 2026-03-10`, otra URL
//   base, un token de otro repo);
// - permite simular `404`, `403`/`429` con `retry-after`, `5xx`, error de red y árboles truncados.
//
// Los SHA son de contenido (SHA-1 del objeto, como git): una carpeta que no cambió conserva su SHA
// entre commits, que es lo que compara la lectura de un push (R4).
import { createHash, generateKeyPairSync, verify } from 'node:crypto';

export const FAKE_API = 'https://api.github.com';
export const API_VERSION = '2026-03-10';

export type FakeEntry =
	| string
	| { content: string; mode: '100644' | '100755' }
	| { symlink: string }
	| { submodule: string };

/** Contenido de un commit: `{ ruta: contenido }`. Las carpetas salen de las rutas. */
export type FakeFiles = Record<string, FakeEntry>;

interface TreeEntry {
	path: string;
	mode: string;
	type: 'blob' | 'tree' | 'commit';
	sha: string;
	size?: number;
}

interface CommitObject {
	sha: string;
	treeSha: string;
	parent: string | null;
}

export interface FakeAccount {
	id: number;
	login: string;
	type: 'User' | 'Organization';
}

export interface FakeInstallation {
	id: number;
	account: FakeAccount;
	suspended: boolean;
	/** `false` = desinstalada: GitHub ya no la lista ni emite tokens. */
	exists: boolean;
	repoIds: Set<number>;
}

export interface FakeRepo {
	id: number;
	fullName: string;
	owner: FakeAccount;
	defaultBranch: string;
	/** `false` = el repo se borró. */
	exists: boolean;
	/** El árbol recursivo de `specs` responde `truncated: true`. */
	truncatedSpecsTree: boolean;
	branches: Map<string, string>;
	commits: Map<string, CommitObject>;
	trees: Map<string, TreeEntry[]>;
	blobs: Map<string, Uint8Array<ArrayBuffer>>;
	/** SHA de blob → rutas en las que apareció (para saber qué archivos bajó el portal). */
	blobPaths: Map<string, Set<string>>;
	/**
	 * Crea un commit con `files` (completo, no un diff) sobre `parent` (por defecto, la punta de la
	 * rama). Mueve la rama si se indica. Devuelve el SHA del commit.
	 */
	commit(files: FakeFiles, options?: { parent?: string | null; branch?: string }): string;
}

export interface FakeRequest {
	method: string;
	url: string;
	path: string;
	headers: Record<string, string>;
	body: unknown;
}

export interface IssuedToken {
	token: string;
	installationId: number;
	repositoryIds: number[] | null;
	permissions: Record<string, string>;
}

export type FakeFailure =
	{ status: number; retryAfter?: number; rateLimitRemaining?: number } | { network: true };

interface FailureRule {
	method?: string;
	path: RegExp;
	failure: FakeFailure;
	times: number;
}

export interface FakeGithub {
	/** `fetch` para inyectar en el cliente. */
	fetch: typeof fetch;
	clientId: string;
	/** Llave privada de prueba en PKCS#1 (como la da GitHub). */
	privateKeyPem: string;
	requests: FakeRequest[];
	violations: string[];
	issuedTokens: IssuedToken[];
	installations: Map<number, FakeInstallation>;
	repos: Map<number, FakeRepo>;
	addInstallation(input: {
		id: number;
		account: FakeAccount;
		suspended?: boolean;
	}): FakeInstallation;
	addRepo(input: {
		id: number;
		fullName: string;
		installationId: number;
		owner?: FakeAccount;
		defaultBranch?: string;
	}): FakeRepo;
	/** Las próximas `times` peticiones que coinciden fallan así (por defecto, todas). */
	fail(match: { method?: string; path: RegExp }, failure: FakeFailure, times?: number): void;
	clearFailures(): void;
	/** Rutas de los blobs que el portal pidió del repo. */
	blobRequests(repoId: number): string[];
	/** Peticiones cuya ruta coincide. */
	requestsTo(path: RegExp): FakeRequest[];
}

const sha1 = (...parts: (string | Uint8Array)[]) => {
	const hash = createHash('sha1');
	for (const part of parts) hash.update(part);
	return hash.digest('hex');
};

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json; charset=utf-8', ...headers }
	});

const notFound = () =>
	json({ message: 'Not Found', documentation_url: 'https://docs.github.com/rest' }, 404);

/** Arma los objetos de un commit y devuelve el SHA de su árbol raíz. */
function writeTree(repo: FakeRepo, files: FakeFiles): string {
	interface Dir {
		dirs: Map<string, Dir>;
		files: Map<string, FakeEntry>;
	}
	const root: Dir = { dirs: new Map(), files: new Map() };
	for (const [path, entry] of Object.entries(files)) {
		const parts = path.split('/');
		let dir = root;
		for (const part of parts.slice(0, -1)) {
			let next = dir.dirs.get(part);
			if (!next) {
				next = { dirs: new Map(), files: new Map() };
				dir.dirs.set(part, next);
			}
			dir = next;
		}
		dir.files.set(parts[parts.length - 1], entry);
	}

	const write = (dir: Dir, prefix: string): string => {
		const entries: TreeEntry[] = [];
		for (const [name, sub] of dir.dirs) {
			entries.push({
				path: name,
				mode: '040000',
				type: 'tree',
				sha: write(sub, `${prefix}${name}/`)
			});
		}
		for (const [name, entry] of dir.files) {
			if (typeof entry === 'object' && 'submodule' in entry) {
				entries.push({
					path: name,
					mode: '160000',
					type: 'commit',
					sha: sha1('commit', entry.submodule)
				});
				continue;
			}
			const isLink = typeof entry === 'object' && 'symlink' in entry;
			const text =
				typeof entry === 'string' ? entry : 'symlink' in entry ? entry.symlink : entry.content;
			const mode = typeof entry === 'string' ? '100644' : isLink ? '120000' : entry.mode;
			const bytes = new TextEncoder().encode(text);
			const sha = sha1('blob', bytes);
			repo.blobs.set(sha, bytes);
			const paths = repo.blobPaths.get(sha) ?? new Set<string>();
			paths.add(`${prefix}${name}`);
			repo.blobPaths.set(sha, paths);
			entries.push({ path: name, mode, type: 'blob', sha, size: bytes.length });
		}
		entries.sort((a, b) => a.path.localeCompare(b.path));
		const sha = sha1('tree', JSON.stringify(entries));
		repo.trees.set(sha, entries);
		return sha;
	};
	return write(root, '');
}

/** Entradas del árbol `sha` con rutas completas (lo que da `?recursive=1`). */
function flatten(repo: FakeRepo, sha: string, prefix = ''): TreeEntry[] {
	const out: TreeEntry[] = [];
	for (const entry of repo.trees.get(sha) ?? []) {
		out.push({ ...entry, path: `${prefix}${entry.path}` });
		if (entry.type === 'tree') out.push(...flatten(repo, entry.sha, `${prefix}${entry.path}/`));
	}
	return out;
}

function ancestors(repo: FakeRepo, sha: string): string[] {
	const out: string[] = [];
	for (let at: string | null = sha; at; at = repo.commits.get(at)?.parent ?? null) out.push(at);
	return out;
}

export function createFakeGithub(options: { clientId?: string } = {}): FakeGithub {
	const clientId = options.clientId ?? 'Iv23fakeclient';
	const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
	const privateKeyPem = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
	const requests: FakeRequest[] = [];
	const violations: string[] = [];
	const issuedTokens: IssuedToken[] = [];
	const installations = new Map<number, FakeInstallation>();
	const repos = new Map<number, FakeRepo>();
	let failures: FailureRule[] = [];
	let tokenCount = 0;

	function verifyJwt(jwt: string): boolean {
		const [header, payload, signature] = jwt.split('.');
		if (!header || !payload || !signature) return false;
		const ok = verify(
			'sha256',
			Buffer.from(`${header}.${payload}`),
			publicKey,
			Buffer.from(signature, 'base64url')
		);
		if (!ok) return false;
		const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
			iss?: unknown;
			iat?: unknown;
			exp?: unknown;
		};
		return (
			claims.iss === clientId &&
			typeof claims.iat === 'number' &&
			typeof claims.exp === 'number' &&
			claims.exp > claims.iat &&
			claims.exp - claims.iat <= 600
		);
	}

	function repoByName(owner: string, name: string): FakeRepo | undefined {
		const fullName = `${owner}/${name}`.toLowerCase();
		for (const repo of repos.values()) {
			if (repo.exists && repo.fullName.toLowerCase() === fullName) return repo;
		}
		return undefined;
	}

	function resolveRef(repo: FakeRepo, ref: string): string | undefined {
		if (repo.commits.has(ref)) return ref;
		return repo.branches.get(ref);
	}

	async function handle(request: Request): Promise<Response> {
		const url = new URL(request.url);
		const headers = Object.fromEntries(request.headers.entries());
		let body: unknown = null;
		if (request.method !== 'GET' && request.method !== 'HEAD') {
			const text = await request.text();
			body = text ? (JSON.parse(text) as unknown) : null;
		}
		const path = url.pathname;
		requests.push({ method: request.method, url: request.url, path, headers, body });

		if (url.origin !== FAKE_API) violations.push(`URL base distinta: ${url.origin}`);
		if (!headers['user-agent']) violations.push(`${path}: falta User-Agent`);
		if (headers['x-github-api-version'] !== API_VERSION)
			violations.push(`${path}: X-GitHub-Api-Version distinta de ${API_VERSION}`);
		const auth = headers.authorization ?? '';
		if (!auth) violations.push(`${path}: falta Authorization`);
		if (!headers.accept) violations.push(`${path}: falta Accept`);

		const rule = failures.find(
			(r) => r.times > 0 && r.path.test(path) && (!r.method || r.method === request.method)
		);
		if (rule) {
			rule.times--;
			if ('network' in rule.failure) throw new TypeError('fetch failed (simulado)');
			const extra: Record<string, string> = {};
			if (rule.failure.retryAfter !== undefined)
				extra['retry-after'] = String(rule.failure.retryAfter);
			if (rule.failure.rateLimitRemaining !== undefined)
				extra['x-ratelimit-remaining'] = String(rule.failure.rateLimitRemaining);
			return json({ message: 'falla simulada' }, rule.failure.status, extra);
		}

		const bearer = /^Bearer (.+)$/.exec(auth)?.[1] ?? '';

		// --- Rutas con JWT de la App ---
		if (path.startsWith('/app/')) {
			if (!verifyJwt(bearer))
				return json({ message: 'A JSON web token could not be decoded' }, 401);
			if (request.method === 'GET' && path === '/app/installations') {
				const list = [...installations.values()]
					.filter((i) => i.exists)
					.map((i) => ({
						id: i.id,
						account: { id: i.account.id, login: i.account.login, type: i.account.type },
						suspended_at: i.suspended ? '2026-12-01T00:00:00Z' : null
					}));
				return json(page(list, url));
			}
			const tokenMatch = /^\/app\/installations\/(\d+)\/access_tokens$/.exec(path);
			if (request.method === 'POST' && tokenMatch) {
				const installation = installations.get(Number(tokenMatch[1]));
				if (!installation?.exists) return notFound();
				if (installation.suspended)
					return json({ message: 'This installation has been suspended' }, 403);
				const input = (body ?? {}) as {
					repository_ids?: number[];
					permissions?: Record<string, string>;
				};
				const repositoryIds = input.repository_ids ?? null;
				if (repositoryIds?.some((id) => !installation.repoIds.has(id) || !repos.get(id)?.exists))
					return json(
						{
							message:
								'There is at least one repository that does not exist or is not accessible to the parent installation.'
						},
						422
					);
				const token = `ghs_fake${String(++tokenCount).padStart(8, '0')}`;
				const permissions = input.permissions ?? { contents: 'read', metadata: 'read' };
				issuedTokens.push({
					token,
					installationId: installation.id,
					repositoryIds,
					permissions
				});
				return json(
					{
						token,
						expires_at: '2026-12-14T13:00:00Z',
						permissions,
						repository_selection: 'selected'
					},
					201
				);
			}
			return notFound();
		}

		// --- Rutas con token de instalación ---
		const issued = issuedTokens.find((t) => t.token === bearer);
		if (!issued) return json({ message: 'Bad credentials' }, 401);
		const installation = installations.get(issued.installationId);
		if (!installation?.exists) return json({ message: 'Bad credentials' }, 401);
		const canSee = (repo: FakeRepo) =>
			repo.exists &&
			installation.repoIds.has(repo.id) &&
			(issued.repositoryIds === null || issued.repositoryIds.includes(repo.id));

		if (request.method === 'GET' && path === '/installation/repositories') {
			const list = [...repos.values()].filter(canSee).map((repo) => ({
				id: repo.id,
				full_name: repo.fullName,
				owner: { id: repo.owner.id, login: repo.owner.login, type: repo.owner.type }
			}));
			return json({ total_count: list.length, repositories: page(list, url) });
		}

		const repoMatch = /^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/.exec(path);
		if (request.method !== 'GET' || !repoMatch) return notFound();
		const repo = repoByName(decodeURIComponent(repoMatch[1]), decodeURIComponent(repoMatch[2]));
		if (!repo || !canSee(repo)) {
			if (repo?.exists && installation.repoIds.has(repo.id))
				violations.push(`${path}: token de instalación de otro repo`);
			return notFound();
		}
		const rest = repoMatch[3] ?? '';
		if (rest !== '' && issued.permissions.contents !== 'read') {
			violations.push(`${path}: token sin permiso contents`);
			return json({ message: 'Resource not accessible by integration' }, 403);
		}

		if (rest === '') {
			return json({
				id: repo.id,
				full_name: repo.fullName,
				default_branch: repo.defaultBranch,
				owner: { id: repo.owner.id, login: repo.owner.login, type: repo.owner.type }
			});
		}
		const refMatch = /^\/git\/ref\/heads\/(.+)$/.exec(rest);
		if (refMatch) {
			const branch = refMatch[1].split('/').map(decodeURIComponent).join('/');
			const sha = repo.branches.get(branch);
			if (!sha) return notFound();
			return json({ ref: `refs/heads/${branch}`, object: { sha, type: 'commit' } });
		}
		const commitMatch = /^\/git\/commits\/([0-9a-f]{40})$/.exec(rest);
		if (commitMatch) {
			const commit = repo.commits.get(commitMatch[1]);
			if (!commit) return notFound();
			return json({
				sha: commit.sha,
				tree: { sha: commit.treeSha },
				parents: commit.parent ? [{ sha: commit.parent }] : []
			});
		}
		const treeMatch = /^\/git\/trees\/([0-9a-f]{40})$/.exec(rest);
		if (treeMatch) {
			const entries = repo.trees.get(treeMatch[1]);
			if (!entries) return notFound();
			const recursive = url.searchParams.has('recursive');
			const isSpecsTree = [...repo.trees.values()].some((tree) =>
				tree.some((e) => e.path === 'specs' && e.sha === treeMatch[1])
			);
			return json({
				sha: treeMatch[1],
				tree: recursive ? flatten(repo, treeMatch[1]) : entries,
				truncated: recursive && isSpecsTree && repo.truncatedSpecsTree
			});
		}
		const blobMatch = /^\/git\/blobs\/([0-9a-f]{40})$/.exec(rest);
		if (blobMatch) {
			const bytes = repo.blobs.get(blobMatch[1]);
			if (!bytes) return notFound();
			if (headers.accept !== 'application/vnd.github.raw+json')
				violations.push(`${path}: blob pedido sin Accept raw`);
			return new Response(bytes, { headers: { 'content-type': 'application/vnd.github.raw' } });
		}
		const compareMatch = /^\/compare\/(.+)\.\.\.([^.]+)$/.exec(rest);
		if (compareMatch) {
			const base = resolveRef(repo, decodeURIComponent(compareMatch[1]));
			const head = resolveRef(repo, decodeURIComponent(compareMatch[2]));
			if (!base || !head) return notFound();
			const headAncestors = new Set(ancestors(repo, head));
			const mergeBase = ancestors(repo, base).find((sha) => headAncestors.has(sha));
			if (!mergeBase) return json({ message: 'No common ancestor' }, 422);
			return json({ merge_base_commit: { sha: mergeBase }, status: 'diverged' });
		}
		return notFound();
	}

	function page<T>(list: T[], url: URL): T[] {
		const perPage = Number(url.searchParams.get('per_page') ?? 30);
		const pageNumber = Number(url.searchParams.get('page') ?? 1);
		return list.slice((pageNumber - 1) * perPage, pageNumber * perPage);
	}

	const fakeFetch: typeof fetch = (input, init) => handle(new Request(input, init));

	return {
		fetch: fakeFetch,
		clientId,
		privateKeyPem,
		requests,
		violations,
		issuedTokens,
		installations,
		repos,
		addInstallation({ id, account, suspended = false }) {
			const installation: FakeInstallation = {
				id,
				account,
				suspended,
				exists: true,
				repoIds: new Set()
			};
			installations.set(id, installation);
			return installation;
		},
		addRepo({ id, fullName, installationId, owner, defaultBranch = 'main' }) {
			const installation = installations.get(installationId);
			if (!installation) throw new Error(`no existe la instalación ${installationId}`);
			const repo: FakeRepo = {
				id,
				fullName,
				owner: owner ?? installation.account,
				defaultBranch,
				exists: true,
				truncatedSpecsTree: false,
				branches: new Map(),
				commits: new Map(),
				trees: new Map(),
				blobs: new Map(),
				blobPaths: new Map(),
				commit(files, options = {}) {
					const branch = options.branch ?? this.defaultBranch;
					const parent =
						options.parent === undefined ? (this.branches.get(branch) ?? null) : options.parent;
					const treeSha = writeTree(this, files);
					const sha = sha1('commit', treeSha, parent ?? '', String(this.commits.size));
					this.commits.set(sha, { sha, treeSha, parent });
					this.branches.set(branch, sha);
					return sha;
				}
			};
			repos.set(id, repo);
			installation.repoIds.add(id);
			return repo;
		},
		fail(match, failure, times = Number.POSITIVE_INFINITY) {
			failures.push({ ...match, failure, times });
		},
		clearFailures() {
			failures = [];
		},
		blobRequests(repoId) {
			const repo = repos.get(repoId);
			if (!repo) return [];
			return requests
				.map((r) => /\/git\/blobs\/([0-9a-f]{40})$/.exec(r.path)?.[1])
				.filter((sha): sha is string => sha !== undefined)
				.flatMap((sha) => [...(repo.blobPaths.get(sha) ?? [])]);
		},
		requestsTo(path) {
			return requests.filter((r) => path.test(r.path));
		}
	};
}
