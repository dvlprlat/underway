// Avisos: por qué un proyecto activo pide atención (spec 012, contracts/avisos.md, T170). Reglas puras
// sobre `ProjectFacts`; no guardan nada.
import { calendarDay, calendarDaysSince } from '#lib/format.js';
import type { ProjectFacts } from './facts.js';

/** En orden de importancia. */
export const NOTICE_KINDS = [
	'no_access',
	'read_failed',
	'no_source',
	'no_progress',
	'no_people',
	'not_entered'
] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

export interface Notice {
	kind: NoticeKind;
	/** Desde cuándo: entre proyectos con el mismo motivo va primero el que lleva más tiempo. */
	since: Date;
}

/** Días de calendario desde la primera invitación para avisar que nadie ha entrado. */
export const NOT_ENTERED_AFTER_DAYS = 3;

/** Hay de dónde llegue el avance: un repo conectado o al menos una llave vigente. */
export function hasSource(facts: Pick<ProjectFacts, 'connection' | 'activeKeys'>): boolean {
	return facts.connection !== null || facts.activeKeys.count > 0;
}

function repoNotice({ connection }: ProjectFacts): Notice | null {
	if (!connection) return null;
	if (connection.status === 'no_access') {
		return { kind: 'no_access', since: connection.lastErrorAt ?? connection.connectedAt };
	}
	return connection.error ? { kind: 'read_failed', since: connection.error.at } : null;
}

/** Los avisos de un proyecto, del más importante al menos; ninguno si está terminado. */
export function projectNotices(facts: ProjectFacts, now: Date): Notice[] {
	if (facts.status === 'finished') return [];
	const notices: Notice[] = [];
	const { connection, activeKeys, people, createdAt } = facts;

	const repo = repoNotice(facts);
	if (repo) notices.push(repo);

	if (!hasSource(facts)) {
		notices.push({ kind: 'no_source', since: createdAt });
	} else if (facts.progress === null && !repo) {
		const [since] = [connection?.connectedAt, activeKeys.firstCreatedAt]
			.filter((date): date is Date => date instanceof Date)
			.sort((a, b) => a.getTime() - b.getTime());
		notices.push({ kind: 'no_progress', since: since ?? createdAt });
	}

	if (people.total === 0) {
		notices.push({ kind: 'no_people', since: createdAt });
	} else if (
		people.clients > 0 &&
		people.entered === 0 &&
		people.firstInvitedAt &&
		calendarDaysSince(calendarDay(people.firstInvitedAt), now) >= NOT_ENTERED_AFTER_DAYS
	) {
		notices.push({ kind: 'not_entered', since: people.firstInvitedAt });
	}

	return notices;
}

export interface NeedsAttention {
	facts: ProjectFacts;
	/** El primero es el más importante. */
	notices: [Notice, ...Notice[]];
}

export interface ProjectGroups {
	attention: NeedsAttention[];
	upToDate: ProjectFacts[];
	finished: ProjectFacts[];
}

const byName = (a: ProjectFacts, b: ProjectFacts) =>
	a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }) || a.slug.localeCompare(b.slug);

/** Más reciente primero; sin fecha, al final. */
const recentFirst = (a: Date | null, b: Date | null) => (b?.getTime() ?? 0) - (a?.getTime() ?? 0);

/** Los tres grupos del inicio, cada uno en su orden. */
export function groupProjects(projects: readonly ProjectFacts[], now: Date): ProjectGroups {
	const groups: ProjectGroups = { attention: [], upToDate: [], finished: [] };
	for (const facts of projects) {
		const [first, ...rest] = projectNotices(facts, now);
		if (facts.status === 'finished') groups.finished.push(facts);
		else if (first) groups.attention.push({ facts, notices: [first, ...rest] });
		else groups.upToDate.push(facts);
	}
	const rank = ({ notices }: NeedsAttention) => NOTICE_KINDS.indexOf(notices[0].kind);
	groups.attention.sort(
		(a, b) =>
			rank(a) - rank(b) ||
			a.notices[0].since.getTime() - b.notices[0].since.getTime() ||
			byName(a.facts, b.facts)
	);
	groups.upToDate.sort((a, b) => recentFirst(a.lastUpdatedAt, b.lastUpdatedAt) || byName(a, b));
	groups.finished.sort((a, b) => recentFirst(a.closedAt, b.closedAt) || byName(a, b));
	return groups;
}
