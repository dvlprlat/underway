// Configuración de wrangler solo para local (spec 009, decisión T129).
//
// `wrangler.jsonc` declara `secrets.required`, y con eso `wrangler dev` y `getPlatformProxy` descartan
// de `.dev.vars` toda clave que no esté en esa lista ni en `vars`. Las dos piezas secretas de la App de
// GitHub no están en la lista (una instancia sin App tiene que poder desplegar), así que en local no
// llegarían al Worker. Este script escribe una copia que solo agrega sus **nombres** a
// `secrets.required`. Nunca lee `.dev.vars` ni ningún valor de un secreto.
//
// - `dev`: `wrangler.local.jsonc` a partir de `wrangler.jsonc` (lo usa `platformProxy` en vite.config.ts).
// - `preview`: `wrangler.local.preview.jsonc` a partir de la config que dejó `vite build` (la que
//   `wrangler dev` usaría sin `-c`), con sus rutas relativas a este directorio para que `.dev.vars` y
//   la D1 local de `.wrangler/` sean las mismas que en `dev`. Después arranca `wrangler dev` con ella.
//
// Los dos archivos están en `.gitignore`. `build`, `gen`, `ci:deploy` y Workers Builds siguen con
// `wrangler.jsonc`. Las pruebas de navegador ponen `AVANCES_ENV_FILE=.dev.vars.e2e` para que se lea ese
// archivo en lugar de `.dev.vars`.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Nombres (nunca valores) que la copia local agrega a `secrets.required`. */
export const GITHUB_SECRET_NAMES = ['GITHUB_APP_PRIVATE_KEY', 'GITHUB_WEBHOOK_SECRET'] as const;
export const BRAND_SECRET_NAMES = [
	'BRAND_NAME',
	'BRAND_LOGO_SVG',
	'BRAND_ICON_SVG',
	'BRAND_EMAIL_LOGO_PNG'
] as const;
/** Idioma de la instancia (spec 014): sin esto, `PORTAL_LANG` de `.dev.vars` no llegaría al Worker local. */
export const LANGUAGE_NAMES = ['PORTAL_LANG'] as const;
export const OPTIONAL_SECRET_NAMES = [
	...GITHUB_SECRET_NAMES,
	...BRAND_SECRET_NAMES,
	...LANGUAGE_NAMES
] as const;

export const LOCAL_CONFIG_FILE = 'wrangler.local.jsonc';
export const LOCAL_PREVIEW_CONFIG_FILE = 'wrangler.local.preview.jsonc';
/** Variable de entorno con el archivo de variables que reemplaza a `.dev.vars` (solo pruebas). */
export const ENV_FILE_VARIABLE = 'AVANCES_ENV_FILE';

const PORTAL_DIR = fileURLToPath(new URL('../', import.meta.url));

/**
 * Quita comentarios (`//` y bloques) y comas finales de un texto JSONC, respetando las cadenas
 * (`"https://…"` no es un comentario).
 */
export function stripJsonc(text: string): string {
	let out = '';
	let i = 0;
	while (i < text.length) {
		const ch = text[i];
		if (ch === '"') {
			let j = i + 1;
			while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
			out += text.slice(i, j + 1);
			i = j + 1;
		} else if (ch === '/' && text[i + 1] === '/') {
			while (i < text.length && text[i] !== '\n') i++;
		} else if (ch === '/' && text[i + 1] === '*') {
			const end = text.indexOf('*/', i + 2);
			i = end === -1 ? text.length : end + 2;
		} else if (ch === ',') {
			let j = i + 1;
			// Salta espacios y comentarios para ver si la coma cierra un objeto o un arreglo.
			for (;;) {
				while (j < text.length && /\s/.test(text[j])) j++;
				if (text[j] === '/' && text[j + 1] === '/') {
					while (j < text.length && text[j] !== '\n') j++;
				} else if (text[j] === '/' && text[j + 1] === '*') {
					const end = text.indexOf('*/', j + 2);
					j = end === -1 ? text.length : end + 2;
				} else break;
			}
			if (text[j] !== '}' && text[j] !== ']') out += ch;
			i++;
		} else {
			out += ch;
			i++;
		}
	}
	return out;
}

type RawConfig = Record<string, unknown>;

function asRecord(value: unknown): RawConfig {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
		? (value as RawConfig)
		: {};
}

/** Copia de la config con los nombres opcionales (GitHub, marca e idioma) agregados a `secrets.required`; nada más cambia. */
export function withOptionalSecretNames(config: RawConfig): RawConfig {
	const secrets = asRecord(config.secrets);
	const required = Array.isArray(secrets.required) ? (secrets.required as unknown[]) : [];
	const names = [...required];
	for (const name of OPTIONAL_SECRET_NAMES) if (!names.includes(name)) names.push(name);
	return { ...config, secrets: { ...secrets, required: names } };
}

/** Alias conservado por compatibilidad con pruebas anteriores. */
export const withGithubSecretNames = withOptionalSecretNames;

const HEADER =
	'// Generado por scripts/local-config.ts (solo local, ignorado por git). No lo edites: se reescribe en cada `pnpm dev` y `preview`.\n';

/** Texto de `wrangler.local.jsonc` a partir del texto de `wrangler.jsonc`. */
export function buildLocalConfig(wranglerJsonc: string): string {
	const config = JSON.parse(stripJsonc(wranglerJsonc)) as RawConfig;
	return HEADER + JSON.stringify(withOptionalSecretNames(config), null, '\t') + '\n';
}

/**
 * Config de `preview` a partir de la que generó `vite build` (`builtDir` es su carpeta). Las rutas
 * relativas (`main`, `assets.directory`, `migrations_dir`) pasan a ser relativas a `portalDir`, donde
 * queda el archivo, y se quitan los campos que wrangler agrega a una config redirigida.
 */
export function buildPreviewConfig(builtJson: string, builtDir: string, portalDir: string): string {
	const built = JSON.parse(builtJson) as RawConfig;
	const rebase = (relative: unknown) =>
		typeof relative === 'string'
			? path.relative(portalDir, path.resolve(builtDir, relative)).split(path.sep).join('/')
			: relative;
	const config: RawConfig = { ...built };
	for (const key of ['configPath', 'userConfigPath', 'topLevelName', 'definedEnvironments']) {
		delete config[key];
	}
	config.main = rebase(built.main);
	const assets = asRecord(built.assets);
	if ('directory' in assets) config.assets = { ...assets, directory: rebase(assets.directory) };
	if (Array.isArray(built.d1_databases)) {
		config.d1_databases = (built.d1_databases as unknown[]).map((db) => {
			const record = asRecord(db);
			return 'migrations_dir' in record
				? { ...record, migrations_dir: rebase(record.migrations_dir) }
				: record;
		});
	}
	return HEADER + JSON.stringify(withOptionalSecretNames(config), null, '\t') + '\n';
}

function writeDevConfig(portalDir: string): void {
	const source = readFileSync(path.join(portalDir, 'wrangler.jsonc'), 'utf8');
	writeFileSync(path.join(portalDir, LOCAL_CONFIG_FILE), buildLocalConfig(source));
}

function writePreviewConfig(portalDir: string): string {
	const redirectPath = path.join(portalDir, '.wrangler/deploy/config.json');
	let redirect: { configPath?: unknown };
	try {
		redirect = JSON.parse(readFileSync(redirectPath, 'utf8')) as { configPath?: unknown };
	} catch {
		throw new Error('No hay un build: corre `pnpm build` antes de `preview`.');
	}
	if (typeof redirect.configPath !== 'string') throw new Error(`${redirectPath} sin configPath.`);
	const builtPath = path.resolve(path.dirname(redirectPath), redirect.configPath);
	const target = path.join(portalDir, LOCAL_PREVIEW_CONFIG_FILE);
	writeFileSync(
		target,
		buildPreviewConfig(readFileSync(builtPath, 'utf8'), path.dirname(builtPath), portalDir)
	);
	return target;
}

function main(argv: string[]): void {
	const [mode, ...rest] = argv;
	if (mode === 'dev') {
		writeDevConfig(PORTAL_DIR);
		return;
	}
	if (mode === 'preview') {
		const configFile = writePreviewConfig(PORTAL_DIR);
		const envFile = process.env[ENV_FILE_VARIABLE];
		const args = ['dev', '-c', configFile, ...(envFile ? ['--env-file', envFile] : []), ...rest];
		const child = spawn('wrangler', args, { cwd: PORTAL_DIR, stdio: 'inherit' });
		child.on('exit', (code) => process.exit(code ?? 1));
		return;
	}
	console.error('Uso: tsx scripts/local-config.ts dev | preview [argumentos de wrangler dev]');
	process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
	main(process.argv.slice(2));
}
