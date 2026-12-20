// Datos del reporte del cliente (spec 011, contracts/paginas.md): reemplaza a `project-view.ts`.
// Cada pestaña lee solo lo que necesita (`items_json` únicamente en Etapas). Los cálculos de
// porcentaje e historial vienen siempre de `@avances/core` (principio VI).
import {
	buildWeeks,
	dayState,
	dropCauses,
	parseStoredItems,
	percentOf,
	projectProgress,
	recentChanges,
	specProgress,
	stageDateNotice,
	stageProgress,
	type AvancesConfig,
	type DropCauses,
	type GroupProgress,
	type SpecStateLike,
	type SpecStatus,
	type StageDateNotice,
	type StateChange,
	type StoredEvent,
	type VisibleTask
} from '@avances/core';
import { and, asc, count, eq, gte } from 'drizzle-orm';
import { calendarDay } from '#lib/format.js';
import type { AuthUser } from './auth/types.js';
import type { Db } from './db/index.js';
import { events, projectMembers, projects, specStates } from './db/schema.js';
import { ensureHistory } from './history/backfill.js';
import { loadFirstDay, loadRecentDays, loadWeekEnds } from './history/load.js';
import { parseStoredConfig } from './ingest/plan.js';
import type { ProjectAccess } from './projects.js';

export interface ReportProjectMeta {
	slug: string;
	name: string;
	clientName: string;
	status: ProjectAccess['status'];
	closedAt: Date | null;
	/** Proyectos visibles para la persona: con más de uno sale "Tus proyectos". */
	projectCount: number;
}

export type ReportHeader =
	| { kind: 'empty'; project: ReportProjectMeta }
	| {
			kind: 'ready';
			project: ReportProjectMeta;
			progress: GroupProgress;
			lastUpdatedAt: Date | null;
	  };

export interface PartsBreakdown {
	done: number;
	inProgress: number;
	pending: number;
	total: number;
}

export type NextDateFact =
	| { kind: 'all_done' }
	| { kind: 'unscheduled' }
	| { kind: 'date'; stageName: string; date: string; overdue: boolean };

export type RecentFact =
	| { kind: 'none' }
	| { kind: 'unavailable' }
	| {
			kind: 'ready';
			since: string;
			partial: boolean;
			finished: number;
			unfinished: number;
			tasksMore: number;
			tasksFewer: number;
	  };

export interface PendingItemView {
	what: string;
	since: string;
}

export interface WorkingPartView {
	title: string;
	stageName: string;
	done: number;
	total: number;
	percent: number | null;
}

export type SummaryView =
	| { kind: 'empty'; header: Extract<ReportHeader, { kind: 'empty' }> }
	| {
			kind: 'ready';
			header: Extract<ReportHeader, { kind: 'ready' }>;
			parts: PartsBreakdown;
			nextDate: NextDateFact;
			recent: RecentFact;
			pending: PendingItemView[];
			working: WorkingPartView[];
	  };

export type StageStatus = 'done' | 'in_progress' | 'not_started';

export interface PartView {
	title: string;
	technical: boolean;
	status: SpecStatus;
	total: number;
	done: number;
	/** `null` cuando la parte no cuenta en el porcentaje (`not_started`, `defining`, `planned`). */
	percent: number | null;
	/** Lista de tareas desplegable; `null` si está oculta, no aplica o no se pidieron tareas. */
	tasks: VisibleTask[] | null;
}

export interface StageView {
	name: string;
	status: StageStatus;
	/** `true` cuando el proyecto tiene 12 partes o menos, o cuando la etapa está en marcha. */
	open: boolean;
	estimatedDate: string | null;
	/** Cambio de fecha estimada en los últimos 30 días (T70); `null` en etapas terminadas. */
	dateNotice: StageDateNotice | null;
	/** Fecha de cierre de la etapa si todas sus partes tienen `status_changed` válido a `done` (R6). */
	finishedAt: Date | null;
	progress: GroupProgress;
	parts: PartView[];
}

export type StagesView =
	| { kind: 'empty'; header: Extract<ReportHeader, { kind: 'empty' }> }
	| {
			kind: 'ready';
			header: Extract<ReportHeader, { kind: 'ready' }>;
			stages: StageView[];
			hasTechnicalParts: boolean;
	  };

export interface LoadStagesOptions {
	/** En `/imprimir` es `false`: ni siquiera consulta `items_json` en la base (FR-040, T152). */
	includeTasks?: boolean;
}

export interface HistoryWeekPoint {
	/** Lunes (`AAAA-MM-DD`) de la semana. */
	week: string;
	percent: number | null;
	done: number;
	total: number;
	/** Número (1, 2, …) cuando esta semana bajó en la serie visible; `null` si no bajó. */
	dropNumber: number | null;
}

export interface HistoryDropView {
	number: number;
	/** Lunes (`AAAA-MM-DD`) de la semana donde bajó. */
	week: string;
	fromPercent: number;
	toPercent: number;
	causes: DropCauses;
}

/** Cambio sin `partId` interno: solo títulos y números para mostrar al cliente. */
export type HistoryChangeItem =
	| { kind: 'added'; title: string; tasks: number | null }
	| { kind: 'removed'; title: string; tasks: number | null }
	| { kind: 'started'; title: string; tasks: number }
	| { kind: 'finished'; title: string; tasks: number | null }
	| { kind: 'reopened'; title: string }
	| { kind: 'stopped'; title: string }
	| { kind: 'more'; title: string; count: number }
	| { kind: 'fewer'; title: string; count: number }
	| { kind: 'undone'; title: string; count: number }
	| { kind: 'date'; stageName: string; from: string; to: string | null };

export interface HistoryChangeGroup {
	/** Lunes (`AAAA-MM-DD`) de la semana. */
	week: string;
	items: HistoryChangeItem[];
}

export type HistoryView =
	| { kind: 'empty'; header: Extract<ReportHeader, { kind: 'empty' }> }
	| { kind: 'unavailable'; header: Extract<ReportHeader, { kind: 'ready' }> }
	| {
			kind: 'short';
			header: Extract<ReportHeader, { kind: 'ready' }>;
			/** Primer día registrado (`AAAA-MM-DD`). */
			since: string;
	  }
	| {
			kind: 'ready';
			header: Extract<ReportHeader, { kind: 'ready' }>;
			weeks: HistoryWeekPoint[];
			totalWeeks: number;
			drops: HistoryDropView[];
			changeGroups: HistoryChangeGroup[];
			remainingChanges: number;
			showingAll: boolean;
	  };

export interface LoadHistoryOptions {
	/** `true` con `?todo=1` o en `/imprimir`: muestra todas las semanas y todos los cambios. */
	all?: boolean;
}

/** Ventana de avisos de fecha cambiada (T70): 30 × 24 horas desde la visita. */
const DATE_NOTICE_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
/** Proyectos con 12 partes o menos abren todas sus etapas en la pestaña Etapas. */
const AUTO_OPEN_ALL_MAX_PARTS = 12;
/** Semanas visibles en la gráfica por defecto (contracts/paginas.md). */
const DEFAULT_HISTORY_WEEKS = 13;
/** Cambios mínimos antes de cortar semanas completas en el historial (contracts/paginas.md). */
const DEFAULT_VISIBLE_CHANGES_MIN = 10;

interface BaseStateRow {
	specId: string;
	status: SpecStatus;
	total: number;
	done: number;
	updatedAt: Date;
}

export interface ReadyReportContext {
	header: Extract<ReportHeader, { kind: 'ready' }>;
	config: AvancesConfig;
	states: BaseStateRow[];
	statesById: Map<string, SpecStateLike>;
}

type LoadedBase =
	| { kind: 'empty'; header: Extract<ReportHeader, { kind: 'empty' }> }
	| ({ kind: 'ready' } & ReadyReportContext);

/** La fecha más reciente. "Última actualización" del reporte y de la administración salen de aquí. */
export function latestDate(dates: (Date | null)[]): Date | null {
	return dates.reduce<Date | null>(
		(max, date) => (date && (!max || date > max) ? date : max),
		null
	);
}

/**
 * Lee solo la configuración del proyecto, los conteos de `spec_states` (sin `items_json`) y el
 * número de proyectos accesibles en un solo `db.batch()`.
 */
export async function loadReportBase(
	db: Db,
	project: ProjectAccess,
	user: AuthUser
): Promise<LoadedBase> {
	const [[stored], states, [accessible]] = await db.batch([
		db
			.select({ configJson: projects.configJson, configReceivedAt: projects.configReceivedAt })
			.from(projects)
			.where(eq(projects.id, project.id)),
		// Sin `items_json`: el encabezado, Resumen e Historial nunca leen texto de tareas.
		db
			.select({
				specId: specStates.specId,
				status: specStates.status,
				total: specStates.tasksTotal,
				done: specStates.tasksDone,
				updatedAt: specStates.updatedAt
			})
			.from(specStates)
			.where(eq(specStates.projectId, project.id)),
		user.isAdmin
			? db.select({ n: count() }).from(projects)
			: db.select({ n: count() }).from(projectMembers).where(eq(projectMembers.userId, user.id))
	]);

	const meta: ReportProjectMeta = {
		slug: project.slug,
		name: project.name,
		clientName: project.clientName,
		status: project.status,
		closedAt: project.closedAt,
		projectCount: accessible?.n ?? 0
	};

	const config = parseStoredConfig(stored?.configJson ?? null);
	if (!config) {
		return { kind: 'empty', header: { kind: 'empty', project: meta } };
	}

	const statesById = new Map<string, SpecStateLike>(
		states.map((s) => [s.specId, { status: s.status, total: s.total, done: s.done }])
	);
	const progress = projectProgress(config, statesById);
	const lastUpdatedAt = latestDate([
		stored?.configReceivedAt ?? null,
		...states.map((s) => s.updatedAt)
	]);

	return {
		kind: 'ready',
		header: {
			kind: 'ready',
			project: meta,
			progress,
			lastUpdatedAt
		},
		config,
		states,
		statesById
	};
}

/** Encabezado común de las cuatro rutas de `/p/[slug]`. */
export async function loadReportHeader(
	db: Db,
	project: ProjectAccess,
	user: AuthUser
): Promise<ReportHeader> {
	const base = await loadReportBase(db, project, user);
	return base.header;
}

function computePartsBreakdown(
	config: AvancesConfig,
	statesById: ReadonlyMap<string, SpecStateLike>
): PartsBreakdown {
	let done = 0;
	let inProgress = 0;
	let pending = 0;
	for (const etapa of config.etapas) {
		for (const spec of etapa.specs) {
			const status = specProgress(statesById.get(spec.id)).status;
			if (status === 'done') done += 1;
			else if (status === 'in_progress') inProgress += 1;
			else pending += 1;
		}
	}
	return { done, inProgress, pending, total: done + inProgress + pending };
}

function computeNextDate(
	config: AvancesConfig,
	statesById: ReadonlyMap<string, SpecStateLike>,
	today: string
): NextDateFact {
	const unfinishedStages = config.etapas.filter((etapa) =>
		etapa.specs.some((spec) => specProgress(statesById.get(spec.id)).status !== 'done')
	);
	if (unfinishedStages.length === 0) return { kind: 'all_done' };

	let earliest: { stageName: string; date: string } | null = null;
	for (const etapa of unfinishedStages) {
		if (!etapa.fecha_estimada) continue;
		if (!earliest || etapa.fecha_estimada < earliest.date) {
			earliest = { stageName: etapa.nombre, date: etapa.fecha_estimada };
		}
	}
	if (!earliest) return { kind: 'unscheduled' };
	return {
		kind: 'date',
		stageName: earliest.stageName,
		date: earliest.date,
		overdue: earliest.date < today
	};
}

function computeWorkingParts(
	config: AvancesConfig,
	statesById: ReadonlyMap<string, SpecStateLike>
): WorkingPartView[] {
	const working: WorkingPartView[] = [];
	for (const etapa of config.etapas) {
		for (const spec of etapa.specs) {
			const state = statesById.get(spec.id);
			if (state?.status === 'in_progress') {
				working.push({
					title: spec.titulo,
					stageName: etapa.nombre,
					done: state.done,
					total: state.total,
					percent: percentOf(state.done, state.total)
				});
			}
		}
	}
	return working;
}

/** Carga la pestaña Resumen (`/p/[slug]`, contracts/paginas.md). Nunca lee `items_json`. */
export async function loadSummary(
	db: Db,
	project: ProjectAccess,
	user: AuthUser,
	now: Date
): Promise<SummaryView> {
	const base = await loadReportBase(db, project, user);
	if (base.kind === 'empty') {
		return { kind: 'empty', header: base.header };
	}

	const { header, config, statesById } = base;
	const today = calendarDay(now);
	const parts = computePartsBreakdown(config, statesById);
	const nextDate = computeNextDate(config, statesById, today);
	const pending = config.pendientes_cliente.map(({ que, desde }) => ({ what: que, since: desde }));
	const working = computeWorkingParts(config, statesById);

	let recent: RecentFact;
	const historyOk = await ensureHistory(db, project.id, now);
	if (!historyOk) {
		recent = { kind: 'unavailable' };
	} else {
		const days = await loadRecentDays(db, project.id, today);
		const liveState = dayState(config, statesById);
		const result = recentChanges({ days, current: { day: today, state: liveState } });
		recent = result
			? {
					kind: 'ready',
					since: result.since,
					partial: result.partial,
					finished: result.changes.finished,
					unfinished: result.changes.unfinished,
					tasksMore: result.changes.tasksMore,
					tasksFewer: result.changes.tasksFewer
				}
			: { kind: 'none' };
	}

	return {
		kind: 'ready',
		header,
		parts,
		nextDate,
		recent,
		pending,
		working
	};
}

/**
 * Las dos barreras de privacidad de 006 (principio III, FR-012):
 * 1) Manda la config vigente (`detail === true`, que ya excluye `tecnico: true`).
 * 2) Solo en partes `in_progress` o `done`.
 */
function visibleTasks(
	detail: boolean,
	status: SpecStatus,
	itemsJson: string | null
): VisibleTask[] | null {
	if (!detail || (status !== 'in_progress' && status !== 'done')) return null;
	const tasks = parseStoredItems(itemsJson);
	return tasks?.length ? tasks : null;
}

interface StatusDoneRecord {
	from: string | null;
	createdAt: Date;
}

function parseStatusChangedDetail(detailJson: string): { from: string | null; to: string | null } {
	try {
		const parsed: unknown = JSON.parse(detailJson);
		if (typeof parsed !== 'object' || parsed === null) return { from: null, to: null };
		const record = parsed as Record<string, unknown>;
		return {
			from: typeof record.from === 'string' ? record.from : null,
			to: typeof record.to === 'string' ? record.to : null
		};
	} catch {
		return { from: null, to: null };
	}
}

/**
 * Último evento `status_changed` a `done` por parte (research R6, T157).
 * Si la etapa está terminada y todas sus partes pasaron a `done` desde un estado distinto a
 * `not_started`, devuelve la fecha más reciente; si falta alguno o llegó ya terminado, `null`.
 */
function computeStageFinishedAt(
	specIds: readonly string[],
	lastDoneBySpec: ReadonlyMap<string, StatusDoneRecord>
): Date | null {
	let latest: Date | null = null;
	for (const specId of specIds) {
		const record = lastDoneBySpec.get(specId);
		if (!record || record.from === 'not_started') return null;
		if (!latest || record.createdAt > latest) latest = record.createdAt;
	}
	return latest;
}

function computeStageStatus(statuses: readonly SpecStatus[]): StageStatus {
	if (statuses.every((s) => s === 'done')) return 'done';
	if (statuses.some((s) => s === 'in_progress' || s === 'done')) return 'in_progress';
	return 'not_started';
}

/**
 * Carga la pestaña Etapas (`/p/[slug]/etapas`, contracts/paginas.md).
 * Único lugar del reporte que consulta `items_json` (y solo cuando `includeTasks` es `true`).
 */
export async function loadStages(
	db: Db,
	project: ProjectAccess,
	user: AuthUser,
	now: Date,
	{ includeTasks = true }: LoadStagesOptions = {}
): Promise<StagesView> {
	const dateSince = new Date(now.getTime() - DATE_NOTICE_WINDOW_MS);

	const [[stored], rawStates, [accessible], dateEvents, statusEvents] = await db.batch([
		db
			.select({ configJson: projects.configJson, configReceivedAt: projects.configReceivedAt })
			.from(projects)
			.where(eq(projects.id, project.id)),
		includeTasks
			? db
					.select({
						specId: specStates.specId,
						status: specStates.status,
						total: specStates.tasksTotal,
						done: specStates.tasksDone,
						updatedAt: specStates.updatedAt,
						itemsJson: specStates.itemsJson
					})
					.from(specStates)
					.where(eq(specStates.projectId, project.id))
			: db
					.select({
						specId: specStates.specId,
						status: specStates.status,
						total: specStates.tasksTotal,
						done: specStates.tasksDone,
						updatedAt: specStates.updatedAt
					})
					.from(specStates)
					.where(eq(specStates.projectId, project.id)),
		user.isAdmin
			? db.select({ n: count() }).from(projects)
			: db.select({ n: count() }).from(projectMembers).where(eq(projectMembers.userId, user.id)),
		db
			.select({
				type: events.type,
				specId: events.specId,
				stageName: events.stageName,
				detailJson: events.detailJson,
				createdAt: events.createdAt
			})
			.from(events)
			.where(
				and(
					eq(events.projectId, project.id),
					eq(events.type, 'date_changed'),
					gte(events.createdAt, dateSince)
				)
			)
			.orderBy(asc(events.createdAt), asc(events.id)),
		db
			.select({
				specId: events.specId,
				detailJson: events.detailJson,
				createdAt: events.createdAt
			})
			.from(events)
			.where(and(eq(events.projectId, project.id), eq(events.type, 'status_changed')))
			.orderBy(asc(events.createdAt), asc(events.id))
	]);

	const meta: ReportProjectMeta = {
		slug: project.slug,
		name: project.name,
		clientName: project.clientName,
		status: project.status,
		closedAt: project.closedAt,
		projectCount: accessible?.n ?? 0
	};

	const config = parseStoredConfig(stored?.configJson ?? null);
	if (!config) {
		return { kind: 'empty', header: { kind: 'empty', project: meta } };
	}

	const statesById = new Map<string, SpecStateLike>(
		rawStates.map((s) => [s.specId, { status: s.status, total: s.total, done: s.done }])
	);
	const itemsById = new Map<string, string | null>(
		rawStates.map((s) => [
			s.specId,
			'itemsJson' in s && typeof s.itemsJson === 'string' ? s.itemsJson : null
		])
	);
	const progress = projectProgress(config, statesById);
	const lastUpdatedAt = latestDate([
		stored?.configReceivedAt ?? null,
		...rawStates.map((s) => s.updatedAt)
	]);

	const recentDateEvents: StoredEvent[] = dateEvents.filter(
		(event): event is StoredEvent => event.type === 'date_changed'
	);

	const lastDoneBySpec = new Map<string, StatusDoneRecord>();
	for (const event of statusEvents) {
		if (!event.specId) continue;
		const { from, to } = parseStatusChangedDetail(event.detailJson);
		if (to === 'done') {
			lastDoneBySpec.set(event.specId, { from, createdAt: event.createdAt });
		}
	}

	const totalParts = config.etapas.reduce((sum, etapa) => sum + etapa.specs.length, 0);
	const openAll = totalParts <= AUTO_OPEN_ALL_MAX_PARTS;
	let hasTechnicalParts = false;

	const stages: StageView[] = config.etapas.map((etapa) => {
		const parts: PartView[] = etapa.specs.map((spec) => {
			if (spec.tecnico) hasTechnicalParts = true;
			const state = statesById.get(spec.id);
			const { status, total, done, percent } = specProgress(state);
			const counts = status === 'in_progress' || status === 'done';
			return {
				title: spec.titulo,
				technical: spec.tecnico,
				status,
				total: counts ? total : 0,
				done: counts ? done : 0,
				percent: counts ? percent : null,
				tasks: includeTasks
					? visibleTasks(spec.detalle, status, itemsById.get(spec.id) ?? null)
					: null
			};
		});

		const status = computeStageStatus(parts.map((part) => part.status));
		const estimatedDate = etapa.fecha_estimada ?? null;
		return {
			name: etapa.nombre,
			status,
			open: openAll || status === 'in_progress',
			estimatedDate,
			dateNotice:
				status === 'done' ? null : stageDateNotice(recentDateEvents, etapa.nombre, estimatedDate),
			finishedAt:
				status === 'done'
					? computeStageFinishedAt(
							etapa.specs.map((s) => s.id),
							lastDoneBySpec
						)
					: null,
			progress: stageProgress(etapa, statesById),
			parts
		};
	});

	return {
		kind: 'ready',
		header: {
			kind: 'ready',
			project: meta,
			progress,
			lastUpdatedAt
		},
		stages,
		hasTechnicalParts
	};
}

function toHistoryChangeItem(change: StateChange): HistoryChangeItem {
	switch (change.kind) {
		case 'added':
			return { kind: 'added', title: change.title, tasks: change.tasks };
		case 'removed':
			return { kind: 'removed', title: change.title, tasks: change.tasks };
		case 'started':
			return { kind: 'started', title: change.title, tasks: change.tasks };
		case 'finished':
			return { kind: 'finished', title: change.title, tasks: change.tasks };
		case 'reopened':
			return { kind: 'reopened', title: change.title };
		case 'stopped':
			return { kind: 'stopped', title: change.title };
		case 'more':
			return { kind: 'more', title: change.title, count: change.count };
		case 'fewer':
			return { kind: 'fewer', title: change.title, count: change.count };
		case 'undone':
			return { kind: 'undone', title: change.title, count: change.count };
		case 'date':
			return { kind: 'date', stageName: change.stageName, from: change.from, to: change.to };
	}
}

/**
 * Carga la pestaña Historial (`/p/[slug]/historial`, contracts/paginas.md y contracts/historial.md).
 * Nunca lee `items_json`. Por defecto muestra 13 semanas y semanas completas hasta juntar al menos
 * 10 cambios; con `all: true` (`?todo=1` o `/imprimir`) muestra todo.
 */
export async function loadHistory(
	db: Db,
	project: ProjectAccess,
	user: AuthUser,
	now: Date,
	{ all = false }: LoadHistoryOptions = {}
): Promise<HistoryView> {
	const base = await loadReportBase(db, project, user);
	if (base.kind === 'empty') {
		return { kind: 'empty', header: base.header };
	}

	const { header, config, statesById } = base;
	const historyOk = await ensureHistory(db, project.id, now);
	if (!historyOk) {
		return { kind: 'unavailable', header };
	}

	const today = calendarDay(now);
	const days = await loadWeekEnds(db, project.id);

	let endDay = today;
	if (project.status === 'finished' && project.closedAt) {
		const closedDay = calendarDay(project.closedAt);
		const lastStoredDay = days.at(-1)?.day ?? closedDay;
		endDay = lastStoredDay > closedDay ? lastStoredDay : closedDay;
	}

	const liveState = dayState(config, statesById);
	const allWeeks = buildWeeks({
		days,
		current: { day: today, state: liveState },
		endDay
	});

	if (allWeeks.length < 2) {
		const since =
			(await loadFirstDay(db, project.id)) ??
			(header.lastUpdatedAt ? calendarDay(header.lastUpdatedAt) : today);
		return { kind: 'short', header, since };
	}

	const visibleSource = all ? allWeeks : allWeeks.slice(-DEFAULT_HISTORY_WEEKS);
	const drops: HistoryDropView[] = [];
	const weeks: HistoryWeekPoint[] = [];

	for (let i = 0; i < visibleSource.length; i += 1) {
		const w = visibleSource[i];
		const prev = i > 0 ? visibleSource[i - 1] : undefined;
		let dropNumber: number | null = null;

		if (w.dropped && prev && prev.progress.percent !== null && w.progress.percent !== null) {
			dropNumber = drops.length + 1;
			drops.push({
				number: dropNumber,
				week: w.week,
				fromPercent: prev.progress.percent,
				toPercent: w.progress.percent,
				causes: dropCauses(w)
			});
		}

		weeks.push({
			week: w.week,
			percent: w.progress.percent,
			done: w.progress.done,
			total: w.progress.total,
			dropNumber
		});
	}

	const allChangeGroups: HistoryChangeGroup[] = [];
	for (let i = allWeeks.length - 1; i >= 1; i -= 1) {
		const w = allWeeks[i];
		if (!w.changes || w.changes.items.length === 0) continue;
		allChangeGroups.push({
			week: w.week,
			items: w.changes.items.map(toHistoryChangeItem)
		});
	}

	let changeGroups: HistoryChangeGroup[];
	let remainingChanges = 0;
	if (all) {
		changeGroups = allChangeGroups;
	} else {
		changeGroups = [];
		let shownCount = 0;
		for (const group of allChangeGroups) {
			if (shownCount < DEFAULT_VISIBLE_CHANGES_MIN) {
				changeGroups.push(group);
				shownCount += group.items.length;
			} else {
				remainingChanges += group.items.length;
			}
		}
	}

	return {
		kind: 'ready',
		header,
		weeks,
		totalWeeks: allWeeks.length,
		drops,
		changeGroups,
		remainingChanges,
		showingAll: all
	};
}
