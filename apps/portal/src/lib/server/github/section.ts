// Datos de la sección "Repositorio de GitHub" de `/admin/proyectos/[slug]` (contracts/admin-github.md).
// Solo lee D1: la página nunca llama a GitHub al cargar (R7). `null` si la App no está configurada.
import { and, count, eq, isNull } from 'drizzle-orm';
import { ingestTokens } from '#lib/server/db/schema.js';
import { installUrl } from './config.js';
import {
	getConnection,
	listAvailableRepos,
	type AvailableRepo,
	type Connection
} from './connections.js';
import type { GithubDeps } from './deps.js';
import { READ_TIMEOUT_MS } from './read-repo.js';

export interface GithubSectionError {
	code: string;
	detail: unknown;
	at: Date;
}

export interface GithubSectionConnection {
	repoFullName: string;
	status: 'active' | 'no_access';
	lastReadAt: Date | null;
	lastReadBranch: string | null;
	/** 7 caracteres. */
	lastReadCommit: string | null;
	lastError: GithubSectionError | null;
	needsFullRead: boolean;
}

export interface GithubSection {
	installUrl: string;
	connection: GithubSectionConnection | null;
	/** Solo si no hay conexión. */
	available: AvailableRepo[];
	/** Tokens de ingesta vigentes del proyecto, para el aviso de "dos caminos" (T103). */
	activeTokens: number;
}

async function countActiveTokens(deps: Pick<GithubDeps, 'db'>, projectId: string) {
	const rows = await deps.db
		.select({ n: count() })
		.from(ingestTokens)
		.where(and(eq(ingestTokens.projectId, projectId), isNull(ingestTokens.revokedAt)));
	return rows[0]?.n ?? 0;
}

function parseDetail(text: string | null): unknown {
	if (!text) return null;
	try {
		return JSON.parse(text) as unknown;
	} catch {
		return null;
	}
}

/**
 * El error de lectura vigente de una conexión: el guardado o, si hay una marca de lectura en curso de
 * más de 45 s, `timeout` (esa lectura la cortó Cloudflare). Un error guardado sin fecha se fecha en la
 * conexión (contracts/avisos.md). No escribe nada (T120). Lo usan la sección de GitHub y los avisos de
 * la administración.
 */
export function currentReadError(
	connection: Pick<
		Connection,
		'readStartedAt' | 'lastErrorCode' | 'lastErrorDetail' | 'lastErrorAt' | 'connectedAt'
	>,
	now: number
): GithubSectionError | null {
	const started = connection.readStartedAt;
	if (started !== null && now - started.getTime() > READ_TIMEOUT_MS) {
		return { code: 'timeout', detail: null, at: started };
	}
	const { lastErrorCode, lastErrorDetail, lastErrorAt } = connection;
	return lastErrorCode
		? {
				code: lastErrorCode,
				detail: parseDetail(lastErrorDetail),
				at: lastErrorAt ?? connection.connectedAt
			}
		: null;
}

export async function loadGithubSection(
	deps: Pick<GithubDeps, 'db' | 'config' | 'now'>,
	projectId: string,
	projectSlug?: string
): Promise<GithubSection | null> {
	if (!deps.config) return null;
	const [connection, activeTokens] = await Promise.all([
		getConnection(deps, projectId),
		countActiveTokens(deps, projectId)
	]);
	if (!connection) {
		return {
			installUrl: installUrl(deps.config, projectSlug),
			connection: null,
			available: await listAvailableRepos(deps),
			activeTokens
		};
	}
	return {
		installUrl: installUrl(deps.config, projectSlug),
		connection: {
			repoFullName: connection.repoFullName,
			status: connection.status,
			lastReadAt: connection.lastReadAt,
			lastReadBranch: connection.lastReadBranch,
			lastReadCommit: connection.lastReadCommit?.slice(0, 7) ?? null,
			lastError: currentReadError(connection, deps.now()),
			needsFullRead: connection.needsFullRead
		},
		available: [],
		activeTokens
	};
}
