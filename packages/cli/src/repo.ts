// Lectura del repo del cliente desde el disco: `.avances.yml` y `specs/`. El parseo y la validación
// de `.avances.yml` (`parseAvancesYaml`, YAML 1.2 con `yaml`, research R2) y la lectura de cada spec son
// de @avances/core (spec 009: el portal usa las mismas funciones con la App de GitHub).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { CONFIG_FILE, parseAvancesYaml, type ConfigParse, type SpecSources } from '@avances/core';

export { CONFIG_FILE };
export const SPECS_DIR = 'specs';

export type ConfigResult = ConfigParse;

/** Lee y valida `.avances.yml` de `cwd`. Nunca lanza por errores del archivo. */
export function readConfig(cwd: string): ConfigResult {
	const file = path.join(cwd, CONFIG_FILE);
	if (!existsSync(file)) {
		return {
			ok: false,
			declaredIds: [],
			errors: [
				`No existe ${CONFIG_FILE} en la raíz del repo (${cwd}). Copia templates/avances.yml del portal a la raíz y ajústalo.`
			]
		};
	}
	return parseAvancesYaml(readFileSync(file, 'utf8'));
}

/** Directorios directos de `specs/`, sin los que empiezan con punto. `[]` si no existe `specs/`. */
export function listSpecDirs(cwd: string): string[] {
	const dir = path.join(cwd, SPECS_DIR);
	if (!existsSync(dir)) return [];
	return readdirSync(dir, { withFileTypes: true })
		.filter((d) => !d.name.startsWith('.') && isDirectory(dir, d))
		.map((d) => d.name)
		.sort();
}

function isDirectory(
	parent: string,
	entry: { name: string; isDirectory(): boolean; isSymbolicLink(): boolean }
) {
	if (entry.isDirectory()) return true;
	return entry.isSymbolicLink() && statSync(path.join(parent, entry.name)).isDirectory();
}

const readIfExists = (file: string): string | null =>
	existsSync(file) && statSync(file).isFile() ? readFileSync(file, 'utf8') : null;

/** Contenido de `spec.md`, `plan.md` y `tasks.md` de un spec; `null` si su carpeta no existe. */
export function readSpecSources(cwd: string, id: string): SpecSources | null {
	const dir = path.join(cwd, SPECS_DIR, id);
	if (!existsSync(dir) || !statSync(dir).isDirectory()) return null;
	return {
		id,
		specMd: readIfExists(path.join(dir, 'spec.md')),
		planMd: readIfExists(path.join(dir, 'plan.md')),
		tasksMd: readIfExists(path.join(dir, 'tasks.md'))
	};
}
