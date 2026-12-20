// Errores de validación en español con la ruta del campo (FR-001, contracts/core-api.md).
// Traduce los issues de zod 4 por su `code`. Los issues `custom` (de `refine`/`superRefine`) ya
// traen el mensaje en español desde los esquemas de core, así que se usan tal cual.
import type { z } from 'zod';

export interface FormattedIssue {
	/** Ruta del campo, p. ej. `etapas[1].specs[0].id`; `''` para la raíz. */
	path: string;
	message: string;
}

type Issue = z.core.$ZodIssue;

/** `['etapas', 1, 'specs', 0, 'id']` → `etapas[1].specs[0].id`. */
export function formatPath(path: readonly PropertyKey[]): string {
	let out = '';
	for (const segment of path) {
		if (typeof segment === 'number') out += `[${segment}]`;
		else out += out === '' ? String(segment) : `.${String(segment)}`;
	}
	return out;
}

const TYPE_NAMES: Record<string, string> = {
	string: 'texto',
	number: 'un número',
	int: 'un número entero',
	boolean: 'true o false',
	array: 'una lista',
	object: 'un objeto',
	null: 'null',
	date: 'una fecha'
};

const FORMAT_NAMES: Record<string, string> = {
	date: 'fecha inválida: usa AAAA-MM-DD con una fecha que exista',
	datetime: 'fecha y hora inválidas: usa ISO 8601 (AAAA-MM-DDTHH:MM:SSZ)',
	regex: 'formato inválido'
};

function isMissing(issue: Issue): boolean {
	if ('input' in issue && issue.input === undefined) return true;
	return issue.message.includes('received undefined');
}

function translate(issue: Issue): string {
	switch (issue.code) {
		case 'custom':
			return issue.message;
		case 'invalid_type':
			if (isMissing(issue)) return 'es obligatorio';
			return `debe ser ${TYPE_NAMES[issue.expected] ?? issue.expected}`;
		case 'too_small': {
			const min = Number(issue.minimum);
			if (issue.origin === 'string') {
				return min <= 1 ? 'no puede estar vacío' : `debe tener al menos ${min} caracteres`;
			}
			if (issue.origin === 'array') {
				return min === 1
					? 'debe tener al menos un elemento'
					: `debe tener al menos ${min} elementos`;
			}
			return issue.inclusive === false ? `debe ser mayor que ${min}` : `debe ser ${min} o más`;
		}
		case 'too_big': {
			const max = Number(issue.maximum);
			if (issue.origin === 'string') return `debe tener como máximo ${max} caracteres`;
			if (issue.origin === 'array') return `debe tener como máximo ${max} elementos`;
			return issue.inclusive === false ? `debe ser menor que ${max}` : `debe ser ${max} o menos`;
		}
		case 'invalid_format':
			return FORMAT_NAMES[issue.format] ?? 'formato inválido';
		case 'invalid_value': {
			const values = issue.values.map((v) => JSON.stringify(v)).join(', ');
			return issue.values.length === 1 ? `debe ser ${values}` : `debe ser uno de: ${values}`;
		}
		case 'unrecognized_keys':
			return issue.keys.length === 1
				? `clave desconocida: ${issue.keys[0]}`
				: `claves desconocidas: ${issue.keys.join(', ')}`;
		case 'not_multiple_of':
			return `debe ser múltiplo de ${issue.divisor}`;
		case 'invalid_union':
		case 'invalid_key':
		case 'invalid_element':
			return 'valor inválido';
		default:
			return 'valor inválido';
	}
}

/** Traduce los issues de zod 4 a `{ path, message }` en español, en el mismo orden. */
export function formatIssues(issues: readonly Issue[]): FormattedIssue[] {
	return issues.map((issue) => ({ path: formatPath(issue.path), message: translate(issue) }));
}

/** Una línea por issue: `ruta: mensaje` (o solo el mensaje si es de la raíz). */
export function issuesToLines(issues: readonly FormattedIssue[]): string[] {
	return issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message));
}
