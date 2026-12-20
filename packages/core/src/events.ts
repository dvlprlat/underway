// Cambios entre el estado guardado y el recibido (§5.1, data-model.md §4 y §5). Funciones puras: el
// portal las usa para armar las filas de `events` y el cambio de estado del proyecto.
import type { AvancesConfig } from './config.ts';
import type { SpecStatus } from './status.ts';

export const EVENT_TYPES = [
	'tasks_added',
	'tasks_removed',
	'status_changed',
	'date_changed'
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** Formas de `events.detail_json` (contrato para 006, §6). */
export type EventDraft =
	| {
			type: 'tasks_added' | 'tasks_removed';
			specId: string;
			stageName: null;
			detail: { from: number; to: number };
	  }
	| {
			type: 'status_changed';
			specId: string;
			stageName: null;
			detail: { from: SpecStatus; to: SpecStatus };
	  }
	| {
			type: 'date_changed';
			specId: null;
			stageName: string;
			detail: { from: string; to: string | null };
	  };

export interface SpecSnapshot {
	id: string;
	status: SpecStatus;
	total: number;
}

/**
 * Eventos de un spec, en orden: `tasks_*` antes que `status_changed`. Sin estado guardado (`prev`
 * null) el estado anterior es `not_started` y el total anterior 0, así que nunca hay `tasks_added`
 * (T22).
 */
export function diffSpec(prev: SpecSnapshot | null, next: SpecSnapshot): EventDraft[] {
	const events: EventDraft[] = [];
	const prevTotal = prev?.total ?? 0;
	const prevStatus: SpecStatus = prev?.status ?? 'not_started';
	if (next.total > prevTotal && prevTotal > 0) {
		events.push({
			type: 'tasks_added',
			specId: next.id,
			stageName: null,
			detail: { from: prevTotal, to: next.total }
		});
	} else if (next.total < prevTotal) {
		events.push({
			type: 'tasks_removed',
			specId: next.id,
			stageName: null,
			detail: { from: prevTotal, to: next.total }
		});
	}
	if (next.status !== prevStatus) {
		events.push({
			type: 'status_changed',
			specId: next.id,
			stageName: null,
			detail: { from: prevStatus, to: next.status }
		});
	}
	return events;
}

/**
 * `date_changed` por etapa (identificada por `nombre`) cuya fecha cambió de un valor a otro o se
 * quitó. Poner la primera fecha no genera evento (T42); la primera config tampoco.
 */
export function diffStageDates(
	prevConfig: AvancesConfig | null,
	nextConfig: AvancesConfig
): EventDraft[] {
	if (!prevConfig) return [];
	const prevDates = new Map(prevConfig.etapas.map((e) => [e.nombre, e.fecha_estimada]));
	const events: EventDraft[] = [];
	for (const etapa of nextConfig.etapas) {
		const from = prevDates.get(etapa.nombre);
		if (from === undefined) continue;
		const to = etapa.fecha_estimada ?? null;
		if (to !== from) {
			events.push({
				type: 'date_changed',
				specId: null,
				stageName: etapa.nombre,
				detail: { from, to }
			});
		}
	}
	return events;
}

/**
 * Cambio de estado del proyecto por la config recibida (T41): solo si su `estado` es distinto del de
 * la config guardada antes, o si no había. `finish` → `finished` con `closed_at`; `reopen` →
 * `active` sin `closed_at`.
 */
export function projectStatusChange(
	prevConfig: AvancesConfig | null,
	nextConfig: AvancesConfig
): 'finish' | 'reopen' | null {
	if (prevConfig && prevConfig.estado === nextConfig.estado) return null;
	return nextConfig.estado === 'terminado' ? 'finish' : 'reopen';
}
