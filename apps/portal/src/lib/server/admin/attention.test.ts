// Avisos y orden de los grupos (spec 012, contracts/avisos.md "Casos obligatorios de prueba").
import { describe, expect, it } from 'vitest';
import { groupProjects, projectNotices, type NoticeKind } from './attention.js';
import type { ProjectConnection, ProjectFacts } from './facts.js';
import { currentStep, doneSteps } from './steps.js';

// Mediodía del 19 de diciembre en México (UTC−6).
const NOW = new Date('2026-12-19T12:00:00-06:00');
const CREATED = new Date('2026-12-01T12:00:00-06:00');
const at = (iso: string) => new Date(iso);

function connection(changes: Partial<ProjectConnection> = {}): ProjectConnection {
	return {
		repoFullName: 'org/repo',
		status: 'active',
		error: null,
		lastErrorAt: null,
		connectedAt: at('2026-12-02T12:00:00-06:00'),
		lastReadAt: null,
		...changes
	};
}

const failed = (when = '2026-12-10T12:00:00-06:00', code = 'config_missing') =>
	connection({ error: { code, detail: null, at: at(when) }, lastErrorAt: at(when) });

const lost = (lastErrorAt: Date | null = at('2026-12-11T12:00:00-06:00')) =>
	connection({ status: 'no_access', lastErrorAt });

const invited = (when: string, changes: Partial<ProjectFacts['people']> = {}) => ({
	total: 1,
	clients: 1,
	entered: 0,
	firstInvitedAt: at(when),
	...changes
});

/** Un proyecto al corriente: con repo, avance y un cliente que ya entró. */
function facts(changes: Partial<ProjectFacts> = {}): ProjectFacts {
	return {
		id: 'id',
		slug: 'demo',
		name: 'Demo',
		clientName: 'Café',
		status: 'active',
		closedAt: null,
		createdAt: CREATED,
		progress: { total: 10, done: 5, percent: 50, pendingSpecs: 0 },
		lastUpdatedAt: at('2026-12-18T12:00:00-06:00'),
		people: invited('2026-12-02T12:00:00-06:00', { entered: 1 }),
		activeKeys: { count: 0, firstCreatedAt: null },
		connection: connection(),
		...changes
	};
}

const NOBODY = { total: 0, clients: 0, entered: 0, firstInvitedAt: null };
const kinds = (project: ProjectFacts, now = NOW): NoticeKind[] =>
	projectNotices(project, now).map((notice) => notice.kind);

describe('projectNotices', () => {
	it('al corriente no pide nada', () => {
		expect(projectNotices(facts(), NOW)).toEqual([]);
	});

	it.each<[NoticeKind, Partial<ProjectFacts>, string]>([
		['no_access', { connection: lost() }, '2026-12-11T12:00:00-06:00'],
		['read_failed', { connection: failed() }, '2026-12-10T12:00:00-06:00'],
		['no_source', { connection: null }, CREATED.toISOString()],
		['no_progress', { progress: null }, '2026-12-02T12:00:00-06:00'],
		['no_people', { people: NOBODY }, CREATED.toISOString()],
		['not_entered', { people: invited('2026-12-05T09:00:00-06:00') }, '2026-12-05T09:00:00-06:00']
	])('solo %s', (kind, changes, since) => {
		expect(projectNotices(facts(changes), NOW)).toEqual([{ kind, since: at(since) }]);
	});

	it('sin acceso y sin fecha de error, cuenta desde que se conectó', () => {
		expect(projectNotices(facts({ connection: lost(null) }), NOW)).toEqual([
			{ kind: 'no_access', since: at('2026-12-02T12:00:00-06:00') }
		]);
	});

	it('sin acceso gana aunque haya un error de lectura guardado', () => {
		const stale = connection({
			status: 'no_access',
			error: { code: 'no_access', detail: null, at: NOW },
			lastErrorAt: NOW
		});
		expect(kinds(facts({ connection: stale }))).toEqual(['no_access']);
	});

	it('lectura cortada: cuenta como falla desde que empezó', () => {
		// `facts.ts` ya aplica los 45 s: hasta entonces no hay error (ver facts.integration.test.ts).
		const cut = connection({ error: { code: 'timeout', detail: null, at: NOW } });
		expect(projectNotices(facts({ connection: cut }), NOW)).toEqual([
			{ kind: 'read_failed', since: NOW }
		]);
	});

	it.each([
		['2 días no avisa', '2026-12-17T00:00:00-06:00', []],
		['2 días y casi medianoche no avisa', '2026-12-17T23:59:59-06:00', []],
		['3 días avisa', '2026-12-16T23:59:59-06:00', ['not_entered']],
		['en UTC ya es el 17, en México todavía es 16', '2026-12-17T05:59:00Z', ['not_entered']]
	])('invitado hace %s', (_case, when, expected) => {
		expect(kinds(facts({ people: invited(when) }))).toEqual(expected);
	});

	it('el tercer día empieza a la medianoche de México', () => {
		const people = invited('2026-12-16T12:00:00-06:00');
		expect(kinds(facts({ people }), at('2026-12-18T23:59:59-06:00'))).toEqual([]);
		expect(kinds(facts({ people }), at('2026-12-19T00:00:00-06:00'))).toEqual(['not_entered']);
	});

	it('solo administradores con acceso: ni falta invitar ni "no ha entrado"', () => {
		const people = { total: 2, clients: 0, entered: 0, firstInvitedAt: null };
		expect(kinds(facts({ people }))).toEqual([]);
	});

	it('dos clientes y uno ya entró: no avisa', () => {
		const people = invited('2026-12-02T12:00:00-06:00', { total: 2, clients: 2, entered: 1 });
		expect(kinds(facts({ people }))).toEqual([]);
	});

	it('una llave revocada como única fuente: falta conectar el repo', () => {
		// Las revocadas no llegan en `activeKeys`.
		expect(kinds(facts({ connection: null }))).toEqual(['no_source']);
	});

	it('una llave vigente es fuente: sin avance, desde la más antigua de repo y llave', () => {
		const activeKeys = { count: 2, firstCreatedAt: at('2026-12-01T18:00:00-06:00') };
		expect(projectNotices(facts({ connection: null, activeKeys, progress: null }), NOW)).toEqual([
			{ kind: 'no_progress', since: activeKeys.firstCreatedAt }
		]);
		expect(projectNotices(facts({ activeKeys, progress: null }), NOW)).toEqual([
			{ kind: 'no_progress', since: activeKeys.firstCreatedAt }
		]);
		const later = { count: 1, firstCreatedAt: at('2026-12-09T12:00:00-06:00') };
		expect(projectNotices(facts({ activeKeys: later, progress: null }), NOW)).toEqual([
			{ kind: 'no_progress', since: at('2026-12-02T12:00:00-06:00') }
		]);
	});

	it('repo y llave a la vez no pide atención (T103)', () => {
		const activeKeys = { count: 1, firstCreatedAt: CREATED };
		expect(kinds(facts({ activeKeys }))).toEqual([]);
	});

	it.each<[string, Partial<ProjectFacts>, NoticeKind[]]>([
		[
			'1 + 6',
			{ connection: lost(), people: invited('2026-12-02T12:00:00-06:00') },
			['no_access', 'not_entered']
		],
		[
			'2 + 6',
			{ connection: failed(), people: invited('2026-12-02T12:00:00-06:00') },
			['read_failed', 'not_entered']
		],
		['3 + 5', { connection: null, people: NOBODY, progress: null }, ['no_source', 'no_people']],
		['4 + 5', { progress: null, people: NOBODY }, ['no_progress', 'no_people']],
		['1 sin avance: no suma 4', { connection: lost(), progress: null }, ['no_access']],
		['2 sin avance: no suma 4', { connection: failed(), progress: null }, ['read_failed']]
	])('par %s, en orden de importancia', (_case, changes, expected) => {
		expect(kinds(facts(changes))).toEqual(expected);
	});

	it('un terminado con todo mal no pide atención', () => {
		const broken = facts({
			status: 'finished',
			connection: lost(),
			progress: null,
			people: NOBODY,
			closedAt: NOW
		});
		expect(projectNotices(broken, NOW)).toEqual([]);
	});
});

describe('groupProjects', () => {
	it('atención: por motivo, luego el que lleva más tiempo y luego el nombre', () => {
		const project = (slug: string, changes: Partial<ProjectFacts>) =>
			facts({ slug, name: slug, ...changes });
		const groups = groupProjects(
			[
				project('g-sin-personas', { people: NOBODY }),
				project('f-fallo-nuevo', { connection: failed('2026-12-15T00:00:00Z') }),
				project('e-fallo-viejo', { connection: failed('2026-12-03T00:00:00Z') }),
				project('d-sin-repo', { connection: null }),
				project('c-sin-acceso', { connection: lost() }),
				project('b-sin-repo', { connection: null }),
				project('Árbol', { connection: null })
			],
			NOW
		);
		expect(groups.attention.map((item) => item.facts.slug)).toEqual([
			'c-sin-acceso',
			'e-fallo-viejo',
			'f-fallo-nuevo',
			'Árbol',
			'b-sin-repo',
			'd-sin-repo',
			'g-sin-personas'
		]);
		expect(groups.upToDate).toEqual([]);
		expect(groups.finished).toEqual([]);
	});

	it('al corriente por actualización (sin fecha al final) y terminados por cierre', () => {
		const project = (slug: string, changes: Partial<ProjectFacts>) =>
			facts({ slug, name: slug, ...changes });
		const groups = groupProjects(
			[
				project('b-sin-fecha', { lastUpdatedAt: null }),
				project('viejo', { lastUpdatedAt: at('2026-12-01T00:00:00Z') }),
				project('nuevo', { lastUpdatedAt: at('2026-12-19T00:00:00Z') }),
				project('a-sin-fecha', { lastUpdatedAt: null }),
				project('cerrado-antes', { status: 'finished', closedAt: at('2026-11-01T00:00:00Z') }),
				project('cerrado-ayer', { status: 'finished', closedAt: at('2026-12-18T00:00:00Z') })
			],
			NOW
		);
		expect(groups.upToDate.map((p) => p.slug)).toEqual([
			'nuevo',
			'viejo',
			'a-sin-fecha',
			'b-sin-fecha'
		]);
		expect(groups.finished.map((p) => p.slug)).toEqual(['cerrado-ayer', 'cerrado-antes']);
		expect(groups.attention).toEqual([]);
	});
});

describe('pasos del alta', () => {
	const nothing = facts({ connection: null, people: NOBODY, progress: null });

	it.each<[string, Partial<ProjectFacts>, string, boolean, boolean]>([
		['sin fuente', { connection: null, people: NOBODY }, 'repo', false, false],
		['sin fuente y con personas', { connection: null }, 'repo', false, true],
		['repo con error', { connection: failed() }, 'repo', false, true],
		['repo sin acceso', { connection: lost(), people: NOBODY }, 'repo', false, false],
		['repo bien y sin personas', { people: NOBODY, progress: null }, 'client', true, false],
		[
			'solo llave y sin personas',
			{ connection: null, activeKeys: { count: 1, firstCreatedAt: CREATED }, people: NOBODY },
			'client',
			true,
			false
		],
		['todo', {}, 'done', true, true]
	])('%s → %s', (_case, changes, step, repo, client) => {
		expect(currentStep(facts(changes), null)).toBe(step);
		expect(doneSteps(facts(changes))).toEqual({ name: true, repo, client });
	});

	it.each([
		['nombre', 'name'],
		['repo', 'repo'],
		['cliente', 'client']
	])('?paso=%s manda sobre lo que falte', (requested, step) => {
		expect(currentStep(facts(), requested)).toBe(step);
		expect(currentStep(nothing, requested)).toBe(step);
	});

	it.each(['', 'listo', 'done', 'toString', '__proto__', 'Repo'])(
		'un ?paso=%s inválido se ignora',
		(requested) => {
			expect(currentStep(nothing, requested)).toBe('repo');
			expect(currentStep(facts(), requested)).toBe('done');
		}
	);
});
