// Datos históricos de ejemplo para `demo` (5 semanas, 55%, 16 de 29) y `demo-largo`
// (9 etapas, 33 partes, 84%, 226 de 267, 13 semanas con bajadas), basados en
// `specs/011-reporte-cliente/maquetas/generar-d.py`, más el usuario `varios@example.com`
// con acceso a los dos proyectos (`cliente@example.com` sigue solo en `demo`).
import {
	addDays,
	avancesConfigSchema,
	dayState,
	weekOf,
	type AvancesConfig,
	type DayState,
	type SpecStateLike,
	type SpecStatus
} from '@avances/core';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calendarDay } from '../src/lib/calendar.js';
import { d, DEMO_LANG } from './demo-language.js';

export const HISTORY_SEED_IDS = {
	clientLargo: 'seed-client-clinica-norte',
	projectLargo: 'seed-project-demo-largo',
	userVarios: 'seed-user-varios'
} as const;

const PORTAL_DIR = fileURLToPath(new URL('..', import.meta.url));
const WRANGLER = path.join(PORTAL_DIR, 'node_modules', '.bin', 'wrangler');

const q = (value: string) => `'${value.replaceAll("'", "''")}'`;
const qOrNull = (value: string | null) => (value === null ? 'NULL' : q(value));

/** Mediodía en México (18:00 UTC) de un día calendario `AAAA-MM-DD`, en epoch ms. */
function dayNoonMs(day: string): number {
	return Date.parse(`${day}T18:00:00Z`);
}

interface PartSpec {
	id: string;
	title: string;
	status: SpecStatus;
	done: number;
	total: number;
	technical?: boolean;
	detail?: boolean;
}

interface StageSpec {
	name: string;
	date?: string;
	finishedAt?: string;
	parts: PartSpec[];
}

const DEMO_CONFIG_BEFORE: AvancesConfig = avancesConfigSchema.parse({
	proyecto: 'demo',
	etapas: [
		{
			nombre: d('Base del sitio'),
			fecha_estimada: '2026-12-05',
			specs: [
				{ id: '001-base', titulo: d('Preparar el servidor y la base de datos'), tecnico: true },
				{ id: '002-catalogo', titulo: d('Catálogo de productos') }
			]
		},
		{
			nombre: d('Venta en línea'),
			specs: [
				{ id: '003-carrito', titulo: d('Carrito de compras') },
				{ id: '004-pagos', titulo: d('Pagos con tarjeta'), detalle: false },
				{ id: '005-envios', titulo: d('Envíos a domicilio') }
			]
		},
		{
			nombre: d('Después del lanzamiento'),
			fecha_estimada: '2027-02-15',
			specs: [
				{ id: '006-reportes', titulo: d('Reportes de ventas') },
				{ id: '007-app', titulo: d('Aplicación para el teléfono') }
			]
		}
	],
	pendientes_cliente: [
		{ que: d('Logotipo en alta resolución'), desde: '2026-11-28' },
		{ que: d('Fotos de los productos del catálogo'), desde: '2026-12-04' }
	]
});

const DEMO_CONFIG_CURRENT: AvancesConfig = avancesConfigSchema.parse({
	...DEMO_CONFIG_BEFORE,
	etapas: DEMO_CONFIG_BEFORE.etapas.map((e) =>
		e.nombre === d('Base del sitio') ? { ...e, fecha_estimada: '2026-12-20' } : e
	)
});

/** 9 etapas, 33 partes, 226 de 267 tareas (84%), de `maquetas/generar-d.py`. */
const LARGO_STAGES: readonly StageSpec[] = [
	{
		name: d('Arranque'),
		finishedAt: '2026-06-24T18:00:00Z',
		parts: [
			{
				id: '001-servidor',
				title: d('Servidor y base de datos'),
				status: 'done',
				done: 14,
				total: 14,
				technical: true
			},
			{
				id: '002-entrada',
				title: d('Entrada segura para el personal'),
				status: 'done',
				done: 12,
				total: 12
			},
			{
				id: '003-sucursales',
				title: d('Sucursales y consultorios'),
				status: 'done',
				done: 9,
				total: 9
			}
		]
	},
	{
		name: d('Agenda'),
		finishedAt: '2026-07-22T18:00:00Z',
		parts: [
			{
				id: '004-calendario',
				title: d('Calendario por médico'),
				status: 'done',
				done: 16,
				total: 16
			},
			{ id: '005-citas', title: d('Crear y mover citas'), status: 'done', done: 14, total: 14 },
			{
				id: '006-horarios',
				title: d('Horarios y días festivos'),
				status: 'done',
				done: 8,
				total: 8
			},
			{ id: '007-espera', title: d('Lista de espera'), status: 'done', done: 7, total: 7 }
		]
	},
	{
		name: d('Citas en línea'),
		finishedAt: '2026-08-19T18:00:00Z',
		parts: [
			{ id: '008-reservar', title: d('Página para reservar'), status: 'done', done: 15, total: 15 },
			{
				id: '009-confirmacion',
				title: d('Confirmación por correo'),
				status: 'done',
				done: 6,
				total: 6
			},
			{ id: '010-cancelar', title: d('Cancelar y reprogramar'), status: 'done', done: 9, total: 9 },
			{
				id: '011-whatsapp',
				title: d('Recordatorios por WhatsApp'),
				status: 'done',
				done: 11,
				total: 11
			}
		]
	},
	{
		name: d('Pacientes'),
		finishedAt: '2026-09-29T18:00:00Z',
		parts: [
			{
				id: '012-registro',
				title: d('Registro de pacientes'),
				status: 'done',
				done: 12,
				total: 12
			},
			{
				id: '013-importar',
				title: d('Importar los datos anteriores'),
				status: 'done',
				done: 18,
				total: 18,
				technical: true
			},
			{
				id: '014-duplicados',
				title: d('Buscar y unir duplicados'),
				status: 'done',
				done: 10,
				total: 10
			}
		]
	},
	{
		name: d('Expediente clínico'),
		date: '2027-01-15',
		parts: [
			{ id: '015-notas', title: d('Notas de consulta'), status: 'done', done: 16, total: 16 },
			{ id: '016-historia', title: d('Historia clínica'), status: 'done', done: 13, total: 13 },
			{
				id: '017-recetas',
				title: d('Recetas con firma'),
				status: 'in_progress',
				done: 9,
				total: 14
			},
			{
				id: '018-estudios',
				title: d('Estudios y archivos'),
				status: 'in_progress',
				done: 6,
				total: 12
			},
			{
				id: '019-permisos',
				title: d('Permisos por especialidad'),
				status: 'in_progress',
				done: 4,
				total: 11
			}
		]
	},
	{
		name: d('Cobros y facturas'),
		date: '2027-02-12',
		parts: [
			{ id: '020-recepcion', title: d('Cobro en recepción'), status: 'done', done: 10, total: 10 },
			{
				id: '021-pago-linea',
				title: d('Pago en línea'),
				status: 'in_progress',
				done: 5,
				total: 13
			},
			{
				id: '022-facturacion',
				title: d('Facturación electrónica'),
				status: 'in_progress',
				done: 2,
				total: 17
			},
			{ id: '023-cortes', title: d('Cortes de caja'), status: 'planned', done: 0, total: 0 }
		]
	},
	{
		name: d('Reportes'),
		date: '2027-03-12',
		parts: [
			{
				id: '024-ocupacion',
				title: d('Ocupación por médico'),
				status: 'planned',
				done: 0,
				total: 0
			},
			{
				id: '025-ingresos',
				title: d('Ingresos por sucursal'),
				status: 'planned',
				done: 0,
				total: 0
			},
			{
				id: '026-ausencias',
				title: d('Pacientes que no llegaron'),
				status: 'defining',
				done: 0,
				total: 0
			}
		]
	},
	{
		name: d('Portal del paciente'),
		date: '2027-04-09',
		parts: [
			{
				id: '027-entrada-pac',
				title: d('Entrada del paciente'),
				status: 'defining',
				done: 0,
				total: 0
			},
			{
				id: '028-consultar',
				title: d('Consultar citas y recetas'),
				status: 'not_started',
				done: 0,
				total: 0
			},
			{
				id: '029-descargar',
				title: d('Descargar estudios'),
				status: 'not_started',
				done: 0,
				total: 0
			},
			{
				id: '030-datos',
				title: d('Actualizar sus datos'),
				status: 'not_started',
				done: 0,
				total: 0
			}
		]
	},
	{
		name: d('Segunda sucursal'),
		parts: [
			{
				id: '031-alta-sucursal',
				title: d('Alta de la sucursal'),
				status: 'not_started',
				done: 0,
				total: 0
			},
			{
				id: '032-capacitacion',
				title: d('Capacitación del personal'),
				status: 'not_started',
				done: 0,
				total: 0
			},
			{
				id: '033-traslado',
				title: d('Traslado de agendas'),
				status: 'not_started',
				done: 0,
				total: 0
			}
		]
	}
];

function buildLargoConfig(expedienteDate: string): AvancesConfig {
	return avancesConfigSchema.parse({
		proyecto: 'demo-largo',
		etapas: LARGO_STAGES.map((stage) => ({
			nombre: stage.name,
			...(stage.name === d('Expediente clínico')
				? { fecha_estimada: expedienteDate }
				: stage.date
					? { fecha_estimada: stage.date }
					: {}),
			specs: stage.parts.map((p) => ({
				id: p.id,
				titulo: p.title,
				...(p.technical ? { tecnico: true } : {}),
				...(p.detail === false ? { detalle: false } : {})
			}))
		})),
		pendientes_cliente: [
			{ que: d('Cédulas profesionales de los médicos'), desde: '2026-12-01' },
			{ que: d('Certificado para facturar'), desde: '2026-12-10' }
		]
	});
}

export const DEMO_LARGO_CONFIG = buildLargoConfig('2027-01-15');
const DEMO_LARGO_CONFIG_BEFORE = buildLargoConfig('2026-12-18');

function toState(done: number, total: number): SpecStateLike {
	if (total === 0) return { status: 'planned', total: 0, done: 0 };
	return { status: done >= total ? 'done' : 'in_progress', total, done };
}

/**
 * Construye las 4 semanas anteriores de `demo` (la semana actual la escribe el CLI en `demo-data.ts`
 * con 16 de 29 = 55%).
 * Progresión: 0% → 14% → 25% → 37% → 55%. Últimos 7 días: 6 tareas terminadas, 4 más y 2 menos.
 */
export function buildDemoPastDays(now: Date): { day: string; state: DayState }[] {
	const thisMonday = weekOf(calendarDay(now));
	const weeks: {
		weeksAgo: number;
		config: AvancesConfig;
		counts: Record<string, [number, number]>;
	}[] = [
		{
			weeksAgo: 4,
			config: DEMO_CONFIG_BEFORE,
			counts: {
				'001-base': [0, 4],
				'002-catalogo': [0, 5],
				'003-carrito': [0, 6],
				'004-pagos': [0, 12]
			}
		},
		{
			weeksAgo: 3,
			config: DEMO_CONFIG_BEFORE,
			counts: {
				'001-base': [1, 4],
				'002-catalogo': [2, 5],
				'003-carrito': [1, 6],
				'004-pagos': [0, 12]
			}
		},
		{
			weeksAgo: 2,
			config: DEMO_CONFIG_BEFORE,
			counts: {
				'001-base': [2, 4],
				'002-catalogo': [2, 5],
				'003-carrito': [2, 6],
				'004-pagos': [1, 12]
			}
		},
		{
			weeksAgo: 1,
			config: DEMO_CONFIG_CURRENT,
			counts: {
				'001-base': [2, 4],
				'002-catalogo': [3, 5],
				'003-carrito': [3, 6],
				'004-pagos': [2, 12]
			}
		}
	];

	return weeks.map(({ weeksAgo, config, counts }) => {
		const states = new Map<string, SpecStateLike>([
			['005-envios', { status: 'defining', total: 0, done: 0 }],
			['006-reportes', { status: 'planned', total: 0, done: 0 }]
		]);
		for (const [id, [done, total]] of Object.entries(counts)) {
			states.set(id, toState(done, total));
		}
		return {
			day: addDays(thisMonday, -7 * weeksAgo),
			state: dayState(config, states)
		};
	});
}

function baseLargoStates(): Map<string, SpecStateLike> {
	const map = new Map<string, SpecStateLike>();
	for (const stage of LARGO_STAGES) {
		for (const p of stage.parts) {
			if (p.status === 'defining' || p.status === 'planned') {
				map.set(p.id, { status: p.status, total: 0, done: 0 });
			}
		}
	}
	// Etapas 1 a 3 terminadas y 012/013 de Pacientes terminadas en todas las 13 semanas
	for (const stage of LARGO_STAGES.slice(0, 3)) {
		for (const p of stage.parts) {
			map.set(p.id, { status: 'done', total: p.total, done: p.total });
		}
	}
	map.set('012-registro', { status: 'done', total: 12, done: 12 });
	map.set('013-importar', { status: 'done', total: 18, done: 18 });
	// Expediente y Cobros arrancan como planeados antes de su semana de inicio
	for (const stage of LARGO_STAGES.slice(4, 6)) {
		for (const p of stage.parts) {
			map.set(p.id, { status: 'planned', total: 0, done: 0 });
		}
	}
	return map;
}

/**
 * Construye las 13 semanas de `demo-largo` siguiendo `maquetas/generar-d.py`:
 * 96% → 100% → 71% (empieza Expediente, +66) → 74% → 77% → 80% → 83% → 86% →
 * 78% (empieza Cobros, +23) → 82% → 84% → 86% → 84% (empieza Facturación, +17; 226/267).
 */
export function buildDemoLargoHistory(now: Date): { day: string; state: DayState }[] {
	const today = calendarDay(now);
	const thisMonday = weekOf(today);

	type Patch = Record<string, [number, number]>;
	const steps: { weeksAgo: number; config: AvancesConfig; patch: Patch }[] = [
		// w-12: 155 / 161 = 96%
		{ weeksAgo: 12, config: DEMO_LARGO_CONFIG_BEFORE, patch: { '014-duplicados': [4, 10] } },
		// w-11: 161 / 161 = 100%
		{ weeksAgo: 11, config: DEMO_LARGO_CONFIG_BEFORE, patch: { '014-duplicados': [10, 10] } },
		// w-10 (bajada 1): empieza Expediente clínico (+66 tareas) → 163 / 227 = 71%
		{
			weeksAgo: 10,
			config: DEMO_LARGO_CONFIG_BEFORE,
			patch: {
				'015-notas': [2, 16],
				'016-historia': [0, 13],
				'017-recetas': [0, 14],
				'018-estudios': [0, 12],
				'019-permisos': [0, 11]
			}
		},
		// w-9: 169 / 227 = 74%
		{
			weeksAgo: 9,
			config: DEMO_LARGO_CONFIG_BEFORE,
			patch: { '015-notas': [6, 16], '016-historia': [2, 13] }
		},
		// w-8: 176 / 227 = 77%
		{
			weeksAgo: 8,
			config: DEMO_LARGO_CONFIG_BEFORE,
			patch: { '015-notas': [10, 16], '016-historia': [5, 13] }
		},
		// w-7: 182 / 227 = 80%
		{
			weeksAgo: 7,
			config: DEMO_LARGO_CONFIG_BEFORE,
			patch: { '015-notas': [13, 16], '016-historia': [8, 13] }
		},
		// w-6: 189 / 227 = 83%
		{
			weeksAgo: 6,
			config: DEMO_LARGO_CONFIG_BEFORE,
			patch: { '015-notas': [16, 16], '016-historia': [9, 13], '017-recetas': [3, 14] }
		},
		// w-5: 196 / 227 = 86%
		{
			weeksAgo: 5,
			config: DEMO_LARGO_CONFIG_BEFORE,
			patch: { '016-historia': [10, 13], '017-recetas': [6, 14], '018-estudios': [3, 12] }
		},
		// w-4 (bajada 2): empieza Cobros y facturas (+23 tareas) → 197 / 250 = 78%
		{
			weeksAgo: 4,
			config: DEMO_LARGO_CONFIG_BEFORE,
			patch: { '016-historia': [11, 13], '020-recepcion': [0, 10], '021-pago-linea': [0, 13] }
		},
		// w-3: 205 / 250 = 82%
		{
			weeksAgo: 3,
			config: DEMO_LARGO_CONFIG_BEFORE,
			patch: { '018-estudios': [5, 12], '019-permisos': [2, 11], '020-recepcion': [4, 10] }
		},
		// w-2: 210 / 250 = 84%
		{
			weeksAgo: 2,
			config: DEMO_LARGO_CONFIG_BEFORE,
			patch: { '016-historia': [12, 13], '017-recetas': [8, 14], '020-recepcion': [6, 10] }
		},
		// w-1: 215 / 250 = 86% (se mueve la fecha de Expediente clínico y se termina Historia clínica)
		{
			weeksAgo: 1,
			config: DEMO_LARGO_CONFIG,
			patch: {
				'016-historia': [13, 13],
				'017-recetas': [8, 14],
				'018-estudios': [6, 12],
				'019-permisos': [3, 11],
				'020-recepcion': [7, 10],
				'021-pago-linea': [3, 13]
			}
		},
		// w0 (hoy): empieza Facturación electrónica (+17 tareas), termina Cobro en recepción → 226 / 267 = 84%
		{
			weeksAgo: 0,
			config: DEMO_LARGO_CONFIG,
			patch: {
				'017-recetas': [9, 14],
				'019-permisos': [4, 11],
				'020-recepcion': [10, 10],
				'021-pago-linea': [5, 13],
				'022-facturacion': [2, 17]
			}
		}
	];

	const states = baseLargoStates();
	return steps.map(({ weeksAgo, config, patch }) => {
		for (const [id, [done, total]] of Object.entries(patch)) {
			states.set(id, toState(done, total));
		}
		const day = weeksAgo === 0 ? today : addDays(thisMonday, -7 * weeksAgo);
		return { day, state: dayState(config, states) };
	});
}

function buildVisibleItems(part: PartSpec): string | null {
	if (part.technical || part.detail === false || part.total === 0) return null;
	const items = Array.from({ length: part.total }, (_, i) => ({
		text: DEMO_LANG === 'en' ? `Step ${i + 1} of ${part.title}` : `Paso ${i + 1} de ${part.title}`,
		done: i < part.done,
		phase: null
	}));
	return JSON.stringify(items);
}

/**
 * Arma el SQL repetible para sembrar el historial de `demo`, el proyecto `demo-largo` completo
 * y el usuario `varios@example.com` (con acceso a ambos proyectos).
 */
export function buildDemoHistorySql(now: Date): string {
	const nowMs = now.getTime();
	const today = calendarDay(now);
	const thisMonday = weekOf(today);
	const dateChangedMs = dayNoonMs(addDays(thisMonday, -7));
	const { clientLargo, projectLargo, userVarios } = HISTORY_SEED_IDS;

	const demoPast = buildDemoPastDays(now);
	const largoHistory = buildDemoLargoHistory(now);
	const statements: string[] = [];

	// 1. Cliente Clínica Norte, proyecto demo-largo y usuario varios@example.com (en ambos proyectos)
	statements.push(
		`INSERT INTO clients (id, slug, name, created_at) VALUES (${q(clientLargo)}, 'clinica-norte', ${q(d('Clínica Norte'))}, ${nowMs}) ON CONFLICT(slug) DO UPDATE SET name = excluded.name;`,
		`INSERT INTO projects (id, client_id, slug, name, status, config_json, config_received_at, created_at, history_backfilled_at) VALUES (${q(projectLargo)}, ${q(clientLargo)}, 'demo-largo', ${q(d('Plataforma de citas y expedientes'))}, 'active', ${q(JSON.stringify(DEMO_LARGO_CONFIG))}, ${nowMs}, ${nowMs}, ${nowMs}) ON CONFLICT(slug) DO UPDATE SET name = excluded.name, status = 'active', closed_at = NULL, config_json = excluded.config_json, config_received_at = excluded.config_received_at, history_backfilled_at = excluded.history_backfilled_at;`,
		`INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at, is_admin) VALUES (${q(userVarios)}, ${q(d('Persona con varios proyectos'))}, 'varios@example.com', 0, ${nowMs}, ${nowMs}, 0) ON CONFLICT(email) DO UPDATE SET name = excluded.name;`,
		`INSERT INTO project_members (project_id, user_id, created_at) SELECT id, ${q(userVarios)}, ${nowMs} FROM projects WHERE slug = 'demo' ON CONFLICT DO NOTHING;`,
		`INSERT INTO project_members (project_id, user_id, created_at) SELECT id, ${q(userVarios)}, ${nowMs} FROM projects WHERE slug = 'demo-largo' ON CONFLICT DO NOTHING;`
	);

	// 2. Historial de semanas pasadas de `demo` (conserva la fila de hoy escrita por el CLI)
	statements.push(
		`DELETE FROM project_days WHERE project_id IN (SELECT id FROM projects WHERE slug = 'demo') AND day < ${q(today)};`,
		`UPDATE projects SET history_backfilled_at = ${nowMs} WHERE slug = 'demo';`
	);
	for (const entry of demoPast) {
		const recordedMs = dayNoonMs(entry.day);
		statements.push(
			`INSERT INTO project_days (project_id, day, stages_json, recorded_at) SELECT id, ${q(entry.day)}, ${q(JSON.stringify(entry.state))}, ${recordedMs} FROM projects WHERE slug = 'demo' ON CONFLICT(project_id, day) DO UPDATE SET stages_json = excluded.stages_json, recorded_at = excluded.recorded_at;`
		);
	}

	// 3. Limpieza y carga completa de `demo-largo` (spec_states, events y 13 semanas en project_days)
	statements.push(
		`DELETE FROM project_days WHERE project_id IN (SELECT id FROM projects WHERE slug = 'demo-largo');`,
		`DELETE FROM events WHERE project_id IN (SELECT id FROM projects WHERE slug = 'demo-largo');`,
		`DELETE FROM spec_states WHERE project_id IN (SELECT id FROM projects WHERE slug = 'demo-largo');`,
		`DELETE FROM snapshots WHERE project_id IN (SELECT id FROM projects WHERE slug = 'demo-largo');`
	);

	for (const stage of LARGO_STAGES) {
		for (const part of stage.parts) {
			if (part.status === 'not_started') continue;
			const hasPlan = part.status !== 'defining' ? 1 : 0;
			const hasTasks = part.total > 0 ? 1 : 0;
			const itemsJson = buildVisibleItems(part);
			statements.push(
				`INSERT INTO spec_states (project_id, spec_id, status, tasks_total, tasks_done, items_json, has_spec, has_plan, has_tasks, branch, "commit", snapshot_id, updated_at) SELECT id, ${q(part.id)}, ${q(part.status)}, ${part.total}, ${part.done}, ${qOrNull(itemsJson)}, 1, ${hasPlan}, ${hasTasks}, 'main', 'demo011', NULL, ${nowMs} FROM projects WHERE slug = 'demo-largo';`
			);
			// Eventos de cierre de las 4 etapas terminadas (para "Terminada en {mes} de 2026", R6)
			if (stage.finishedAt) {
				const finishedMs = Date.parse(stage.finishedAt);
				const eventId = `seed-ev-done-${part.id}`;
				statements.push(
					`INSERT INTO events (id, project_id, spec_id, stage_name, type, detail_json, snapshot_id, created_at) SELECT ${q(eventId)}, id, ${q(part.id)}, NULL, 'status_changed', '{"from":"in_progress","to":"done"}', NULL, ${finishedMs} FROM projects WHERE slug = 'demo-largo';`
				);
			}
		}
	}

	// Evento de cambio de fecha en Expediente clínico (dentro de los últimos 30 días, T70)
	statements.push(
		`INSERT INTO events (id, project_id, spec_id, stage_name, type, detail_json, snapshot_id, created_at) SELECT 'seed-ev-date-expediente', id, NULL, ${q(d('Expediente clínico'))}, 'date_changed', '{"from":"2026-12-18","to":"2027-01-15"}', NULL, ${dateChangedMs} FROM projects WHERE slug = 'demo-largo';`
	);

	// 13 semanas de `demo-largo` en `project_days`
	for (const entry of largoHistory) {
		const recordedMs = entry.day === today ? nowMs : dayNoonMs(entry.day);
		statements.push(
			`INSERT INTO project_days (project_id, day, stages_json, recorded_at) SELECT id, ${q(entry.day)}, ${q(JSON.stringify(entry.state))}, ${recordedMs} FROM projects WHERE slug = 'demo-largo';`
		);
	}

	return statements.join('\n');
}

/** Aplica los datos históricos y `demo-largo` a la D1 local mediante `wrangler d1 execute --file`. */
export function seedHistoryData(now = new Date()): void {
	const dir = mkdtempSync(path.join(tmpdir(), 'avances-history-'));
	const file = path.join(dir, 'history.sql');
	try {
		writeFileSync(file, buildDemoHistorySql(now));
		execFileSync(WRANGLER, ['d1', 'execute', 'DB', '--local', '--file', file], {
			cwd: PORTAL_DIR,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'pipe']
		});
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}
