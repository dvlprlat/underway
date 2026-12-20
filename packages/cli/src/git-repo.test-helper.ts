// Helper de pruebas (no es una prueba): repos de git temporales en os.tmpdir() con commits
// deterministas y, si se pide, un remoto `origin` local (repo bare) para tener `origin/main` y
// `origin/HEAD`. CI corre en `ubuntu-latest`, que trae git; en local también hace falta git.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Autor y fechas fijos; sin la configuración global del usuario (firmas, hooks, etc.).
const GIT_ENV = {
	...process.env,
	GIT_AUTHOR_NAME: 'Prueba',
	GIT_AUTHOR_EMAIL: 'prueba@example.com',
	GIT_COMMITTER_NAME: 'Prueba',
	GIT_COMMITTER_EMAIL: 'prueba@example.com',
	GIT_AUTHOR_DATE: '2026-12-08T12:00:00Z',
	GIT_COMMITTER_DATE: '2026-12-08T12:00:00Z',
	GIT_CONFIG_GLOBAL: '/dev/null',
	GIT_CONFIG_NOSYSTEM: '1'
};

export class TempRepo {
	readonly dir: string;
	private readonly root: string;
	private remoteDir: string | null = null;

	private constructor(root: string, defaultBranch: string) {
		this.root = root;
		this.dir = path.join(root, 'repo');
		mkdirSync(this.dir);
		this.git('init', '-q', '-b', defaultBranch);
	}

	/** Repo vacío con la rama principal `defaultBranch` (por defecto `main`). */
	static create(defaultBranch = 'main'): TempRepo {
		return new TempRepo(mkdtempSync(path.join(tmpdir(), 'avances-git-')), defaultBranch);
	}

	git(...args: string[]): string {
		return execFileSync('git', args, {
			cwd: this.dir,
			env: GIT_ENV,
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'pipe']
		}).trim();
	}

	write(rel: string, content: string): this {
		const file = path.join(this.dir, rel);
		mkdirSync(path.dirname(file), { recursive: true });
		writeFileSync(file, content);
		return this;
	}

	remove(rel: string): this {
		rmSync(path.join(this.dir, rel), { recursive: true, force: true });
		return this;
	}

	/** `git add -A` y commit; devuelve el sha completo. */
	commit(message: string): string {
		this.git('add', '-A');
		this.git('commit', '-q', '--allow-empty', '-m', message);
		return this.head();
	}

	head(): string {
		return this.git('rev-parse', 'HEAD');
	}

	checkout(branch: string, create = false): this {
		this.git('checkout', '-q', ...(create ? ['-b'] : []), branch);
		return this;
	}

	merge(branch: string): string {
		this.git('merge', '-q', '--no-ff', '-m', `Merge ${branch}`, branch);
		return this.head();
	}

	/** Crea `origin` (repo bare local), sube la rama actual y fija `origin/HEAD` a `defaultBranch`. */
	addRemote(defaultBranch = 'main'): this {
		this.remoteDir = path.join(this.root, 'origin.git');
		execFileSync('git', ['init', '-q', '--bare', '-b', defaultBranch, this.remoteDir], {
			env: GIT_ENV
		});
		this.git('remote', 'add', 'origin', this.remoteDir);
		this.push(defaultBranch);
		this.git('remote', 'set-head', 'origin', defaultBranch);
		return this;
	}

	/** `git push origin <rama>` (actualiza `origin/<rama>`). */
	push(branch: string): this {
		this.git('push', '-q', 'origin', `${branch}:${branch}`);
		return this;
	}

	dispose(): void {
		rmSync(this.root, { recursive: true, force: true });
	}
}
