// Datos de prueba de 004 (config y estados de specs) encima de los de 002. Viven fuera de
// `testing/` por el acuerdo C6 con 005. El repo de ejemplo de la prueba de navegador
// (`e2e/fixtures/demo-repo/`) tiene las mismas etapas que `sampleConfig()`.
import {
	avancesConfigSchema,
	newId,
	type AvancesConfigInput,
	type EventDraft,
	type PayloadTaskItem,
	type SpecStatus
} from '@avances/core';

export interface SpecStateRow {
	specId: string;
	status: SpecStatus;
	total: number;
	done: number;
	updatedAt: Date;
	/** Texto de las tareas (006); sin él, `NULL` como en un spec técnico. */
	itemsJson?: string | null;
}

/**
 * Tres etapas: con fecha estimada, sin fecha y sin tareas contables. Con `SAMPLE_STATES` los specs
 * quedan en los cinco estados y uno de ellos es técnico.
 */
export function sampleConfig(proyecto = 'demo'): AvancesConfigInput {
	return {
		proyecto,
		etapas: [
			{
				nombre: 'Base del sitio',
				fecha_estimada: '2026-12-20',
				specs: [
					{ id: '001-base', titulo: 'Preparar el servidor y la base de datos', tecnico: true },
					{ id: '002-catalogo', titulo: 'Catálogo de productos' }
				]
			},
			{
				nombre: 'Venta en línea',
				specs: [
					{ id: '003-carrito', titulo: 'Carrito de compras' },
					{ id: '004-pagos', titulo: 'Pagos con tarjeta' },
					{ id: '005-envios', titulo: 'Envíos a domicilio' }
				]
			},
			{
				nombre: 'Después del lanzamiento',
				fecha_estimada: '2027-02-15',
				specs: [
					{ id: '006-reportes', titulo: 'Reportes de ventas' },
					{ id: '007-app', titulo: 'Aplicación para el teléfono' }
				]
			}
		]
	};
}

/**
 * Estados de `sampleConfig()`: etapa 1 con 8 de 9 (el técnico aporta 3 de 4), etapa 2 con 8 de 20 y
 * un spec pendiente, etapa 3 sin tareas contables. `007-app` no tiene fila: "Por iniciar".
 * Proyecto: 16 de 29 (55%).
 */
export const SAMPLE_STATES: readonly Omit<SpecStateRow, 'updatedAt'>[] = [
	{ specId: '001-base', status: 'in_progress', total: 4, done: 3 },
	{ specId: '002-catalogo', status: 'done', total: 5, done: 5 },
	{ specId: '003-carrito', status: 'in_progress', total: 10, done: 5 },
	{ specId: '004-pagos', status: 'in_progress', total: 10, done: 3 },
	{ specId: '005-envios', status: 'defining', total: 0, done: 0 },
	{ specId: '006-reportes', status: 'planned', total: 0, done: 0 }
];

/** `total` tareas de ejemplo como las guarda la ingesta; las primeras `done`, hechas. */
export function sampleItems(total: number, done: number): PayloadTaskItem[] {
	return Array.from({ length: total }, (_, i) => ({
		text: `Tarea de ejemplo ${i + 1}`,
		done: i < done,
		phase: 'Fase 1: Preparación'
	}));
}

/** Guarda la config como lo hace la ingesta: la salida de `avancesConfigSchema`. */
export async function setProjectConfig(
	db: D1Database,
	projectId: string,
	config: AvancesConfigInput,
	receivedAt: Date
): Promise<void> {
	await db
		.prepare('UPDATE projects SET config_json = ?, config_received_at = ? WHERE id = ?')
		.bind(JSON.stringify(avancesConfigSchema.parse(config)), receivedAt.getTime(), projectId)
		.run();
}

/** Crea o reemplaza el estado vigente de un spec. */
export async function setSpecState(
	db: D1Database,
	projectId: string,
	{ specId, status, total, done, updatedAt, itemsJson = null }: SpecStateRow
): Promise<void> {
	await db
		.prepare(
			`INSERT INTO spec_states
			   (project_id, spec_id, status, tasks_total, tasks_done, items_json, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT (project_id, spec_id) DO UPDATE SET status = excluded.status,
			   tasks_total = excluded.tasks_total, tasks_done = excluded.tasks_done,
			   items_json = excluded.items_json, updated_at = excluded.updated_at`
		)
		.bind(projectId, specId, status, total, done, itemsJson, updatedAt.getTime())
		.run();
}

/** Inserta un evento como los de la ingesta, recibido en `createdAt`. */
export async function insertEvent(
	db: D1Database,
	projectId: string,
	{ type, specId, stageName, detail }: EventDraft,
	createdAt: Date
): Promise<void> {
	await db
		.prepare(
			`INSERT INTO events (id, project_id, spec_id, stage_name, type, detail_json, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`
		)
		.bind(newId(), projectId, specId, stageName, type, JSON.stringify(detail), createdAt.getTime())
		.run();
}
