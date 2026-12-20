// Lectura de un repo conectado y guardado de su avance (spec 009, contracts/github-reading.md, R1, R4,
// R5, R11, T120, T121, T123, T125, T127).
//
// Una lectura arma el mismo `IngestPayload` que el CLI (core: `parseAvancesYaml`, `checkCoverage`,
// `readSpec`, `toPayloadSpec`) y lo guarda con `applyIngest` (origen `github`). Si algo falla, no se
// guarda avance: se registra el error en la conexión y la siguiente lectura es completa.
//
// Nada de lo que se registra o se guarda en la conexión lleva contenido de archivos, tokens, el JWT ni
// la llave: `last_error_detail` solo tiene rutas, ids de spec y líneas de error de YAML.
import {
	checkCoverage,
	formatIssues,
	ingestPayloadSchema,
	parseAvancesYaml,
	readSpec,
	SCHEMA_VERSION,
	specEntries,
	toPayloadSpec,
	type AvancesConfig,
	type IngestPayload,
	type PayloadSpec
} from '@avances/core';
import { and, eq, isNull, lte, or } from 'drizzle-orm';
import { z } from 'zod';
import { githubConnections, projects } from '#lib/server/db/schema.js';
import { applyIngest } from '#lib/server/ingest/service.js';
import { createGithubClient, GithubError, repoPath, type GithubClient } from './client.js';
import type { GithubDeps } from './deps.js';
import { ReadFailure, type ReadErrorCode } from './errors.js';
import { GithubKeyError } from './jwt.js';
import { chooseBase, readBlob, readCommit, type CommitReading, type PushRef } from './reader.js';

/** Una marca de lectura en curso con más de 45 s es una lectura que Cloudflare cortó (T120). */
export const READ_TIMEOUT_MS = 45_000;
/** Peticiones simultáneas a GitHub (V10). */
export const MAX_CONCURRENT_REQUESTS = 6;
/** Con más specs, la lectura completa no corre en segundo plano (T125). */
export const MAX_BACKGROUND_SPECS = 150;
/** Tope de `last_error_detail` (R11). */
export const MAX_ERROR_DETAIL_BYTES = 2048;

export type Connection = typeof githubConnections.$inferSelect;

export type ReadMode = { kind: 'full' } | { kind: 'push'; push: PushRef };

export interface ReadOptions {
	/** La lectura corre en `waitUntil` (aviso de push): aplica el tope de T125. */
	background?: boolean;
}

export type ReadResult =
	| { ok: true; saved: true; updatedSpecs: string[]; events: number }
	| { ok: true; saved: false }
	| { ok: false; code: ReadErrorCode; detail?: unknown };

/** Cómo termina una falla: además del código, si la conexión pasa a `no_access` (R10, T123, T127). */
interface FailureOutcome {
	code: ReadErrorCode;
	detail?: unknown;
	noAccess?: boolean;
}

class AccessLost extends Error {
	constructor(readonly outcome: FailureOutcome) {
		super(`acceso perdido: ${outcome.code}`);
	}
}

const repoSchema = z.object({
	id: z.number().int(),
	full_name: z.string(),
	default_branch: z.string(),
	owner: z.object({ id: z.number().int() })
});
const refSchema = z.object({ object: z.object({ sha: z.string() }) });

/** Ejecuta `fn` sobre `items` con a lo más `limit` a la vez, conservando el orden. */
export async function mapLimit<T, R>(
	items: readonly T[],
	limit: number,
	fn: (item: T) => Promise<R>
): Promise<R[]> {
	const results = new Array<R>(items.length);
	let next = 0;
	const worker = async () => {
		while (next < items.length) {
			const index = next++;
			results[index] = await fn(items[index]);
		}
	};
	await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
	return results;
}

/** `detail` en JSON de a lo más 2 KB: recorta las listas más largas si hace falta. */
export function boundedDetail(detail: unknown): string | null {
	if (detail === undefined || detail === null) return null;
	const size = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;
	if (size(detail) <= MAX_ERROR_DETAIL_BYTES) return JSON.stringify(detail);
	if (typeof detail === 'object' && !Array.isArray(detail)) {
		const copy: Record<string, unknown> = {
			...(detail as Record<string, unknown>),
			truncated: true
		};
		for (;;) {
			const longest = Object.entries(copy)
				.filter((entry): entry is [string, unknown[]] => Array.isArray(entry[1]))
				.sort((a, b) => b[1].length - a[1].length)[0];
			if (!longest || longest[1].length <= 1) break;
			copy[longest[0]] = longest[1].slice(0, Math.floor(longest[1].length / 2));
			if (size(copy) <= MAX_ERROR_DETAIL_BYTES) return JSON.stringify(copy);
		}
	}
	return JSON.stringify({ truncated: true });
}

/** Traduce una excepción de la lectura a su resultado (R11). */
export function failureFrom(error: unknown, stage: 'token' | 'read'): FailureOutcome {
	if (error instanceof AccessLost) return error.outcome;
	if (error instanceof ReadFailure) return { code: error.code, detail: error.detail };
	if (error instanceof GithubKeyError) return { code: 'app_misconfigured' };
	if (error instanceof GithubError) {
		switch (error.kind) {
			case 'rate_limited':
				return { code: 'github_rate_limited' };
			case 'unavailable':
				return { code: 'github_unavailable' };
			case 'unauthorized':
				return { code: 'app_misconfigured' };
			case 'not_found':
			case 'forbidden':
				// Sin token para ese repo, la App perdió el acceso; con token, solo falló esta lectura.
				return { code: 'no_access', noAccess: stage === 'token' };
			case 'too_large':
				return { code: 'file_too_large' };
			case 'invalid_response':
				return { code: 'internal_error' };
		}
	}
	return { code: 'internal_error' };
}

async function loadConnection(deps: GithubDeps, id: string): Promise<Connection | null> {
	const rows = await deps.db
		.select()
		.from(githubConnections)
		.where(eq(githubConnections.id, id))
		.limit(1);
	return rows[0] ?? null;
}

/**
 * Empieza una lectura (T120): si había una marca de más de 45 s, la lectura anterior cuenta como
 * `timeout` (y la siguiente debe ser completa); después marca `last_attempt_at` y `read_started_at`.
 * Empezar no pone `needs_full_read`. Devuelve la conexión ya actualizada y la hora de la marca.
 */
export async function beginRead(
	deps: GithubDeps,
	connectionId: string
): Promise<{ connection: Connection; startedAt: number } | null> {
	const connection = await loadConnection(deps, connectionId);
	if (!connection) return null;
	const startedAt = deps.now();
	const previous = connection.readStartedAt?.getTime() ?? null;
	const timedOut = previous !== null && startedAt - previous > READ_TIMEOUT_MS;
	const update: Partial<typeof githubConnections.$inferInsert> = {
		lastAttemptAt: new Date(startedAt),
		readStartedAt: new Date(startedAt)
	};
	if (timedOut) {
		Object.assign(update, {
			lastErrorCode: 'timeout',
			lastErrorDetail: null,
			lastErrorAt: new Date(previous),
			needsFullRead: true
		});
	}
	await deps.db.update(githubConnections).set(update).where(eq(githubConnections.id, connectionId));
	return { connection: { ...connection, ...update }, startedAt };
}

/** Borra la marca de lectura en curso solo si sigue siendo la de esta lectura (R11). */
function clearOwnMarker(deps: GithubDeps, connectionId: string, startedAt: number) {
	return deps.db
		.update(githubConnections)
		.set({ readStartedAt: null })
		.where(
			and(
				eq(githubConnections.id, connectionId),
				eq(githubConnections.readStartedAt, new Date(startedAt))
			)
		);
}

async function finishFailure(
	deps: GithubDeps,
	connectionId: string,
	startedAt: number,
	outcome: FailureOutcome
): Promise<void> {
	await deps.db.batch([
		deps.db
			.update(githubConnections)
			.set({
				lastErrorCode: outcome.code,
				lastErrorDetail: boundedDetail(outcome.detail),
				lastErrorAt: new Date(deps.now()),
				needsFullRead: true,
				...(outcome.noAccess ? { status: 'no_access' } : {})
			})
			.where(eq(githubConnections.id, connectionId)),
		clearOwnMarker(deps, connectionId, startedAt)
	]);
}

async function finishSuccess(
	deps: GithubDeps,
	connectionId: string,
	startedAt: number,
	read: { full: boolean; branch: string; commit: string },
	options: { keepMarker?: boolean } = {}
): Promise<void> {
	const id = eq(githubConnections.id, connectionId);
	// Solo se borra un error que no sea más nuevo que el inicio de esta lectura (R11).
	const noNewerError = or(
		isNull(githubConnections.lastErrorAt),
		lte(githubConnections.lastErrorAt, new Date(startedAt))
	);
	const clearError = { lastErrorCode: null, lastErrorDetail: null, lastErrorAt: null };
	await deps.db.batch([
		deps.db
			.update(githubConnections)
			.set({
				lastReadAt: new Date(deps.now()),
				lastReadBranch: read.branch,
				lastReadCommit: read.commit
			})
			.where(id),
		read.full
			? deps.db
					.update(githubConnections)
					.set({ needsFullRead: false, ...clearError })
					.where(and(id, noNewerError))
			: deps.db
					.update(githubConnections)
					.set(clearError)
					.where(and(id, noNewerError, eq(githubConnections.needsFullRead, false))),
		// La lectura completa del autocurado sigue con el push: la marca es de las dos (T104).
		...(options.keepMarker ? [] : [clearOwnMarker(deps, connectionId, startedAt)])
	]);
}

interface ReadContext {
	deps: GithubDeps;
	client: GithubClient;
	token: string;
	connection: Connection;
	repoFullName: string;
	defaultBranch: string;
	background: boolean;
}

/**
 * Comprueba que el repo sigue siendo el conectado (T123, T127) y refresca nombre y rama principal.
 * Un `id` distinto o una cuenta distinta pasan la conexión a `no_access` sin leer nada más.
 */
async function checkRepo(
	deps: GithubDeps,
	client: GithubClient,
	token: string,
	connection: Connection
): Promise<{ fullName: string; defaultBranch: string }> {
	const repo = await client.json(repoPath(connection.repoFullName), repoSchema, { token });
	if (repo.id !== connection.repoId) {
		throw new AccessLost({ code: 'no_access', noAccess: true });
	}
	if (repo.owner.id !== connection.ownerId) {
		throw new AccessLost({ code: 'owner_changed', noAccess: true });
	}
	await deps.db
		.update(githubConnections)
		.set({ repoFullName: repo.full_name, defaultBranch: repo.default_branch })
		.where(eq(githubConnections.id, connection.id));
	return { fullName: repo.full_name, defaultBranch: repo.default_branch };
}

async function branchHead(ctx: ReadContext, branch: string): Promise<string> {
	const ref = branch.split('/').map(encodeURIComponent).join('/');
	const result = await ctx.client.json(
		`${repoPath(ctx.repoFullName)}/git/ref/heads/${ref}`,
		refSchema,
		{ token: ctx.token }
	);
	return result.object.sha;
}

/** Validaciones 0 a 3 sobre la config del commit leído (contracts/github-reading.md, T121, T122). */
async function configOf(reading: CommitReading): Promise<AvancesConfig> {
	if (reading.unsupported.length > 0) {
		throw new ReadFailure('unsupported_entry', { entries: reading.unsupported });
	}
	if (!reading.config) throw new ReadFailure('config_missing');
	const parsed = parseAvancesYaml(await readBlob(reading, 'config'));
	if (!parsed.ok) throw new ReadFailure('config_invalid', { errors: parsed.errors });
	return parsed.config;
}

async function specsOf(
	reading: CommitReading,
	ids: readonly string[],
	config: AvancesConfig
): Promise<PayloadSpec[]> {
	const entries = specEntries(config);
	return mapLimit(ids, MAX_CONCURRENT_REQUESTS, async (id) => {
		const folder = reading.specs.get(id);
		if (!folder) throw new Error(`spec ${id} fuera del árbol leído`);
		const tasksMd = folder.tasks ? await readBlob(reading, { specId: id }) : null;
		const spec = readSpec({
			id,
			// De spec.md y plan.md solo cuenta que existan (readSpec no lee su contenido).
			specMd: folder.hasSpec ? '' : null,
			planMd: folder.hasPlan ? '' : null,
			tasksMd
		});
		// Lo que no se muestra no se envía ni se guarda (principio III), con la config de este commit.
		return toPayloadSpec(spec, entries.get(id));
	});
}

function validatePayload(candidate: unknown): IngestPayload {
	const parsed = ingestPayloadSchema.safeParse(candidate);
	if (!parsed.success) {
		throw new ReadFailure('limits_exceeded', {
			errors: formatIssues(parsed.error.issues).map((i) => `${i.path}: ${i.message}`)
		});
	}
	return parsed.data;
}

async function save(ctx: ReadContext, payload: IngestPayload) {
	const project = await ctx.deps.db
		.select({ id: projects.id, slug: projects.slug, configJson: projects.configJson })
		.from(projects)
		.where(eq(projects.id, ctx.connection.projectId))
		.limit(1);
	const target = project[0];
	if (!target) throw new Error('proyecto de la conexión no encontrado');
	const result = await applyIngest(
		{ db: ctx.deps.db, now: ctx.deps.now() },
		{ projectId: target.id, projectSlug: target.slug, configJson: target.configJson },
		{ kind: 'github', connectionId: ctx.connection.id },
		payload
	);
	if (!result.ok) {
		if (result.code === 'missing_config') throw new ReadFailure('config_missing');
		if (result.code === 'unknown_spec') throw new ReadFailure('unknown_spec', result.detail);
		throw new ReadFailure('project_mismatch');
	}
	return result;
}

/**
 * Lectura de todos los specs de `branch` en `commit` (`full: true`, `baseCommit: null`). La usan la
 * lectura completa de la rama principal (al conectar, «Volver a leer todo» y autocurado) y un push sin
 * base posible (R4).
 */
async function readWhole(ctx: ReadContext, branch: string, commit: string) {
	const reading = await readCommit(ctx.client, ctx.token, ctx.repoFullName, commit);
	if (ctx.background && reading.specs.size > MAX_BACKGROUND_SPECS) {
		throw new ReadFailure('limits_exceeded', { background: true, specs: reading.specs.size });
	}
	const config = await configOf(reading);
	const specDirs = [...reading.specs.keys()];
	const { missing } = checkCoverage(config, specDirs);
	if (missing.length > 0) throw new ReadFailure('coverage_missing', { specs: missing });
	const payload = validatePayload({
		schemaVersion: SCHEMA_VERSION,
		project: config.proyecto,
		branch,
		commit,
		baseCommit: null,
		sentAt: new Date(ctx.deps.now()).toISOString(),
		full: true,
		config,
		specs: await specsOf(reading, specDirs, config)
	});
	return save(ctx, payload);
}

/** Lectura completa de la rama principal en su commit actual. */
async function readFull(ctx: ReadContext) {
	const commit = await branchHead(ctx, ctx.defaultBranch);
	const result = await readWhole(ctx, ctx.defaultBranch, commit);
	return { result, branch: ctx.defaultBranch, commit };
}

/** Specs cuya carpeta cambió entre `base` y `after` (o que solo existen en `after`), como el CLI. */
export function changedSpecs(base: CommitReading, after: CommitReading): string[] {
	const ids: string[] = [];
	for (const [id, folder] of after.specs) {
		if (base.specs.get(id)?.treeSha !== folder.treeSha) ids.push(id);
	}
	// Una carpeta que ya no existe en `after` no se lee (su estado en el portal no cambia).
	return ids;
}

type PushOutcome =
	| { saved: false }
	| {
			saved: true;
			result: { updatedSpecs: string[]; events: number };
			branch: string;
			commit: string;
	  };

/** Lectura de un push (R4, T121): solo los specs que cambiaron entre la base y `after`. */
async function readPush(ctx: ReadContext, push: PushRef): Promise<PushOutcome> {
	const choice = await chooseBase(ctx.client, ctx.token, ctx.repoFullName, push, ctx.defaultBranch);
	if (choice.kind === 'ignore' || choice.kind === 'unchanged') return { saved: false };
	if (choice.kind === 'full') {
		const result = await readWhole(ctx, choice.branch, push.after);
		return { saved: true, result, branch: choice.branch, commit: push.after };
	}

	const [baseReading, after] = await Promise.all([
		readCommit(ctx.client, ctx.token, ctx.repoFullName, choice.sha),
		readCommit(ctx.client, ctx.token, ctx.repoFullName, push.after)
	]);
	const ids = changedSpecs(baseReading, after);
	const configChanged = baseReading.config?.sha !== after.config?.sha;
	if (ids.length === 0 && !configChanged) return { saved: false };
	if (ctx.background && ids.length > MAX_BACKGROUND_SPECS) {
		throw new ReadFailure('limits_exceeded', { background: true, specs: ids.length });
	}

	// La config es la del commit leído, aunque no haya cambiado (T121): con ella se validan la
	// cobertura y `detalle`/`tecnico`, y se toma `proyecto`, igual que el CLI.
	const config = await configOf(after);
	const { missing } = checkCoverage(config, [...after.specs.keys()]);
	if (missing.length > 0) throw new ReadFailure('coverage_missing', { specs: missing });
	const payload = validatePayload({
		schemaVersion: SCHEMA_VERSION,
		project: config.proyecto,
		branch: choice.branch,
		commit: push.after,
		baseCommit: choice.sha,
		sentAt: new Date(ctx.deps.now()).toISOString(),
		full: false,
		// Solo si su blob cambió respecto de la base (T14, T121).
		...(configChanged ? { config } : {}),
		specs: await specsOf(after, ids, config)
	});
	const result = await save(ctx, payload);
	return { saved: true, result, branch: choice.branch, commit: push.after };
}

/**
 * Lee el repo de la conexión y guarda su avance. Nunca lanza: el resultado (y el estado de la conexión)
 * dice cómo terminó. La conexión debe estar `active` y la App configurada.
 */
export async function readRepo(
	deps: GithubDeps,
	connection: Pick<Connection, 'id'>,
	mode: ReadMode,
	options: ReadOptions = {}
): Promise<ReadResult> {
	const connectionId = connection.id;
	const begun = await beginRead(deps, connectionId);
	if (!begun) return { ok: false, code: 'internal_error' };
	const { startedAt } = begun;
	const current = begun.connection;

	const fail = async (outcome: FailureOutcome): Promise<ReadResult> => {
		await finishFailure(deps, connectionId, startedAt, outcome);
		return {
			ok: false,
			code: outcome.code,
			...(outcome.detail === undefined ? {} : { detail: outcome.detail })
		};
	};

	if (!deps.config) return fail({ code: 'app_misconfigured' });
	const client = createGithubClient({ fetch: deps.fetch, config: deps.config, now: deps.now });

	let token: string;
	try {
		token = await client.installationToken(current.installationId, current.repoId);
	} catch (error) {
		return fail(failureFrom(error, 'token'));
	}

	try {
		const repo = await checkRepo(deps, client, token, current);
		const ctx: ReadContext = {
			deps,
			client,
			token,
			connection: current,
			repoFullName: repo.fullName,
			defaultBranch: repo.defaultBranch,
			background: options.background === true
		};
		if (mode.kind === 'full') {
			const { result, branch, commit } = await readFull(ctx);
			await finishSuccess(deps, connectionId, startedAt, { full: true, branch, commit });
			return { ok: true, saved: true, updatedSpecs: result.updatedSpecs, events: result.events };
		}
		// Autocurado (T104, R8): si quedó pendiente una lectura completa (una falla, un `timeout`
		// detectado al empezar o una reactivación), primero se lee la rama principal completa. Con más de
		// 150 specs no cabe en segundo plano: `limits_exceeded` y queda para «Volver a leer todo» (T125).
		if (current.needsFullRead) {
			const full = await readFull(ctx);
			await finishSuccess(
				deps,
				connectionId,
				startedAt,
				{ full: true, branch: full.branch, commit: full.commit },
				{ keepMarker: true }
			);
		}
		const outcome = await readPush(ctx, mode.push);
		if (!outcome.saved) {
			// Nada que guardar: solo se borra la marca de esta lectura.
			await clearOwnMarker(deps, connectionId, startedAt);
			return { ok: true, saved: false };
		}
		// Una lectura de push (aunque lea todos los specs de su rama) no es la lectura completa de la
		// rama principal: no borra `needs_full_read` (R11).
		await finishSuccess(deps, connectionId, startedAt, {
			full: false,
			branch: outcome.branch,
			commit: outcome.commit
		});
		return {
			ok: true,
			saved: true,
			updatedSpecs: outcome.result.updatedSpecs,
			events: outcome.result.events
		};
	} catch (error) {
		const outcome = failureFrom(error, 'read');
		if (outcome.code === 'internal_error') {
			// Solo el nombre del error: el mensaje de uno inesperado podría traer datos.
			console.error(
				'github: lectura con error inesperado',
				error instanceof Error ? error.name : typeof error
			);
		}
		return fail(outcome);
	}
}
