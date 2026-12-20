// Pruebas de `RepoPicker`, `RepoStatus`, `RepoError` y `github-text.ts` (spec 012, T017).
import { parseAvancesYaml } from '@avances/core';
import { describe, expect, it } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import { m } from '#lib/paraglide/messages.js';
import {
	exampleAvancesYaml,
	githubErrorText,
	orderAvailableRepos,
	type RepoOption
} from './github-text.js';
import RepoError from './RepoError.svelte';
import RepoPicker from './RepoPicker.svelte';
import RepoStatus from './RepoStatus.svelte';

const INSTALL = 'https://github.com/apps/avances-prueba/installations/new';
const NOW = new Date('2026-12-19T22:20:00Z'); // 16:20 México

function makeRepos(count: number, account = 'acme'): RepoOption[] {
	return Array.from({ length: count }, (_, i) => ({
		id: i + 1,
		fullName: `${account}/repo-${String(i + 1).padStart(2, '0')}`,
		account,
		accountType: 'Organization'
	}));
}

describe('orderAvailableRepos y RepoPicker', () => {
	it('0 repos: guía para dar acceso y botón «Actualizar lista», sin formulario de conectar', () => {
		const { html, text } = renderHtml(RepoPicker, {
			available: [],
			installUrl: INSTALL,
			projectName: 'Tienda en línea',
			clientName: 'Café Tres Ríos',
			result: null
		});
		expect(text).toContain(m.admin_repo_empty_heading());
		expect(text).toContain(m.admin_repo_empty_body());
		expect(html).toContain(`href="${INSTALL}"`);
		expect(html).toContain('action="?/actualizarRepos"');
		expect(html).not.toContain('action="?/conectarRepo"');
		expect(html).not.toContain('style=');
	});

	it('8 repos: todos a la vista, ninguno elegido y sin «Ver otros»', () => {
		const repos = makeRepos(8);
		const { html, text } = renderHtml(RepoPicker, {
			available: repos,
			installUrl: INSTALL,
			projectName: 'Tienda',
			clientName: 'Café',
			result: null
		});
		expect(html.match(/type="radio"/g)).toHaveLength(8);
		expect(html).toContain('required');
		expect(html).not.toContain(' checked');
		expect(text).not.toContain('Ver otros');
		expect(text).not.toContain('Ver otro');
		expect(text).toContain(m.admin_repo_not_listed_summary());
		expect(html).toContain('action="?/conectarRepo"');
		expect(html).toContain('action="?/actualizarRepos"');
		expect(html).not.toContain('style=');
	});

	it('9 repos: 8 arriba y 1 en el plegable dentro del mismo <fieldset>', () => {
		const repos = makeRepos(9);
		const { html, text } = renderHtml(RepoPicker, {
			available: repos,
			installUrl: INSTALL,
			projectName: 'Tienda',
			clientName: 'Café',
			result: null
		});
		expect(text).toContain('Ver otro 1 repo');
		const fieldset = /<fieldset[\s\S]*?<\/fieldset>/.exec(html)?.[0] ?? '';
		expect(fieldset.match(/type="radio"/g)).toHaveLength(9);
		expect(fieldset).toContain('<details class="disclosure">');
		expect(html).not.toContain(' checked');
	});

	it('60 repos: pone primero los que comparten palabra de 3+ letras con proyecto o cliente y pliega los otros 52', () => {
		const repos: RepoOption[] = [
			...makeRepos(57, 'zzz-org'),
			{ id: 100, fullName: 'beta/sitio-de', account: 'beta', accountType: 'User' }, // "de" tiene 2 letras, no cuenta
			{
				id: 101,
				fullName: 'cafe-tres-rios/app',
				account: 'cafe-tres-rios',
				accountType: 'Organization'
			},
			{ id: 102, fullName: 'otra/tienda-web', account: 'otra', accountType: 'Organization' }
		];
		const ordered = orderAvailableRepos(repos, 'Tienda en línea', 'Café Tres Ríos');
		expect(ordered.visible).toHaveLength(8);
		expect(ordered.overflow).toHaveLength(52);
		// Coinciden primero (ordenados por cuenta y nombre), "de" (2 letras) no cuenta.
		expect(ordered.visible.slice(0, 3).map((r) => r.fullName)).toEqual([
			'cafe-tres-rios/app',
			'otra/tienda-web',
			'beta/sitio-de'
		]);

		const { html, text } = renderHtml(RepoPicker, {
			available: repos,
			installUrl: INSTALL,
			projectName: 'Tienda en línea',
			clientName: 'Café Tres Ríos',
			result: null
		});
		expect(text).toContain('Ver otros 52 repos');
		expect(text).toContain('app cafe-tres-rios');
		expect(text).toContain('tienda-web otra');
		expect(html).not.toContain('style=');
	});

	it('conserva la selección ante error y abre el plegable si estaba en el resto', () => {
		const repos = makeRepos(10);
		const { html, text } = renderHtml(RepoPicker, {
			available: repos,
			installUrl: INSTALL,
			projectName: 'Tienda',
			clientName: 'Café',
			result: {
				action: 'conectarRepo',
				ok: false,
				message: m.admin_error_repo_not_available(),
				errors: { repoId: m.admin_error_repo_not_available() },
				values: { repoId: '10' }
			}
		});
		expect(html).toMatch(/<details class="disclosure" open/);
		expect(html).toMatch(/value="10"[^>]*checked/);
		expect(text).toContain(m.admin_error_repo_not_available());
	});
});

describe('exampleAvancesYaml y RepoError', () => {
	it('el ejemplo de .avances.yml pasa parseAvancesYaml', () => {
		const yaml = exampleAvancesYaml('tienda-en-linea');
		const parsed = parseAvancesYaml(yaml);
		expect(parsed.ok).toBe(true);
		if (parsed.ok) {
			expect(parsed.config.proyecto).toBe('tienda-en-linea');
			expect(parsed.config.etapas[0]?.specs[0]?.id).toBe('001-nombre-de-la-carpeta');
		}
	});

	const ALL_CODES: [string, unknown, string[]][] = [
		['config_missing', null, ['proyecto: tienda-en-linea', '001-nombre-de-la-carpeta']],
		['config_invalid', { errors: ['línea 3: sangría'] }, ['línea 3: sangría']],
		['coverage_missing', { specs: ['008-cupones'] }, ['008-cupones']],
		['project_mismatch', null, ['proyecto: tienda-en-linea']],
		['unknown_spec', { specs: ['999-extra'] }, ['999-extra']],
		['limits_exceeded', { errors: ['máximo 500'] }, ['máximo 500']],
		['limits_exceeded', { background: true, specs: 151 }, []],
		['tree_truncated', null, []],
		['file_too_large', { files: ['specs/001/tasks.md'] }, ['specs/001/tasks.md']],
		['unsupported_entry', { entries: ['specs/001/link'] }, ['specs/001/link']],
		['no_access', null, []],
		['owner_changed', null, []],
		['github_unavailable', null, []],
		['github_rate_limited', null, []],
		['app_misconfigured', null, []],
		['timeout', null, []],
		['internal_error', null, []],
		['codigo_desconocido', null, []]
	];

	it.each(ALL_CODES)('error %s: pinta su texto y detalles sin style=', (code, detail, extras) => {
		const { html, text } = renderHtml(RepoError, {
			error: { code, detail, at: NOW },
			projectSlug: 'tienda-en-linea',
			now: NOW,
			hasProgress: true
		});
		expect(text).toContain(githubErrorText(code, 'tienda-en-linea', detail));
		for (const extra of extras) expect(text).toContain(extra);
		expect(text).toContain(m.admin_repo_error_keep_client());
		expect(html).toContain('role="alert"');
		expect(html).not.toContain('style=');
	});

	it('sin avance guardado no muestra «Mientras tanto, tu cliente sigue viendo el avance anterior»', () => {
		const { text } = renderHtml(RepoError, {
			error: { code: 'config_missing', detail: null, at: NOW },
			projectSlug: 'tienda-en-linea',
			now: NOW,
			hasProgress: false
		});
		expect(text).not.toContain(m.admin_repo_error_keep_client());
	});
});

describe('RepoStatus', () => {
	it('conectado activo con lectura correcta: fecha, rama, commit, «Volver a leer» y «Desconectar»', () => {
		const { html, text } = renderHtml(RepoStatus, {
			connection: {
				repoFullName: 'cafe-tres-rios/tienda-web',
				status: 'active',
				lastReadAt: NOW,
				lastReadBranch: 'main',
				lastReadCommit: 'a1b2c3d',
				lastError: null,
				needsFullRead: false
			},
			projectSlug: 'tienda-en-linea',
			now: NOW,
			hasProgress: true
		});
		expect(text).toContain('cafe-tres-rios/tienda-web');
		expect(text).toContain('Hoy, 16:20');
		expect(text).toContain('rama main');
		expect(text).toContain('commit a1b2c3d');
		expect(html).toContain('action="?/releerRepo"');
		expect(html).toContain('action="?/desconectarRepo"');
		expect(html).not.toContain('style=');
	});

	it('no_access: muestra el error y «Desconectar», sin «Volver a leer»', () => {
		const { html, text } = renderHtml(RepoStatus, {
			connection: {
				repoFullName: 'cafe-tres-rios/tienda-web',
				status: 'no_access',
				lastReadAt: null,
				lastReadBranch: null,
				lastReadCommit: null,
				lastError: null,
				needsFullRead: true
			},
			projectSlug: 'tienda-en-linea',
			now: NOW
		});
		expect(text).toContain(m.admin_github_error_no_access());
		expect(html).not.toContain('?/releerRepo');
		expect(html).toContain('action="?/desconectarRepo"');
	});

	it('no_access con error de lectura anterior: no mezcla la lista ni la fecha del error viejo (m3)', () => {
		const oldErrorAt = new Date('2026-12-10T18:00:00Z');
		const { text } = renderHtml(RepoStatus, {
			connection: {
				repoFullName: 'cafe-tres-rios/tienda-web',
				status: 'no_access',
				lastReadAt: oldErrorAt,
				lastReadBranch: 'main',
				lastReadCommit: 'a1b2c3d',
				lastError: {
					code: 'coverage_missing',
					detail: { specs: ['009-viejo'] },
					at: oldErrorAt
				},
				needsFullRead: true
			},
			projectSlug: 'tienda-en-linea',
			now: NOW
		});
		expect(text).toContain(m.admin_github_error_no_access());
		expect(text).not.toContain('009-viejo');
		expect(text).not.toContain('La última lectura falló (10 de diciembre)');
		// Sin fecha propia del sin acceso no se inventa una
		expect(text).toContain('La última lectura falló.');
		expect(text).not.toContain('La última lectura falló (');
	});

	it('modo wizard tras error: muestra «El repo quedó conectado», «Seguir» y «Volver a leer»', () => {
		const { html, text } = renderHtml(RepoStatus, {
			connection: {
				repoFullName: 'cafe-tres-rios/tienda-web',
				status: 'active',
				lastReadAt: null,
				lastReadBranch: null,
				lastReadCommit: null,
				lastError: { code: 'config_missing', detail: null, at: NOW },
				needsFullRead: true
			},
			projectSlug: 'tienda-en-linea',
			now: NOW,
			mode: 'wizard',
			nextHref: '/admin/nuevo/tienda-en-linea?paso=cliente',
			nextLabel: 'Seguir'
		});
		expect(text).toContain(m.admin_repo_error_wizard_missing());
		expect(html).toContain('href="/admin/nuevo/tienda-en-linea?paso=cliente"');
		expect(html).toContain('action="?/releerRepo"');
		expect(html).not.toContain('?/desconectarRepo');
	});
});
