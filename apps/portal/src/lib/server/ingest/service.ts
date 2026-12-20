// Servicio de `POST /api/ingest` (§5.1, contracts/ingest-api.md). Sigue el orden de comprobaciones de
// T45; ninguna escribe. Después `applyIngest` lee los estados previos, calcula todo (`plan.ts`) y
// escribe con un solo `db.batch()`, que D1 ejecuta de forma atómica (T21). `applyIngest` es también el
// guardado de la App de GitHub (spec 009, R1). Cualquier excepción → `500 internal_error`.
import {
	formatIssues,
	ingestPayloadSchema,
	isSchemaVersionIssue,
	newId,
	SCHEMA_VERSION_MESSAGE,
	type IngestPayload
} from '@avances/core';
import { and, eq, inArray } from 'drizzle-orm';
import { describeError } from '#lib/server/auth/index.js';
import type { Db } from '#lib/server/db/index.js';
import { ingestTokens, projects, snapshots, specStates, events } from '#lib/server/db/schema.js';
import { recordProjectDay } from '#lib/server/history/record.js';
import { authenticate } from './auth.js';
import { declaredLengthTooLarge, readBodyLimited } from './body.js';
import { errorResponse, jsonResponse } from './errors.js';
import {
	checkIngest,
	planIngest,
	type IngestSource,
	type IngestTarget,
	type PrevSpecState
} from './plan.js';

export type { IngestSource, IngestTarget } from './plan.js';

/** Lo que usa del binding `INGEST_RATE_LIMITER` (§9). */
export interface RateLimiter {
	limit(options: { key: string }): Promise<{ success: boolean }>;
}

export type RecordDayFn = (db: Db, projectId: string, now: Date) => Promise<void>;

export interface IngestDeps {
	db: Db;
	rateLimiter: RateLimiter;
	request: Request;
	/** Hora de recepción (epoch ms): la que cuenta para el portal, no `sentAt`. */
	now: number;
	/** Registro diario del historial (por defecto `recordProjectDay`); inyectable en pruebas. */
	recordDay?: RecordDayFn;
}

export async function handleIngest(deps: IngestDeps): Promise<Response> {
	try {
		return await ingest(deps);
	} catch (error) {
		console.error('ingest: error interno', describeError(error));
		return errorResponse('internal_error');
	}
}

async function ingest({ db, rateLimiter, request, now, recordDay }: IngestDeps): Promise<Response> {
	// 1. Tamaño declarado, sin leer el cuerpo ni consultar D1.
	if (declaredLengthTooLarge(request)) return errorResponse('payload_too_large');

	// 2. Token.
	const auth = await authenticate(db, request);
	if (!auth) return errorResponse('unauthorized');

	// 3. Límite de envíos por token.
	const { success } = await rateLimiter.limit({ key: auth.tokenId });
	if (!success) return errorResponse('rate_limited');

	// 4. Cuerpo con tope de 1 MB por bytes leídos.
	const body = await readBodyLimited(request);
	if (!body.ok) return errorResponse('payload_too_large');

	// 5. JSON y esquema (incluidos los límites de T45 y schemaVersion).
	let raw: unknown;
	try {
		raw = JSON.parse(body.text);
	} catch {
		return errorResponse('invalid_payload', {
			detail: [{ path: '', message: 'el cuerpo no es JSON válido' }]
		});
	}
	const parsed = ingestPayloadSchema.safeParse(raw);
	if (!parsed.success) {
		const issues = parsed.error.issues;
		return errorResponse('invalid_payload', {
			detail: formatIssues(issues),
			...(isSchemaVersionIssue(issues) ? { message: SCHEMA_VERSION_MESSAGE } : {})
		});
	}
	const payload = parsed.data;

	// 6 a 9 y guardado: el mismo camino que usa la App de GitHub (spec 009, R1).
	const result = await applyIngest(
		{ db, now, recordDay },
		auth,
		{ kind: 'token', tokenId: auth.tokenId },
		payload
	);
	if (!result.ok) {
		return result.code === 'unknown_spec'
			? errorResponse('unknown_spec', { detail: result.detail })
			: errorResponse(result.code);
	}
	const { snapshotId, updatedSpecs, events: eventCount } = result;
	return jsonResponse({ snapshotId, updatedSpecs, events: eventCount }, 200);
}

/**
 * D1 admite a lo más 100 parámetros por consulta (T130). Un insert de `events` lleva 8 por fila y la
 * lectura de `spec_states` uno por spec más el proyecto: las dos se parten en trozos.
 */
const D1_MAX_PARAMS = 100;
const EVENT_COLUMNS = 8;
const EVENTS_PER_INSERT = Math.floor(D1_MAX_PARAMS / EVENT_COLUMNS);
const SPEC_IDS_PER_SELECT = D1_MAX_PARAMS - 1;

function chunk<T>(items: readonly T[], size: number): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
	return out;
}

export interface ApplyDeps {
	db: Db;
	/** Hora de recepción (epoch ms). */
	now: number;
	newId?: () => string;
	/** Registro diario del historial (por defecto `recordProjectDay`); inyectable en pruebas. */
	recordDay?: RecordDayFn;
}

export type ApplyResult =
	| { ok: true; snapshotId: string; updatedSpecs: string[]; events: number }
	| { ok: false; code: 'project_mismatch' | 'missing_config' }
	| { ok: false; code: 'unknown_spec'; detail: { specs: string[] } };

/**
 * Pasos 6 a 9 de §5.1, lectura de `spec_states`, `planIngest` y un solo `db.batch()` atómico (T21).
 * Es el único camino de guardado: lo usan `/api/ingest` (origen `token`) y la App de GitHub (origen
 * `github`, que no toca `ingest_tokens`). El payload ya cumple `ingestPayloadSchema`.
 */
export async function applyIngest(
	deps: ApplyDeps,
	target: IngestTarget,
	source: IngestSource,
	payload: IngestPayload
): Promise<ApplyResult> {
	const { db, now } = deps;
	const check = checkIngest(target, payload);
	if (!check.ok) return check;

	// Lectura de los estados previos de los specs del envío.
	const prevStates = new Map<string, PrevSpecState>();
	for (const ids of chunk(
		payload.specs.map((s) => s.id),
		SPEC_IDS_PER_SELECT
	)) {
		const rows = await db
			.select({
				specId: specStates.specId,
				status: specStates.status,
				total: specStates.tasksTotal
			})
			.from(specStates)
			.where(and(eq(specStates.projectId, target.projectId), inArray(specStates.specId, ids)));
		for (const row of rows) prevStates.set(row.specId, { status: row.status, total: row.total });
	}

	const plan = planIngest({
		auth: target,
		source,
		payload,
		effectiveConfig: check.effectiveConfig,
		storedConfig: check.storedConfig,
		prevStates,
		now: new Date(now),
		newId: deps.newId ?? newId
	});

	// Escritura atómica: el snapshot primero (las demás filas lo referencian).
	const statements = [
		db.insert(snapshots).values(plan.snapshot),
		...(plan.project
			? [db.update(projects).set(plan.project).where(eq(projects.id, target.projectId))]
			: []),
		...plan.specStates.map((row) =>
			db
				.insert(specStates)
				.values(row)
				.onConflictDoUpdate({
					target: [specStates.projectId, specStates.specId],
					set: {
						status: row.status,
						tasksTotal: row.tasksTotal,
						tasksDone: row.tasksDone,
						itemsJson: row.itemsJson,
						hasSpec: row.hasSpec,
						hasPlan: row.hasPlan,
						hasTasks: row.hasTasks,
						branch: row.branch,
						commit: row.commit,
						snapshotId: row.snapshotId,
						updatedAt: row.updatedAt
					}
				})
		),
		...chunk(plan.events, EVENTS_PER_INSERT).map((rows) => db.insert(events).values(rows)),
		// Solo el camino con token actualiza su `last_used_at` (spec 009).
		...(source.kind === 'token' && plan.tokenLastUsedAt
			? [
					db
						.update(ingestTokens)
						.set({ lastUsedAt: plan.tokenLastUsedAt })
						.where(eq(ingestTokens.id, source.tokenId))
				]
			: [])
	] as const;
	await db.batch(statements);

	// Registro diario del historial (spec 011, R2, T154): corre después del batch y nunca cambia ni
	// hace fallar la respuesta de ingesta (FR-038).
	try {
		await (deps.recordDay ?? recordProjectDay)(db, target.projectId, new Date(now));
	} catch (error) {
		console.error('history: no se pudo registrar el día del proyecto', describeError(error));
	}

	return { ok: true, ...plan.response };
}
