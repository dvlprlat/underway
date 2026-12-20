// Lectura de `.avances.yml` desde su texto (spec 009, R1): YAML 1.2 con `yaml` y validación con
// `avancesConfigSchema`. La usan el CLI (`readConfig`, que lee el archivo del disco) y el portal (la
// App de GitHub, que lo baja del repo). Los mensajes son los mismos que daba el CLI desde 003.
import { parseDocument } from 'yaml';
import { avancesConfigSchema, type AvancesConfig } from './config.ts';
import { formatIssues, issuesToLines } from './issues.ts';

export const CONFIG_FILE = '.avances.yml';

export type ConfigParse =
	| { ok: true; config: AvancesConfig }
	| {
			ok: false;
			/** Líneas en español, listas para mostrar (YAML roto o config fuera del esquema). */
			errors: string[];
			/** Ids de spec legibles aunque el esquema falle (`[]` si el YAML está roto o vacío). */
			declaredIds: string[];
	  };

const YAML_ERRORS: Record<string, string> = {
	DUPLICATE_KEY: 'clave repetida en el mismo bloque',
	BAD_INDENT: 'sangría incorrecta',
	TAB_AS_INDENT: 'usa espacios, no tabuladores, para la sangría',
	MISSING_CHAR: 'falta un carácter de cierre (comillas, ] o })',
	BLOCK_AS_IMPLICIT_KEY: 'bloque usado como clave',
	MULTILINE_IMPLICIT_KEY: 'una clave no puede ocupar varias líneas',
	UNEXPECTED_TOKEN: 'símbolo inesperado',
	BAD_SCALAR_START: 'valor que no puede empezar con ese carácter',
	MULTIPLE_DOCS: 'el archivo debe tener un solo documento YAML'
};

/** Valida el texto de `.avances.yml`. Nunca lanza por errores del archivo. */
export function parseAvancesYaml(text: string): ConfigParse {
	const doc = parseDocument(text, { prettyErrors: true });
	if (doc.errors.length > 0) {
		return {
			ok: false,
			declaredIds: [],
			errors: doc.errors.map((e) => {
				const pos = e.linePos?.[0];
				const where = pos ? `línea ${pos.line}, columna ${pos.col}` : 'sintaxis';
				return `${CONFIG_FILE} ${where}: ${YAML_ERRORS[e.code] ?? `YAML inválido (${e.code})`}`;
			})
		};
	}
	const raw: unknown = doc.toJS();
	if (raw === null || raw === undefined) {
		return { ok: false, declaredIds: [], errors: [`${CONFIG_FILE} está vacío.`] };
	}
	const result = avancesConfigSchema.safeParse(raw);
	if (!result.success) {
		return {
			ok: false,
			declaredIds: declaredIdsOf(raw),
			errors: issuesToLines(formatIssues(result.error.issues))
		};
	}
	return { ok: true, config: result.data };
}

/** Ids de `etapas[].specs[].id` de un archivo que no pasó la validación, sin confiar en su forma. */
export function declaredIdsOf(raw: unknown): string[] {
	const ids: string[] = [];
	const etapas = (raw as { etapas?: unknown } | null)?.etapas;
	if (!Array.isArray(etapas)) return ids;
	for (const etapa of etapas) {
		const specs = (etapa as { specs?: unknown } | null)?.specs;
		if (!Array.isArray(specs)) continue;
		for (const spec of specs) {
			const id = (spec as { id?: unknown } | null)?.id;
			if (typeof id === 'string') ids.push(id);
		}
	}
	return ids;
}
