// En inglés no queda español del catálogo (spec 014, T023, contracts/catalogo.md "Pruebas").
//
// Los tres correos (código, invitación y avance con hitos y con bajada) y las pantallas con prueba de render
// (inicio, login, reporte con sus pestañas, `/correos`, `/baja` y el inicio y las piezas de `/admin`) se arman
// con `withLocale('en')`. En lo que sale no puede aparecer ningún texto del catálogo español de más de 12
// caracteres que difiera de su versión en inglés. Los datos de ejemplo van en inglés a propósito: si aquí
// apareciera español, vendría del catálogo y no del dato.
import type { ProgressDigest } from '@avances/core';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import AdminPage from '#lib/components/admin/AdminPage.svelte';
import ConfirmPanel from '#lib/components/admin/ConfirmPanel.svelte';
import NoticeBanner from '#lib/components/admin/NoticeBanner.svelte';
import ProjectPage from '#lib/components/admin/ProjectPage.svelte';
import ChangeList from '#lib/components/report/ChangeList.svelte';
import PartRow from '#lib/components/report/PartRow.svelte';
import PartsBar from '#lib/components/report/PartsBar.svelte';
import PendingList from '#lib/components/report/PendingList.svelte';
import ReportShell from '#lib/components/report/ReportShell.svelte';
import StageRow from '#lib/components/report/StageRow.svelte';
import SummaryFacts from '#lib/components/report/SummaryFacts.svelte';
import WorkingList from '#lib/components/report/WorkingList.svelte';
import { withLocale } from '#lib/i18n/locale.js';
import { spanishFragments, spanishLeaks } from '../../../messages/spanish-fragments.js';
import type { PartView, StageView } from '#lib/server/report.js';
import { inviteEmail, otpEmail, progressEmail } from '#lib/server/email/templates.js';
import AdminHome from '../../routes/admin/+page.svelte';
import Baja from '../../routes/baja/[token]/+page.svelte';
import Correos from '../../routes/correos/+page.svelte';
import Home from '../../routes/+page.svelte';
import Login from '../../routes/login/+page.svelte';

const FRAGMENTS = spanishFragments();

/** Falla nombrando la clave del catálogo si el resultado trae su texto en español. */
function expectNoSpanish(label: string, ...outputs: string[]): void {
	const leaked = outputs.flatMap((output) => spanishLeaks(output, FRAGMENTS));
	expect(leaked, `${label}: texto en español en la versión en inglés`).toEqual([]);
}

const BRAND = { name: 'Underway', hasLogo: false };
const NOW = new Date('2026-12-19T22:20:00Z');
const snippet = (html: string) => createRawSnippet(() => ({ render: () => html }));

describe('el propio detector', () => {
	it('encuentra los textos del catálogo y los distingue de los que son iguales', () => {
		expect(FRAGMENTS.length).toBeGreaterThan(300);
		expect(() => expectNoSpanish('prueba', 'Nadie tiene acceso todavía.')).toThrow(
			'texto en español'
		);
		expect(() => expectNoSpanish('prueba', 'No one has access yet.')).not.toThrow();
	});
});

describe('el detector sobre una pantalla real', () => {
	it('ve el español del inicio de /admin en el idioma base y no ve nada en inglés', () => {
		const render = (locale: 'es' | 'en') =>
			withLocale(locale, () =>
				renderHtml(AdminHome, {
					data: {
						brand: BRAND,
						adminEmail: 'admin@example.com',
						attention: [],
						upToDate: [],
						finished: [],
						finishedCount: 0,
						showFinished: false
					} as never
				})
			);
		expect(() => expectNoSpanish('admin', render('es').text)).toThrow('texto en español');
		expect(() => expectNoSpanish('admin', render('en').text)).not.toThrow();
		expect(render('en').text).toContain('Create your first project');
	});
});

describe('correos en inglés', () => {
	const common = {
		project: 'Online store',
		client: 'Three Rivers Café',
		reportUrl: 'https://avances.astel.mx/p/online-store',
		unsubscribeUrl: 'https://avances.astel.mx/baja/tok.1.2',
		oneClickUnsubscribeUrl: 'https://avances.astel.mx/baja/tok.1.2/un-clic',
		preferencesUrl: 'https://avances.astel.mx/correos',
		comparedDay: '2026-12-15',
		baselineDay: '2026-12-07'
	};
	const digest = (overrides: Partial<ProgressDigest>): ProgressDigest => ({
		headline: 'parts_finished',
		progress: { before: 50, after: 60, done: 60, total: 100 },
		finishedStages: [],
		finishedParts: [{ id: '001', title: 'Shopping cart', technical: false }],
		movedDates: [],
		reopenedParts: [],
		removedParts: [],
		tasksAdded: 0,
		tasksRemoved: 0,
		tasksDone: 10,
		tasksUndone: 0,
		closedAt: null,
		...overrides
	});

	it('código de acceso', () => {
		const email = withLocale('en', () => otpEmail({ code: '482913', brandName: 'Underway' }));
		expectNoSpanish('otpEmail', email.subject, email.html, email.text);
	});

	it('invitación', () => {
		const email = withLocale('en', () =>
			inviteEmail({
				project: 'Online store',
				client: 'Three Rivers Café',
				loginUrl: 'https://avances.astel.mx/login',
				brandName: 'Underway'
			})
		);
		expectNoSpanish('inviteEmail', email.subject, email.html, email.text);
	});

	it('avance con hitos, fechas movidas y partes que vuelven a desarrollo', () => {
		const email = withLocale('en', () =>
			progressEmail({
				...common,
				digest: digest({
					headline: 'stages_finished',
					finishedStages: [
						{
							name: 'Site foundation',
							parts: [{ id: '001', title: 'Set up the server', technical: true }]
						}
					],
					movedDates: [
						{ stage: 'Online store', from: '2026-12-20', to: '2027-01-10' },
						{ stage: 'After launch', from: '2027-02-15', to: null }
					],
					reopenedParts: [{ id: '002', title: 'Shopping cart', technical: false, added: 2 }],
					removedParts: [{ id: '003', title: 'Sales reports', technical: false, total: 4 }],
					tasksAdded: 2,
					tasksRemoved: 4,
					tasksDone: 12
				})
			})
		);
		expectNoSpanish('progressEmail con hitos', email.subject, email.html, email.text);
	});

	it('avance con bajada, con y sin tareas deshechas', () => {
		for (const tasksUndone of [0, 2]) {
			const email = withLocale('en', () =>
				progressEmail({
					...common,
					digest: digest({
						headline: 'percent_dropped',
						progress: { before: 80, after: 74, done: 148, total: 200 },
						finishedParts: [],
						tasksAdded: 30,
						tasksDone: 4,
						tasksUndone
					})
				})
			);
			expectNoSpanish('progressEmail con bajada', email.subject, email.html, email.text);
		}
	});

	it('proyecto terminado y reabierto', () => {
		for (const headline of ['project_finished', 'project_reopened'] as const) {
			const email = withLocale('en', () =>
				progressEmail({
					...common,
					digest: digest({ headline, finishedParts: [], closedAt: '2026-12-15T18:00:00.000Z' })
				})
			);
			expectNoSpanish(`progressEmail ${headline}`, email.subject, email.html, email.text);
		}
	});
});

describe('pantallas del cliente en inglés', () => {
	const header = {
		kind: 'ready' as const,
		project: {
			slug: 'demo',
			name: 'Online store',
			clientName: 'Three Rivers Café',
			status: 'active' as const,
			closedAt: null,
			projectCount: 2
		},
		progress: { total: 29, done: 16, percent: 55, pendingSpecs: 3 },
		lastUpdatedAt: NOW
	};

	it('inicio, login (los dos pasos y un error) y correos', () => {
		withLocale('en', () => {
			const home = renderHtml(Home, {
				data: {
					brand: BRAND,
					projects: [
						{ slug: 'a', name: 'Online store', clientName: 'Client', progress: null },
						{
							slug: 'b',
							name: 'Website',
							clientName: 'Client',
							progress: { done: 0, total: 0, percent: null, pendingSpecs: 0 }
						},
						{
							slug: 'c',
							name: 'Phone app',
							clientName: 'Client',
							progress: { done: 3, total: 10, percent: 30, pendingSpecs: 1 }
						}
					]
				},
				form: null,
				params: {}
			});
			expectNoSpanish('inicio', home.text, home.html, home.head);

			for (const form of [
				null,
				{ step: 'code' as const, email: 'ana@example.com', redirectTo: '/' },
				{ step: 'email' as const, email: 'ana@example.com', redirectTo: '/', error: 'invalid' }
			]) {
				const login = renderHtml(Login, {
					data: { brand: BRAND, redirectTo: '/' },
					form: form as never,
					params: {}
				});
				expectNoSpanish('login', login.text, login.html, login.head);
			}

			const prefs = renderHtml(Correos, {
				data: {
					brand: BRAND,
					now: NOW,
					globalOptOutAt: null,
					projects: [
						{
							slug: 'a',
							name: 'Online store',
							clientName: 'Client',
							notificationsEnabled: true,
							optedOutAt: null
						},
						{
							slug: 'b',
							name: 'Website',
							clientName: 'Client',
							notificationsEnabled: true,
							optedOutAt: new Date('2026-12-10T12:00:00Z')
						},
						{
							slug: 'c',
							name: 'Phone app',
							clientName: 'Client',
							notificationsEnabled: false,
							optedOutAt: null
						}
					]
				},
				form: { changed: 'left', projectName: 'Website' } as never
			});
			expectNoSpanish('correos', prefs.text, prefs.html, prefs.head);
		});
	});

	it('baja: la pregunta y la confirmación', () => {
		withLocale('en', () => {
			for (const form of [
				null,
				{ done: 'project', projectName: 'Online store' },
				{ done: 'all' }
			]) {
				const page = renderHtml(Baja, {
					data: { brand: BRAND, projectName: 'Online store' },
					form: form as never
				});
				expectNoSpanish('baja', page.text, page.html, page.head);
			}
		});
	});

	it('reporte: encabezado, resumen, etapas y cambios', () => {
		const part = (overrides: Partial<PartView>): PartView => ({
			title: 'Shopping cart',
			technical: false,
			status: 'in_progress',
			total: 10,
			done: 5,
			percent: 50,
			tasks: [
				{ text: 'Add a product to the cart', done: true },
				{ text: 'Remove a product', done: false }
			],
			...overrides
		});
		const stage: StageView = {
			name: 'Online store',
			status: 'in_progress',
			open: true,
			estimatedDate: '2027-01-15',
			dateNotice: { kind: 'adjusted', before: '2026-12-18' },
			finishedAt: null,
			progress: { done: 8, total: 20, percent: 40, pendingSpecs: 1 },
			parts: [
				part({}),
				part({ title: 'Set up the server', technical: true, status: 'done', done: 4, total: 4 }),
				part({ title: 'Phone app', status: 'not_started', total: 0, done: 0, percent: null }),
				part({ title: 'Reports', status: 'defining', total: 0, done: 0, percent: null }),
				part({
					title: 'Delivery',
					status: 'planned',
					total: 0,
					done: 0,
					percent: null,
					tasks: null
				})
			]
		};
		const closed: StageView = {
			...stage,
			name: 'Site foundation',
			status: 'done',
			open: false,
			estimatedDate: null,
			dateNotice: null,
			finishedAt: new Date('2026-12-10T12:00:00Z'),
			progress: { done: 4, total: 4, percent: 100, pendingSpecs: 0 },
			parts: [part({ status: 'done', done: 4, total: 4, percent: 100 })]
		};
		const noDate: StageView = {
			...stage,
			name: 'After launch',
			status: 'not_started',
			estimatedDate: null,
			dateNotice: { kind: 'removed', before: '2026-12-05' },
			progress: { done: 0, total: 0, percent: null, pendingSpecs: 2 },
			parts: []
		};

		withLocale('en', () => {
			const outputs = [
				renderHtml(ReportShell, { brand: BRAND, header, activeTab: 'summary', now: NOW }),
				renderHtml(ReportShell, {
					brand: BRAND,
					header: {
						...header,
						project: { ...header.project, status: 'finished', closedAt: new Date('2026-12-15') }
					},
					activeTab: 'stages',
					isAdmin: true,
					now: NOW
				}),
				renderHtml(PartsBar, { parts: { done: 2, inProgress: 3, pending: 1, total: 6 } }),
				renderHtml(SummaryFacts, {
					nextDate: { kind: 'date', stageName: 'Online store', date: '2026-12-05', overdue: true },
					recent: {
						kind: 'ready',
						since: '2026-12-12',
						partial: true,
						finished: 3,
						unfinished: 1,
						tasksMore: 4,
						tasksFewer: 2
					},
					now: NOW
				}),
				renderHtml(SummaryFacts, {
					nextDate: { kind: 'unscheduled' },
					recent: { kind: 'none' },
					now: NOW
				}),
				renderHtml(SummaryFacts, {
					nextDate: { kind: 'all_done' },
					recent: { kind: 'none' },
					now: NOW
				}),
				renderHtml(PendingList, {
					items: Array.from({ length: 8 }, (_, i) => ({
						what: `Item ${i + 1}`,
						since: '2026-11-28'
					})),
					now: NOW
				}),
				renderHtml(WorkingList, {
					items: Array.from({ length: 9 }, (_, i) => ({
						title: `Part ${i + 1}`,
						stageName: 'Online store',
						done: 3,
						total: 10,
						percent: 30
					})),
					stagesHref: '/p/demo/etapas'
				}),
				renderHtml(StageRow, { stage, now: NOW }),
				renderHtml(StageRow, { stage: closed, now: NOW }),
				renderHtml(StageRow, { stage: noDate, now: NOW }),
				renderHtml(StageRow, { stage, now: NOW, printMode: true }),
				renderHtml(PartRow, { part: part({ technical: true }) }),
				renderHtml(ChangeList, {
					groups: [
						{
							week: '2026-12-14',
							items: [
								{ kind: 'added', title: 'A', tasks: 5 },
								{ kind: 'removed', title: 'B', tasks: 1 },
								{ kind: 'started', title: 'C', tasks: 3 },
								{ kind: 'finished', title: 'D', tasks: 6 },
								{ kind: 'reopened', title: 'E' },
								{ kind: 'stopped', title: 'F' },
								{ kind: 'more', title: 'G', count: 3 },
								{ kind: 'fewer', title: 'H', count: 2 },
								{ kind: 'undone', title: 'I', count: 4 },
								{ kind: 'date', stageName: 'J', from: '2026-12-18', to: '2027-01-15' },
								{ kind: 'date', stageName: 'K', from: '2026-12-20', to: null }
							]
						}
					],
					remainingChanges: 7,
					allHref: '?todo=1',
					now: NOW
				})
			];
			for (const [index, out] of outputs.entries()) {
				expectNoSpanish(`reporte, pieza ${index + 1}`, out.text, out.html);
			}
		});
	});
});

describe('administración en inglés', () => {
	const project = { slug: 'shop', name: 'Online store', clientName: 'Three Rivers Café' };

	it('inicio sin proyectos, marco, pestañas, avisos y confirmación', () => {
		withLocale('en', () => {
			const outputs = [
				renderHtml(AdminHome, {
					data: {
						brand: BRAND,
						adminEmail: 'admin@example.com',
						attention: [],
						upToDate: [],
						finished: [],
						finishedCount: 0,
						showFinished: false
					} as never
				}),
				renderHtml(AdminPage, {
					brand: BRAND,
					section: 'admins',
					title: 'Admins',
					children: snippet('<p>Content</p>')
				}),
				renderHtml(ProjectPage, {
					brand: BRAND,
					project,
					tab: 'settings',
					children: snippet('<p>Content</p>')
				}),
				renderHtml(NoticeBanner, {
					title: 'The portal can no longer read the repository',
					detail: 'Your client still sees the previous progress.',
					href: '/admin/proyectos/shop/repositorio',
					actionLabel: 'See how to fix it'
				}),
				renderHtml(ConfirmPanel, {
					confirmation: {
						kind: 'removeMember',
						fields: { email: 'ana@example.com' },
						title: 'Remove ana@example.com',
						consequence: 'They stop seeing the project.',
						confirmLabel: 'Yes, remove'
					},
					action: 'quitar',
					cancelHref: '/admin/proyectos/shop/personas'
				})
			];
			for (const [index, out] of outputs.entries()) {
				expectNoSpanish(`admin, pieza ${index + 1}`, out.text, out.html, out.head);
			}
		});
	});
});
