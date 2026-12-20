// Lectura de un spec (data-model.md §2): combina el parser (§3.1), la limpieza (§3.2) y el estado
// (§3.3). No lee disco: recibe el contenido de los archivos (`null`/ausente = el archivo no existe).
import { cleanPhase, cleanTaskText } from './clean.ts';
import { deriveSpecStatus, type DerivedSpecStatus, type SpecFiles } from './status.ts';
import { parseTasks, type TaskItem } from './tasks.ts';

export interface SpecReading {
	id: string;
	files: SpecFiles;
	tasks: { total: number; done: number };
	/** Texto limpio (≤ 500) y fase recortada (≤ 300). */
	items: TaskItem[];
	status: DerivedSpecStatus;
}

export interface SpecSources {
	id: string;
	specMd?: string | null;
	planMd?: string | null;
	tasksMd?: string | null;
}

const present = (s: string | null | undefined): s is string => typeof s === 'string';

export function readSpec({ id, specMd, planMd, tasksMd }: SpecSources): SpecReading {
	const files: SpecFiles = {
		spec: present(specMd),
		plan: present(planMd),
		tasks: present(tasksMd)
	};
	const items = present(tasksMd)
		? parseTasks(tasksMd).map((item) => ({
				text: cleanTaskText(item.text),
				done: item.done,
				phase: item.phase === null ? null : cleanPhase(item.phase)
			}))
		: [];
	const total = items.length;
	const done = items.filter((i) => i.done).length;
	return { id, files, tasks: { total, done }, items, status: deriveSpecStatus(files, total, done) };
}
