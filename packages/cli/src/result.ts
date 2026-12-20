/** Resultado de un comando: código de salida y lo que se escribe en stdout y stderr. */
export interface RunResult {
	code: number;
	stdout: string;
	stderr: string;
}

/** Une líneas con salto final; `''` si no hay ninguna. */
export const lines = (items: readonly string[]): string =>
	items.length === 0 ? '' : `${items.join('\n')}\n`;
