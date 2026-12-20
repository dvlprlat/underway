// Cliente REST de GitHub (spec 009, R6, contracts/github-reading.md). Sin SDK: `fetch` inyectado (en
// pruebas, el falso de R14) y WebCrypto para el JWT.
//
// - URL base fija `https://api.github.com` y las cabeceras de R6 en toda petición.
// - Errores tipados (`GithubError` con `kind`), sin cabeceras ni cuerpo de la respuesta (T127): nunca
//   llevan un token, el JWT ni contenido de archivos.
// - No reintenta: respeta `retry-after` dejándolo en el error, y la lectura falla con
//   `github_rate_limited` para que el siguiente push o «Volver a leer todo» la repita.
// - El token de instalación vive solo en memoria y no se valida su largo ni su prefijo (V7).
import { z } from 'zod';
import type { GithubAppConfig } from './config.js';
import { createAppJwt, importAppKey } from './jwt.js';

export const GITHUB_API = 'https://api.github.com';
export const GITHUB_API_VERSION = '2026-03-10';
export const USER_AGENT = 'avances-portal';
const JSON_ACCEPT = 'application/vnd.github+json';
export const RAW_ACCEPT = 'application/vnd.github.raw+json';
/** Una petición colgada no debe comerse los 30 s de `waitUntil`. */
const REQUEST_TIMEOUT_MS = 15_000;
const PER_PAGE = 100;
const MAX_PAGES = 100;

export type GithubErrorKind =
	| 'not_found'
	| 'rate_limited'
	| 'unavailable'
	| 'unauthorized'
	| 'forbidden'
	| 'too_large'
	| 'invalid_response';

/** Falla de GitHub. Solo lleva el tipo, el estado HTTP y `retry-after`; nada de la respuesta. */
export class GithubError extends Error {
	readonly kind: GithubErrorKind;
	readonly status: number | null;
	readonly retryAfter: number | null;
	constructor(
		kind: GithubErrorKind,
		status: number | null = null,
		retryAfter: number | null = null
	) {
		super(`GitHub: ${kind}${status === null ? '' : ` (HTTP ${status})`}`);
		this.name = 'GithubError';
		this.kind = kind;
		this.status = status;
		this.retryAfter = retryAfter;
	}
}

export interface GithubClientDeps {
	fetch: typeof fetch;
	config: Pick<GithubAppConfig, 'clientId' | 'privateKey'>;
	/** Hora actual en epoch ms (para el JWT). */
	now: () => number;
}

export interface Installation {
	id: number;
	account: { id: number; login: string; type: 'User' | 'Organization' };
	suspended: boolean;
}

export interface InstallationRepo {
	id: number;
	fullName: string;
	owner: { id: number; login: string; type: 'User' | 'Organization' };
}

const accountSchema = z.object({
	id: z.number().int(),
	login: z.string(),
	type: z.enum(['User', 'Organization'])
});

const installationsSchema = z.array(
	z.object({ id: z.number().int(), account: accountSchema, suspended_at: z.string().nullish() })
);

const installationReposSchema = z.object({
	repositories: z.array(
		z.object({ id: z.number().int(), full_name: z.string(), owner: accountSchema })
	)
});

const accessTokenSchema = z.object({ token: z.string().min(1) });

/**
 * Lo único que el cliente usa de un esquema zod. Tipo mínimo a propósito: con `z.ZodType<T>` en la firma,
 * el lint con tipos de todo el repo pasa de 2 GB de memoria.
 */
export interface ResponseSchema<T> {
	safeParse(value: unknown): { success: true; data: T } | { success: false };
}

interface RequestOptions {
	/** Token de instalación o JWT de la App. */
	token: string;
	method?: 'GET' | 'POST';
	body?: unknown;
	accept?: string;
}

function classify(response: Response): GithubError {
	const { status } = response;
	const retryAfterHeader = response.headers.get('retry-after');
	const retryAfter =
		retryAfterHeader !== null && /^\d+$/.test(retryAfterHeader) ? Number(retryAfterHeader) : null;
	if (status === 404 || status === 422) return new GithubError('not_found', status);
	if (status === 401) return new GithubError('unauthorized', status);
	if (status === 429) return new GithubError('rate_limited', status, retryAfter);
	if (status === 403) {
		const limited = retryAfter !== null || response.headers.get('x-ratelimit-remaining') === '0';
		return limited
			? new GithubError('rate_limited', status, retryAfter)
			: new GithubError('forbidden', status);
	}
	if (status >= 500) return new GithubError('unavailable', status);
	return new GithubError('invalid_response', status);
}

/** Segmentos de `cuenta/repo` para armar rutas (`full_name` viene de GitHub, pero se codifica igual). */
export function repoPath(fullName: string): string {
	const [owner, name, ...rest] = fullName.split('/');
	if (!owner || !name || rest.length > 0) throw new GithubError('invalid_response');
	return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
}

async function readLimited(response: Response, maxBytes: number): Promise<Uint8Array> {
	const declared = Number(response.headers.get('content-length') ?? NaN);
	if (Number.isFinite(declared) && declared > maxBytes) {
		await response.body?.cancel();
		throw new GithubError('too_large');
	}
	if (!response.body) return new Uint8Array();
	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		total += value.byteLength;
		if (total > maxBytes) {
			await reader.cancel();
			throw new GithubError('too_large');
		}
		chunks.push(value);
	}
	const out = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		out.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return out;
}

export interface GithubClient {
	/** JSON validado con `schema`; `GithubError` ante cualquier falla. */
	json<T>(path: string, schema: ResponseSchema<T>, options: RequestOptions): Promise<T>;
	/** Contenido crudo con tope de bytes (`too_large` si lo pasa). */
	raw(path: string, options: RequestOptions & { maxBytes: number }): Promise<Uint8Array>;
	/**
	 * Token de instalación de una hora. Con `repoId`, limitado a ese repo y a lectura de contenido;
	 * sin él (sincronizar la lista de repos), solo `metadata` (R6, R7, T127).
	 */
	installationToken(installationId: number, repoId?: number): Promise<string>;
	listInstallations(): Promise<Installation[]>;
	listInstallationRepos(token: string): Promise<InstallationRepo[]>;
}

export function createGithubClient(deps: GithubClientDeps): GithubClient {
	let key: Promise<CryptoKey> | null = null;
	const appJwt = async () => {
		key ??= importAppKey(deps.config.privateKey);
		return createAppJwt(await key, deps.config.clientId, deps.now());
	};

	async function send(path: string, options: RequestOptions): Promise<Response> {
		if (!path.startsWith('/')) throw new GithubError('invalid_response');
		const headers: Record<string, string> = {
			Authorization: `Bearer ${options.token}`,
			Accept: options.accept ?? JSON_ACCEPT,
			'X-GitHub-Api-Version': GITHUB_API_VERSION,
			'User-Agent': USER_AGENT
		};
		if (options.body !== undefined) headers['Content-Type'] = 'application/json';
		let response: Response;
		try {
			response = await deps.fetch(`${GITHUB_API}${path}`, {
				method: options.method ?? 'GET',
				headers,
				body: options.body === undefined ? undefined : JSON.stringify(options.body),
				redirect: 'follow',
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
			});
		} catch {
			// Red caída o tiempo agotado. Sin `cause`: no hace falta y así no viaja nada de la petición.
			throw new GithubError('unavailable');
		}
		if (!response.ok) {
			await response.body?.cancel();
			throw classify(response);
		}
		return response;
	}

	async function json<T>(path: string, schema: ResponseSchema<T>, options: RequestOptions) {
		const response = await send(path, options);
		let body: unknown;
		try {
			body = await response.json();
		} catch {
			throw new GithubError('invalid_response', response.status);
		}
		const parsed = schema.safeParse(body);
		if (!parsed.success) throw new GithubError('invalid_response', response.status);
		return parsed.data;
	}

	async function paginate<T>(fetchPage: (page: number) => Promise<T[]>): Promise<T[]> {
		const all: T[] = [];
		for (let page = 1; page <= MAX_PAGES; page++) {
			const items = await fetchPage(page);
			all.push(...items);
			if (items.length < PER_PAGE) break;
		}
		return all;
	}

	return {
		json,
		async raw(path, options) {
			const response = await send(path, { ...options, accept: options.accept ?? RAW_ACCEPT });
			return readLimited(response, options.maxBytes);
		},
		async installationToken(installationId, repoId) {
			const body =
				repoId === undefined
					? { permissions: { metadata: 'read' } }
					: { repository_ids: [repoId], permissions: { contents: 'read', metadata: 'read' } };
			const result = await json(
				`/app/installations/${encodeURIComponent(String(installationId))}/access_tokens`,
				accessTokenSchema,
				{ token: await appJwt(), method: 'POST', body }
			);
			return result.token;
		},
		async listInstallations() {
			const token = await appJwt();
			const list = await paginate((page) =>
				json(`/app/installations?per_page=${PER_PAGE}&page=${page}`, installationsSchema, {
					token
				})
			);
			return list.map((i) => ({
				id: i.id,
				account: i.account,
				suspended: Boolean(i.suspended_at)
			}));
		},
		async listInstallationRepos(token) {
			const list = await paginate(async (page) => {
				const result = await json(
					`/installation/repositories?per_page=${PER_PAGE}&page=${page}`,
					installationReposSchema,
					{ token }
				);
				return result.repositories;
			});
			return list.map((r) => ({ id: r.id, fullName: r.full_name, owner: r.owner }));
		}
	};
}
