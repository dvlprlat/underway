// Git en el CLI (§4.1, research R7): elección del commit base, diff y datos del commit, con
// child_process y sin librerías.
import { execFileSync } from 'node:child_process';
import { CONFIG_FILE, SPECS_DIR } from './repo.ts';

type Env = Readonly<Record<string, string | undefined>>;

/** Error de git que se muestra tal cual a la persona (en español). */
export class GitError extends Error {}

export function git(cwd: string, args: readonly string[]): string {
	try {
		return execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
			cwd,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'pipe']
		}).trim();
	} catch (error) {
		if ((error as { code?: string }).code === 'ENOENT') {
			throw new GitError('No se encontró git. Instálalo o revisa el PATH.');
		}
		throw error;
	}
}

function tryGit(cwd: string, args: readonly string[]): string | null {
	try {
		return git(cwd, args);
	} catch (error) {
		if (error instanceof GitError) throw error;
		return null;
	}
}

const short = (sha: string) => sha.slice(0, 7);
const ZEROS = /^0+$/;

export function commitExists(cwd: string, sha: string): boolean {
	return tryGit(cwd, ['cat-file', '-e', `${sha}^{commit}`]) !== null;
}

/** Rama principal: `AVANCES_DEFAULT_BRANCH`, luego `origin/HEAD`, luego `main` (§4.1). */
export function defaultBranch(cwd: string, env: Env): { name: string; source: string } {
	const fromEnv = env.AVANCES_DEFAULT_BRANCH?.trim();
	if (fromEnv) return { name: fromEnv, source: 'AVANCES_DEFAULT_BRANCH' };
	const head = tryGit(cwd, ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD']);
	if (head) return { name: head.replace(/^origin\//, ''), source: 'origin/HEAD' };
	return { name: 'main', source: 'valor por defecto' };
}

export interface BaseChoice {
	/** Commit base completo, o `null` si no hay base posible (se envía todo). */
	sha: string | null;
	/** Cómo se eligió, una línea por paso, para stderr. */
	notes: string[];
}

/** Cadena de §4.1: `--base`, `GITHUB_EVENT_BEFORE`, merge-base con la rama principal, nada. */
export function chooseBase(cwd: string, env: Env, explicit: string | null): BaseChoice {
	const notes: string[] = [];
	if (explicit) {
		const sha = tryGit(cwd, ['rev-parse', '--verify', '--quiet', `${explicit}^{commit}`]);
		if (!sha) throw new GitError(`El commit de --base no existe en este clon: ${explicit}`);
		notes.push(`Base: --base ${short(sha)}`);
		return { sha, notes };
	}

	const before = env.GITHUB_EVENT_BEFORE?.trim();
	if (before && !ZEROS.test(before)) {
		if (commitExists(cwd, before)) {
			const sha = git(cwd, ['rev-parse', `${before}^{commit}`]);
			notes.push(`Base: GITHUB_EVENT_BEFORE ${short(sha)}`);
			return { sha, notes };
		}
		notes.push(
			`GITHUB_EVENT_BEFORE ${short(before)} no existe en este clon (¿force-push o clon superficial?): se descarta.`
		);
	}

	const branch = defaultBranch(cwd, env);
	const remoteRef = `origin/${branch.name}`;
	const mergeBase = tryGit(cwd, ['rev-parse', '--verify', '--quiet', `refs/remotes/${remoteRef}`])
		? tryGit(cwd, ['merge-base', 'HEAD', remoteRef])
		: null;
	if (mergeBase) {
		notes.push(
			`Base: merge-base con ${remoteRef} (${short(mergeBase)}; rama principal por ${branch.source})`
		);
		return { sha: mergeBase, notes };
	}
	notes.push(`Sin base: no hay ${remoteRef} en este clon, así que se envían todos los specs.`);
	return { sha: null, notes };
}

export interface ChangedPaths {
	/** Ids de spec (carpeta directa de `specs/`) con cambios, ordenados y sin repetir. */
	specIds: string[];
	configChanged: boolean;
}

/** `git diff --name-only --no-renames <base> HEAD -- specs/ .avances.yml` (§4.1, R7). */
export function changedPaths(cwd: string, base: string): ChangedPaths {
	const out = git(cwd, [
		'diff',
		'--name-only',
		'--no-renames',
		'--relative',
		base,
		'HEAD',
		'--',
		`${SPECS_DIR}/`,
		CONFIG_FILE
	]);
	const ids = new Set<string>();
	let configChanged = false;
	for (const file of out.split('\n').filter(Boolean)) {
		if (file === CONFIG_FILE) {
			configChanged = true;
			continue;
		}
		const parts = file.split('/');
		// specs/<id>/<archivo>: un archivo suelto en specs/ no es un spec.
		if (parts[0] === SPECS_DIR && parts.length >= 3 && parts[1] && !parts[1].startsWith('.')) {
			ids.add(parts[1]);
		}
	}
	return { specIds: [...ids].sort(), configChanged };
}

/** Rama del envío: `GITHUB_REF_NAME` (Actions) o la rama actual. */
export function currentBranch(cwd: string, env: Env): string {
	const fromEnv = env.GITHUB_REF_NAME?.trim();
	if (fromEnv) return fromEnv;
	return git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']);
}

/** Commit actual completo; error claro si no es un repo de git o no tiene commits. */
export function headCommit(cwd: string): string {
	const sha = tryGit(cwd, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']);
	if (sha) return sha;
	const inside = tryGit(cwd, ['rev-parse', '--is-inside-work-tree']);
	throw new GitError(
		inside === 'true'
			? 'El repo no tiene commits todavía: haz el primer commit y vuelve a correr push.'
			: 'Este directorio no es un repo de git: push necesita la historia de git.'
	);
}
