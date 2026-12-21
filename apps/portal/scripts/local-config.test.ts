import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	BRAND_SECRET_NAMES,
	OPTIONAL_SECRET_NAMES,
	buildLocalConfig,
	buildPreviewConfig,
	stripJsonc,
	withOptionalSecretNames
} from './local-config';

const WRANGLER = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');

const parseGenerated = (text: string) => JSON.parse(stripJsonc(text)) as Record<string, unknown>;

describe('stripJsonc', () => {
	it('quita comentarios y comas finales sin tocar las cadenas', () => {
		const text = `{
			// comentario
			"url": "https://avances.astel.mx", /* bloque */
			"lista": ["a", "b",],
			"texto": "con \\"comillas\\" y // barras",
		}`;
		expect(JSON.parse(stripJsonc(text))).toEqual({
			url: 'https://avances.astel.mx',
			lista: ['a', 'b'],
			texto: 'con "comillas" y // barras'
		});
	});
});

describe('buildLocalConfig', () => {
	it('solo agrega los nombres opcionales (GitHub y marca) a secrets.required', () => {
		const original = JSON.parse(stripJsonc(WRANGLER)) as Record<string, unknown>;
		const local = parseGenerated(buildLocalConfig(WRANGLER));
		const { secrets: localSecrets, ...localRest } = local;
		const { secrets: originalSecrets, ...originalRest } = original;
		expect(localRest).toEqual(originalRest);
		expect(localSecrets).toEqual({
			required: [...(originalSecrets as { required: string[] }).required, ...OPTIONAL_SECRET_NAMES]
		});
	});

	it('no repite un nombre que ya estaba', () => {
		const config = withOptionalSecretNames({
			secrets: { required: ['GITHUB_WEBHOOK_SECRET', 'BRAND_NAME'] }
		});
		expect(config.secrets).toEqual({
			required: [
				'GITHUB_WEBHOOK_SECRET',
				'BRAND_NAME',
				'GITHUB_APP_PRIVATE_KEY',
				'BRAND_LOGO_SVG',
				'BRAND_ICON_SVG',
				'BRAND_EMAIL_LOGO_PNG',
				'PORTAL_LANG'
			]
		});
	});

	it('no contiene valores de secretos, solo nombres', () => {
		const local = buildLocalConfig(WRANGLER);
		expect(local).not.toMatch(/BEGIN|PRIVATE KEY-----/);
		expect(local).toContain('"GITHUB_APP_PRIVATE_KEY"');
		for (const name of BRAND_SECRET_NAMES) expect(local).toContain(`"${name}"`);
		// Spec 014: sin su nombre en la lista, wrangler descarta PORTAL_LANG de .dev.vars.
		expect(local).toContain('"PORTAL_LANG"');
	});
});

describe('buildPreviewConfig', () => {
	it('rebasa las rutas a la carpeta del portal y agrega los nombres', () => {
		const built = JSON.stringify({
			configPath: '/x/portal/wrangler.jsonc',
			userConfigPath: '/x/portal/wrangler.jsonc',
			topLevelName: 'avances',
			definedEnvironments: [],
			name: 'avances',
			main: 'index.js',
			assets: { binding: 'ASSETS', directory: '../client' },
			d1_databases: [{ binding: 'DB', migrations_dir: '../../../migrations' }],
			secrets: { required: ['BETTER_AUTH_SECRET', 'ADMIN_TOKEN'] },
			no_bundle: true
		});
		const preview = parseGenerated(
			buildPreviewConfig(built, '/x/portal/.svelte-kit/cloudflare/worker', '/x/portal')
		);
		expect(preview).toEqual({
			name: 'avances',
			main: '.svelte-kit/cloudflare/worker/index.js',
			assets: { binding: 'ASSETS', directory: '.svelte-kit/cloudflare/client' },
			d1_databases: [{ binding: 'DB', migrations_dir: 'migrations' }],
			secrets: { required: ['BETTER_AUTH_SECRET', 'ADMIN_TOKEN', ...OPTIONAL_SECRET_NAMES] },
			no_bundle: true
		});
	});
});
