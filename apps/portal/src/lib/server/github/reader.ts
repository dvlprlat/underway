// Lector de un repo de GitHub (spec 009, R4, R5, T109, T122). Es el único módulo que baja contenido de
// un repo, y solo puede bajar dos cosas: `.avances.yml` y `specs/<id>/tasks.md` del árbol ya leído.
// `readBlob` no acepta rutas: la ruta y el SHA salen del árbol (FR-015). De `spec.md` y `plan.md` basta
// saber que existen, y eso lo dice el árbol.
//
// Cerrar en vez de adivinar (T122): enlaces simbólicos y submódulos donde el portal tendría que leer
// hacen fallar la lectura con `unsupported_entry` (el CLI sigue enlaces; la App no puede resolverlos sin
// leer otras rutas, y ocultar un spec rompería la regla 2).
import { z } from 'zod';
import { MAX_BODY_BYTES } from '#lib/server/ingest/body.js';
import { GithubError, repoPath, type GithubClient } from './client.js';
import { ReadFailure } from './errors.js';

export const CONFIG_PATH = '.avances.yml';
export const SPECS_DIR = 'specs';
/** Tope por archivo: el mismo que el del envío por token (1 MB). */
export const MAX_FILE_BYTES = MAX_BODY_BYTES;

const FILE_MODES = new Set(['100644', '100755']);
const SYMLINK = '120000';
const SUBMODULE = '160000';

export interface BlobRef {
	path: string;
	sha: string;
	size: number | null;
}

export interface SpecFolder {
	/** SHA del árbol `specs/<id>`: cambia si cambia cualquier archivo de la carpeta (R4). */
	treeSha: string;
	hasSpec: boolean;
	hasPlan: boolean;
	tasks: BlobRef | null;
}

export interface CommitReading {
	repoFullName: string;
	commit: string;
	/** Entrada de `.avances.yml`; `null` si no existe. */
	config: BlobRef | null;
	/** Carpetas directas de `specs/` (sin las que empiezan con punto), por id. */
	specs: Map<string, SpecFolder>;
	/** Rutas que la App no puede leer (enlaces simbólicos, submódulos, un directorio como `tasks.md`). */
	unsupported: string[];
}

/** Cómo bajar el contenido de una lectura. Fuera del objeto, para que el token no viaje con él. */
const sources = new WeakMap<CommitReading, { client: GithubClient; token: string }>();

const commitSchema = z.object({ sha: z.string(), tree: z.object({ sha: z.string() }) });
const treeSchema = z.object({
	tree: z.array(
		z.object({
			path: z.string(),
			mode: z.string(),
			type: z.string(),
			sha: z.string(),
			size: z.number().optional()
		})
	),
	truncated: z.boolean().optional()
});

/**
 * Lee la estructura de un commit con tres peticiones (R4): el commit (árbol raíz), el árbol raíz sin
 * `recursive` y el árbol de `specs` con `recursive`. No baja ningún archivo.
 */
export async function readCommit(
	client: GithubClient,
	token: string,
	repoFullName: string,
	sha: string
): Promise<CommitReading> {
	const base = repoPath(repoFullName);
	const commit = await client.json(`${base}/git/commits/${encodeURIComponent(sha)}`, commitSchema, {
		token
	});
	const root = await client.json(
		`${base}/git/trees/${encodeURIComponent(commit.tree.sha)}`,
		treeSchema,
		{ token }
	);
	if (root.truncated) throw new ReadFailure('tree_truncated');

	const reading: CommitReading = {
		repoFullName,
		commit: commit.sha,
		config: null,
		specs: new Map(),
		unsupported: []
	};
	sources.set(reading, { client, token });

	const configEntry = root.tree.find((e) => e.path === CONFIG_PATH);
	if (configEntry) {
		if (configEntry.type === 'blob' && FILE_MODES.has(configEntry.mode)) {
			reading.config = { path: CONFIG_PATH, sha: configEntry.sha, size: configEntry.size ?? null };
		} else {
			reading.unsupported.push(CONFIG_PATH);
		}
	}

	const specsEntry = root.tree.find((e) => e.path === SPECS_DIR);
	if (!specsEntry) return reading;
	if (specsEntry.type !== 'tree') {
		reading.unsupported.push(SPECS_DIR);
		return reading;
	}

	const specsTree = await client.json(
		`${base}/git/trees/${encodeURIComponent(specsEntry.sha)}?recursive=1`,
		treeSchema,
		{ token }
	);
	if (specsTree.truncated) throw new ReadFailure('tree_truncated');

	const folders = new Map<string, SpecFolder>();
	for (const entry of specsTree.tree) {
		const [id, ...rest] = entry.path.split('/');
		if (!id || id.startsWith('.')) continue;
		const path = `${SPECS_DIR}/${entry.path}`;
		if (rest.length === 0) {
			if (entry.type === 'tree') {
				folders.set(id, { treeSha: entry.sha, hasSpec: false, hasPlan: false, tasks: null });
			} else if (entry.mode === SYMLINK || entry.mode === SUBMODULE || entry.type === 'commit') {
				reading.unsupported.push(path);
			}
			// Un archivo suelto en specs/ no es un spec (igual que el CLI).
			continue;
		}
		if (rest.length !== 1) continue;
		const folder = folders.get(id);
		if (!folder) continue;
		const name = rest[0];
		if (name === 'spec.md' && entry.type === 'blob') folder.hasSpec = true;
		if (name === 'plan.md' && entry.type === 'blob') folder.hasPlan = true;
		if (name === 'tasks.md') {
			if (entry.type === 'blob' && FILE_MODES.has(entry.mode)) {
				folder.tasks = { path, sha: entry.sha, size: entry.size ?? null };
			} else {
				// Submódulo, directorio o enlace: existe, pero no es un archivo que se pueda leer (T122).
				reading.unsupported.push(path);
			}
		}
	}
	reading.specs = new Map([...folders].sort(([a], [b]) => a.localeCompare(b)));
	return reading;
}

/**
 * Baja `.avances.yml` (`'config'`) o el `tasks.md` de un spec (`{ specId }`) del árbol leído, como
 * blob por su SHA y en crudo. A lo más 1 MB (`file_too_large`). Cualquier otra cosa es un error de
 * programación y no pide nada.
 */
export async function readBlob(
	reading: CommitReading,
	target: 'config' | { specId: string }
): Promise<string> {
	const ref = target === 'config' ? reading.config : reading.specs.get(target.specId)?.tasks;
	const source = sources.get(reading);
	if (!ref || !source) throw new Error('readBlob: el archivo no está en el árbol leído');
	if (ref.size !== null && ref.size > MAX_FILE_BYTES) {
		throw new ReadFailure('file_too_large', { files: [ref.path] });
	}
	let bytes: Uint8Array;
	try {
		bytes = await source.client.raw(
			`${repoPath(reading.repoFullName)}/git/blobs/${encodeURIComponent(ref.sha)}`,
			{ token: source.token, maxBytes: MAX_FILE_BYTES }
		);
	} catch (error) {
		if (error instanceof GithubError && error.kind === 'too_large') {
			throw new ReadFailure('file_too_large', { files: [ref.path] });
		}
		throw error;
	}
	// Como `readFileSync(…, 'utf8')` del CLI: sin quitar el BOM y sin fallar ante bytes inválidos.
	return new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
}

/** Lo que importa de un aviso de push para elegir la base. */
export interface PushRef {
	ref: string;
	before: string;
	after: string;
	created: boolean;
	deleted: boolean;
	forced: boolean;
}

export type BaseChoice =
	/** Etiqueta o rama borrada: nada que leer. */
	| { kind: 'ignore' }
	/** Sin base posible: lectura completa de esa rama (`full: true`, como el CLI sin base). */
	| { kind: 'full'; branch: string }
	/** Push a la rama principal cuya base común es el propio commit: nada cambió. */
	| { kind: 'unchanged'; branch: string }
	| { kind: 'base'; branch: string; sha: string; source: 'before' | 'merge_base' };

const ZEROS = /^0+$/;
const compareSchema = z.object({ merge_base_commit: z.object({ sha: z.string() }) });
const commitExistsSchema = z.object({ sha: z.string() });

function isNotFound(error: unknown): boolean {
	return error instanceof GithubError && error.kind === 'not_found';
}

/**
 * Base de comparación de un push (R4, equivalencias de T102):
 * - `ref` que no es `refs/heads/*` o `deleted` → nada;
 * - push normal → `before`, si el commit existe;
 * - `created`, `forced` o `before` inexistente → base común con la rama principal
 *   (`compare/{principal}...{after}`);
 * - sin base común (`404`/`422`) → lectura completa de la rama;
 * - rama principal con base común = `after` → sin cambios (igual que el CLI en `main`).
 */
export async function chooseBase(
	client: GithubClient,
	token: string,
	repoFullName: string,
	push: PushRef,
	defaultBranch: string
): Promise<BaseChoice> {
	if (!push.ref.startsWith('refs/heads/') || push.deleted) return { kind: 'ignore' };
	const branch = push.ref.slice('refs/heads/'.length);
	const base = repoPath(repoFullName);

	if (!push.created && !push.forced && !ZEROS.test(push.before)) {
		try {
			await client.json(
				`${base}/git/commits/${encodeURIComponent(push.before)}`,
				commitExistsSchema,
				{ token }
			);
			return { kind: 'base', branch, sha: push.before, source: 'before' };
		} catch (error) {
			// `before` ya no existe (force-push sin la marca, historia reescrita): base común.
			if (!isNotFound(error)) throw error;
		}
	}

	let mergeBase: string;
	try {
		const head = defaultBranch.split('/').map(encodeURIComponent).join('/');
		const result = await client.json(
			`${base}/compare/${head}...${encodeURIComponent(push.after)}`,
			compareSchema,
			{ token }
		);
		mergeBase = result.merge_base_commit.sha;
	} catch (error) {
		if (isNotFound(error)) return { kind: 'full', branch };
		throw error;
	}
	if (mergeBase === push.after && branch === defaultBranch) return { kind: 'unchanged', branch };
	return { kind: 'base', branch, sha: mergeBase, source: 'merge_base' };
}
