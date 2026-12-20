import { afterEach, describe, expect, it } from 'vitest';
import {
	changedPaths,
	chooseBase,
	currentBranch,
	defaultBranch,
	GitError,
	headCommit
} from './git.ts';
import { TempRepo } from './git-repo.test-helper.ts';

const ZEROS = '0000000000000000000000000000000000000000';
const repos: TempRepo[] = [];
const repo = (branch = 'main') => {
	const r = TempRepo.create(branch);
	repos.push(r);
	return r;
};
afterEach(() => {
	while (repos.length) repos.pop()!.dispose();
});

describe('chooseBase (§4.1)', () => {
	it('--base gana y debe existir', () => {
		const r = repo();
		const first = r.write('a.txt', '1').commit('uno');
		r.write('a.txt', '2').commit('dos');
		expect(chooseBase(r.dir, { GITHUB_EVENT_BEFORE: 'x' }, first.slice(0, 7))).toEqual({
			sha: first,
			notes: [`Base: --base ${first.slice(0, 7)}`]
		});
		expect(() => chooseBase(r.dir, {}, 'deadbeef')).toThrow(GitError);
	});

	it('GITHUB_EVENT_BEFORE si existe en el clon', () => {
		const r = repo();
		const first = r.write('a.txt', '1').commit('uno');
		r.write('a.txt', '2').commit('dos');
		expect(chooseBase(r.dir, { GITHUB_EVENT_BEFORE: first }, null).sha).toBe(first);
	});

	it('rama nueva con before en ceros → merge-base con origin/main', () => {
		const r = repo();
		const base = r.write('a.txt', '1').commit('uno');
		r.addRemote();
		r.checkout('003-carrito', true).write('specs/003-carrito/spec.md', '#').commit('spec');
		const choice = chooseBase(r.dir, { GITHUB_EVENT_BEFORE: ZEROS }, null);
		expect(choice.sha).toBe(base);
		expect(choice.notes[0]).toContain('merge-base con origin/main');
	});

	it('commit base inexistente (force-push) → se descarta y sigue con merge-base', () => {
		const r = repo();
		const base = r.write('a.txt', '1').commit('uno');
		r.addRemote();
		r.write('a.txt', '2').commit('dos');
		const choice = chooseBase(r.dir, { GITHUB_EVENT_BEFORE: 'f'.repeat(40) }, null);
		expect(choice.notes[0]).toContain('no existe en este clon');
		expect(choice.sha).toBe(base);
	});

	it('sin remoto ni before → sin base (se envía todo)', () => {
		const r = repo();
		r.write('a.txt', '1').commit('uno');
		const choice = chooseBase(r.dir, {}, null);
		expect(choice.sha).toBeNull();
		expect(choice.notes.at(-1)).toContain('Sin base');
	});

	it('rama principal master por origin/HEAD y por AVANCES_DEFAULT_BRANCH', () => {
		const r = repo('master');
		const base = r.write('a.txt', '1').commit('uno');
		r.addRemote('master');
		r.checkout('feature', true).write('a.txt', '2').commit('dos');
		expect(defaultBranch(r.dir, {})).toEqual({ name: 'master', source: 'origin/HEAD' });
		expect(chooseBase(r.dir, {}, null).sha).toBe(base);
		expect(defaultBranch(r.dir, { AVANCES_DEFAULT_BRANCH: 'develop' }).name).toBe('develop');
		// develop no existe en origin: no hay base.
		expect(chooseBase(r.dir, { AVANCES_DEFAULT_BRANCH: 'develop' }, null).sha).toBeNull();
	});

	it('sin origin/HEAD ni variable, la rama principal es main', () => {
		const r = repo();
		r.write('a.txt', '1').commit('uno');
		expect(defaultBranch(r.dir, {})).toEqual({ name: 'main', source: 'valor por defecto' });
	});

	it('primer push a main con before en ceros → base = HEAD y diff vacío', () => {
		const r = repo();
		r.write('.avances.yml', 'x').write('specs/001-a/spec.md', '#').commit('init');
		r.addRemote();
		const choice = chooseBase(r.dir, { GITHUB_EVENT_BEFORE: ZEROS }, null);
		expect(choice.sha).toBe(r.head());
		expect(changedPaths(r.dir, choice.sha!)).toEqual({ specIds: [], configChanged: false });
	});
});

describe('changedPaths', () => {
	it('ids de spec cambiados y si cambió .avances.yml', () => {
		const r = repo();
		const base = r
			.write('.avances.yml', 'a')
			.write('specs/001-a/spec.md', '#')
			.write('specs/002-b/tasks.md', '- [ ] x')
			.write('README.md', 'x')
			.commit('base');
		r.write('specs/002-b/tasks.md', '- [x] x')
			.write('specs/003-c/spec.md', '#')
			.write('specs/suelto.md', 'x')
			.write('specs/.oculto/x.md', 'x')
			.write('README.md', 'y')
			.commit('cambios');
		expect(changedPaths(r.dir, base)).toEqual({
			specIds: ['002-b', '003-c'],
			configChanged: false
		});
		r.write('.avances.yml', 'b').commit('config');
		expect(changedPaths(r.dir, base).configChanged).toBe(true);
	});

	it('--no-renames: un spec renombrado aparece con su carpeta vieja y la nueva', () => {
		const r = repo();
		const base = r.write('specs/001-a/spec.md', '# Spec A\n'.repeat(5)).commit('base');
		r.git('mv', 'specs/001-a', 'specs/001-nuevo');
		r.commit('renombrar');
		expect(changedPaths(r.dir, base).specIds).toEqual(['001-a', '001-nuevo']);
	});
});

describe('currentBranch y headCommit', () => {
	it('GITHUB_REF_NAME o la rama actual; commit completo', () => {
		const r = repo();
		const sha = r.write('a', '1').commit('uno');
		expect(currentBranch(r.dir, {})).toBe('main');
		expect(currentBranch(r.dir, { GITHUB_REF_NAME: '003-carrito' })).toBe('003-carrito');
		expect(headCommit(r.dir)).toBe(sha);
		expect(sha).toMatch(/^[0-9a-f]{40}$/);
	});

	it('repo sin commits o fuera de git: error claro', () => {
		const r = repo();
		expect(() => headCommit(r.dir)).toThrow('no tiene commits');
		r.remove('.git');
		expect(() => headCommit(r.dir)).toThrow('no es un repo de git');
	});
});
