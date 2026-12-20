// Cálculo puro de la ingesta (§5.1, data-model.md §4 y §5): sin base de datos. `checkIngest` hace las
// comprobaciones 6 a 9 del contrato; `planIngest` arma todas las filas que `service.ts` escribe con un
// solo `db.batch()` (T21).
import {
	avancesConfigSchema,
	cleanPhase,
	cleanTaskText,
	deriveSpecStatus,
	diffSpec,
	diffStageDates,
	projectStatusChange,
	specEntries,
	type AvancesConfig,
	type EventDraft,
	type IngestPayload,
	type PayloadSpec,
	type SpecStatus
} from '@avances/core';
import type { events, snapshots, specStates } from '#lib/server/db/schema.js';

/** Proyecto destino de un envío, venga del token o de una conexión de GitHub (spec 009, R1). */
export interface IngestTarget {
	projectId: string;
	projectSlug: string;
	/** `projects.config_json`: última config recibida, o `null`. */
	configJson: string | null;
}

/** Camino por el que llegó el envío: decide `snapshots.source` y si se toca `ingest_tokens`. */
export type IngestSource =
	{ kind: 'token'; tokenId: string } | { kind: 'github'; connectionId: string };

/** Config guardada en `projects.config_json`, o `null` si no hay o no es válida. */
export function parseStoredConfig(configJson: string | null): AvancesConfig | null {
	if (!configJson) return null;
	try {
		const result = avancesConfigSchema.safeParse(JSON.parse(configJson));
		return result.success ? result.data : null;
	} catch {
		return null;
	}
}

export type IngestCheck =
	| { ok: true; effectiveConfig: AvancesConfig; storedConfig: AvancesConfig | null }
	| { ok: false; code: 'project_mismatch' | 'missing_config' }
	| { ok: false; code: 'unknown_spec'; detail: { specs: string[] } };

/** Comprobaciones 6 a 9 de contracts/ingest-api.md, en ese orden. */
export function checkIngest(auth: IngestTarget, payload: IngestPayload): IngestCheck {
	if (payload.project !== auth.projectSlug) return { ok: false, code: 'project_mismatch' };
	const storedConfig = parseStoredConfig(auth.configJson);
	// Config efectiva (FR-023): la del envío si viene; si no, la guardada.
	const effectiveConfig = payload.config ?? storedConfig;
	if (!effectiveConfig) return { ok: false, code: 'missing_config' };
	if (effectiveConfig.proyecto !== auth.projectSlug) return { ok: false, code: 'project_mismatch' };
	const entries = specEntries(effectiveConfig);
	const unknown = payload.specs.map((s) => s.id).filter((id) => !entries.has(id));
	if (unknown.length > 0) return { ok: false, code: 'unknown_spec', detail: { specs: unknown } };
	return { ok: true, effectiveConfig, storedConfig };
}

/** Lo que importa de la fila guardada de `spec_states` para el diff. */
export interface PrevSpecState {
	status: SpecStatus;
	total: number;
}

export interface PlanInput {
	auth: IngestTarget;
	/** Por defecto, token (el camino de `/api/ingest`). */
	source?: IngestSource;
	payload: IngestPayload;
	effectiveConfig: AvancesConfig;
	storedConfig: AvancesConfig | null;
	prevStates: ReadonlyMap<string, PrevSpecState>;
	now: Date;
	newId: () => string;
}

export interface ProjectUpdate {
	configJson: string;
	configReceivedAt: Date;
	status?: 'active' | 'finished';
	closedAt?: Date | null;
}

export interface IngestPlan {
	snapshot: typeof snapshots.$inferInsert;
	project: ProjectUpdate | null;
	specStates: (typeof specStates.$inferInsert)[];
	events: (typeof events.$inferInsert)[];
	/** Nuevo `ingest_tokens.last_used_at`; `null` si el envío no llegó con token (spec 009). */
	tokenLastUsedAt: Date | null;
	response: { snapshotId: string; updatedSpecs: string[]; events: number };
}

/**
 * Saneado (research R11, principio III): quita `items` de los specs que no muestran detalle según la
 * config efectiva, y vuelve a limpiar cada texto y fase (FR-025). Es lo que se guarda en el historial.
 */
export function sanitizePayload(payload: IngestPayload, config: AvancesConfig): IngestPayload {
	const entries = specEntries(config);
	const specs = payload.specs.map((spec): PayloadSpec => {
		const { items, ...rest } = spec;
		if (!items || !entries.get(spec.id)?.detalle) return rest;
		return {
			...rest,
			items: items.map((item) => ({
				text: cleanTaskText(item.text),
				done: item.done,
				phase: item.phase === null ? null : cleanPhase(item.phase)
			}))
		};
	});
	return { ...payload, specs };
}

export function planIngest(input: PlanInput): IngestPlan {
	const { auth, effectiveConfig, storedConfig, prevStates, now } = input;
	const source = input.source?.kind ?? 'token';
	const payload = sanitizePayload(input.payload, effectiveConfig);
	const snapshotId = input.newId();

	const drafts: EventDraft[] = [];
	const states = payload.specs.map((spec): typeof specStates.$inferInsert => {
		const status = deriveSpecStatus(spec.files, spec.tasks.total, spec.tasks.done);
		const prev = prevStates.get(spec.id);
		drafts.push(
			...diffSpec(prev ? { id: spec.id, ...prev } : null, {
				id: spec.id,
				status,
				total: spec.tasks.total
			})
		);
		return {
			projectId: auth.projectId,
			specId: spec.id,
			status,
			tasksTotal: spec.tasks.total,
			tasksDone: spec.tasks.done,
			itemsJson: spec.items ? JSON.stringify(spec.items) : null,
			hasSpec: spec.files.spec,
			hasPlan: spec.files.plan,
			hasTasks: spec.files.tasks,
			branch: payload.branch,
			commit: payload.commit,
			snapshotId,
			updatedAt: now
		};
	});

	let project: ProjectUpdate | null = null;
	if (payload.config) {
		drafts.push(...diffStageDates(storedConfig, payload.config));
		project = { configJson: JSON.stringify(payload.config), configReceivedAt: now };
		const change = projectStatusChange(storedConfig, payload.config);
		if (change === 'finish') Object.assign(project, { status: 'finished', closedAt: now });
		if (change === 'reopen') Object.assign(project, { status: 'active', closedAt: null });
	}

	const eventRows = drafts.map((draft): typeof events.$inferInsert => ({
		id: input.newId(),
		projectId: auth.projectId,
		specId: draft.specId,
		stageName: draft.stageName,
		type: draft.type,
		detailJson: JSON.stringify(draft.detail),
		snapshotId,
		createdAt: now
	}));

	return {
		snapshot: {
			id: snapshotId,
			projectId: auth.projectId,
			branch: payload.branch,
			commit: payload.commit,
			baseCommit: payload.baseCommit,
			receivedAt: now,
			payloadJson: JSON.stringify(payload),
			source
		},
		project,
		specStates: states,
		events: eventRows,
		tokenLastUsedAt: source === 'token' ? now : null,
		response: {
			snapshotId,
			updatedSpecs: payload.specs.map((s) => s.id),
			events: eventRows.length
		}
	};
}
