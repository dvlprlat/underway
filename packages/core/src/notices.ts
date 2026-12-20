// Avisos de la vista del cliente (006, data-model.md §2): lectura defensiva de lo que guardó la
// ingesta (`events.detail_json`, `spec_states.items_json`) y las reglas de T70 a T72. Funciones
// puras y ninguna lanza: una fila rara se ignora, nunca tumba la página del cliente (R5).
import { z } from 'zod';
import { taskItemSchema } from './payload.ts';

/** Una fila de `events` ya leída, sin parsear. `status_changed` no produce avisos (FR-017). */
export interface StoredEvent {
	type: 'tasks_added' | 'tasks_removed' | 'date_changed';
	specId: string | null;
	stageName: string | null;
	detailJson: string;
	createdAt: Date;
}

export interface StageDateNotice {
	/** `removed`: la etapa ya no tiene fecha (FR-009). */
	kind: 'adjusted' | 'removed';
	/** `AAAA-MM-DD`: la fecha antes del primer cambio de la ventana (T70). */
	before: string;
}

export interface TaskChangeNotice {
	/** Mayor que 0: la suma de lo agregado, o de lo quitado, en la ventana (T71). */
	count: number;
	/** Cuándo llegó el cambio más reciente de ese tipo. */
	at: Date;
}

export interface SpecTaskNotices {
	added: TaskChangeNotice | null;
	removed: TaskChangeNotice | null;
}

/** Una tarea como la ve el cliente: sin la fase (FR-014). */
export interface VisibleTask {
	text: string;
	done: boolean;
}

/** Las formas de `detail_json` que escribe `events.ts`. */
const dateDetailSchema = z.object({ from: z.iso.date(), to: z.iso.date().nullable() });
const taskDetailSchema = z.object({ from: z.int().min(0), to: z.int().min(0) });
const storedItemsSchema = z.array(taskItemSchema);

/** `null` si el texto no es JSON o no cumple el esquema. */
function readJson<T>(json: string, schema: z.ZodType<T>): T | null {
	let value: unknown;
	try {
		value = JSON.parse(json);
	} catch {
		return null;
	}
	const result = schema.safeParse(value);
	return result.success ? result.data : null;
}

/** Las tareas guardadas de un spec; `null` si no hay (`NULL`) o no se pueden leer. */
export function parseStoredItems(json: string | null): VisibleTask[] | null {
	if (json === null) return null;
	const items = readJson(json, storedItemsSchema);
	return items && items.map(({ text, done }) => ({ text, done }));
}

/**
 * El aviso de fecha de una etapa (T70). `events` llega filtrado por proyecto y ventana, del más
 * antiguo al más reciente. `currentDate` es la fecha de la config vigente: si es la que había antes
 * del primer cambio, no hay nada que avisar.
 */
export function stageDateNotice(
	events: StoredEvent[],
	stageName: string,
	currentDate: string | null
): StageDateNotice | null {
	for (const event of events) {
		if (event.type !== 'date_changed' || event.stageName !== stageName) continue;
		const detail = readJson(event.detailJson, dateDetailSchema);
		if (!detail) continue;
		// El primero que se puede leer es el más antiguo: él decide.
		if (detail.from === currentDate) return null;
		return { kind: currentDate === null ? 'removed' : 'adjusted', before: detail.from };
	}
	return null;
}

/**
 * Tareas agregadas y quitadas de un spec en la ventana: cada tipo se suma por su lado y nunca se
 * restan entre sí (T71, T72). `events` llega del más antiguo al más reciente.
 */
export function specTaskNotices(events: StoredEvent[], specId: string): SpecTaskNotices {
	const notices: SpecTaskNotices = { added: null, removed: null };
	for (const event of events) {
		if (event.specId !== specId) continue;
		if (event.type !== 'tasks_added' && event.type !== 'tasks_removed') continue;
		const detail = readJson(event.detailJson, taskDetailSchema);
		if (!detail) continue;
		const kind = event.type === 'tasks_added' ? 'added' : 'removed';
		const count = kind === 'added' ? detail.to - detail.from : detail.from - detail.to;
		if (count <= 0) continue;
		notices[kind] = { count: (notices[kind]?.count ?? 0) + count, at: event.createdAt };
	}
	return notices;
}
