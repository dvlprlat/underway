// Parser de `tasks.md` (§3.1). Devuelve el texto y la fase crudos: la limpieza (§3.2) y el recorte
// de la fase los aplican `readSpec` y el saneado del portal.

export interface TaskItem {
	text: string;
	done: boolean;
	phase: string | null;
}

const TASK_LINE = /^- \[( |x|X)\] (.+)$/;
const PHASE_LINE = /^## (.+)$/;
const FENCE = /^(`{3,}|~{3,})/;

export function parseTasks(md: string): TaskItem[] {
	const items: TaskItem[] = [];
	let phase: string | null = null;
	// Marca de apertura del bloque de código actual (``` o ~~~, con su largo), o null fuera de él.
	let fence: string | null = null;

	for (const rawLine of md.split(/\r?\n/)) {
		const line = rawLine.trim();
		const fenceMatch = FENCE.exec(line);
		if (fenceMatch) {
			const marker = fenceMatch[1]!;
			if (fence === null) {
				fence = marker;
				continue;
			}
			// Cierra solo una marca del mismo carácter, al menos igual de larga y sin texto detrás.
			if (marker[0] === fence[0] && marker.length >= fence.length && line === marker) {
				fence = null;
			}
			continue;
		}
		if (fence !== null) continue;

		const heading = PHASE_LINE.exec(line);
		if (heading) {
			phase = heading[1]!.trim();
			continue;
		}
		const task = TASK_LINE.exec(line);
		if (task) {
			items.push({ text: task[2]!, done: task[1] !== ' ', phase });
		}
	}
	return items;
}
