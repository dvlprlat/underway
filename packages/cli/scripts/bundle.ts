// Bundle de un solo archivo del CLI (decisión T19, research R3): templates/avances.mjs corre con
// Node 24 sin node_modules. `buildBundle()` no escribe nada (lo usa la prueba de frescura);
// `pnpm bundle` lo escribe.
import { readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import pkg from '../package.json' with { type: 'json' };

const CLI_DIR = fileURLToPath(new URL('..', import.meta.url));
export const ENTRY = fileURLToPath(new URL('../src/index.ts', import.meta.url));
export const OUTPUT = fileURLToPath(new URL('../../../templates/avances.mjs', import.meta.url));

/** Primera línea exacta del archivo (§4, contracts/cli.md). */
export const HEADER = `// underway ${pkg.version} · generado desde packages/cli · no editar a mano`;

// `yaml` resuelve a CommonJS con la condición `node` y hace `require('process')`: un bundle ESM no
// tiene `require`, así que se define con createRequire (research R3).
const BANNER = [
	HEADER,
	"import { createRequire as __avancesCreateRequire } from 'node:module';",
	'const require = __avancesCreateRequire(import.meta.url);'
].join('\n');

const ROOT_LICENSE = fileURLToPath(new URL('../../../LICENSE', import.meta.url));

/** Texto como comentarios `//`, línea por línea. */
const asComment = (text: string): string =>
	text
		.trim()
		.split(/\r?\n/)
		.map((line) => `// ${line}`.trimEnd())
		.join('\n');

/**
 * Aviso de Underway y de cada paquete que entró al bundle (research R5 del spec 010): el archivo se
 * copia solo a otros repos y las licencias de terceros piden conservar su aviso en cada copia.
 */
function licenseNotices(inputs: readonly string[]): string {
	const packages = new Map<string, string>();
	for (const input of inputs) {
		// La última aparición de `node_modules/` es la del paquete (pnpm anida dos).
		const match = /^(.*node_modules\/((?:@[^/]+\/)?[^/]+))\//.exec(input);
		if (match) packages.set(path.resolve(CLI_DIR, match[1]!), match[2]!);
	}
	const thirdParty = [...packages]
		.map(([dir, name]) => {
			const { version } = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')) as {
				version: string;
			};
			const file = readdirSync(dir).find((entry) => /^licen[sc]e(\.(md|txt))?$/i.test(entry));
			if (!file) throw new Error(`El paquete ${name}@${version} no trae su archivo LICENSE`);
			return { title: `${name} ${version}`, text: readFileSync(path.join(dir, file), 'utf8') };
		})
		.sort((a, b) => (a.title < b.title ? -1 : 1));
	const notices = [{ title: 'Underway', text: readFileSync(ROOT_LICENSE, 'utf8') }, ...thirdParty];
	return notices
		.map(({ title, text }) => `//\n// --- ${title} ---\n//\n${asComment(text)}\n`)
		.join('');
}

export async function buildBundle(): Promise<string> {
	const result = await build({
		absWorkingDir: CLI_DIR,
		entryPoints: [ENTRY],
		bundle: true,
		platform: 'node',
		format: 'esm',
		target: 'node24',
		// Sin renombrar identificadores, para que los errores sigan siendo legibles.
		minifySyntax: true,
		minifyWhitespace: true,
		legalComments: 'none',
		sourcemap: false,
		charset: 'utf8',
		banner: { js: BANNER },
		write: false,
		metafile: true,
		logLevel: 'silent'
	});
	const text = result.outputFiles[0]!.text;
	// esbuild conserva el `#!` de src/index.ts arriba del banner; la cabecera debe ser la primera línea.
	return text.replace(/^#!.*\n/, '') + licenseNotices(Object.keys(result.metafile.inputs));
}

const entry = process.argv[1];
if (entry && realpathSync(entry) === fileURLToPath(import.meta.url)) {
	writeFileSync(OUTPUT, await buildBundle());
	console.log(`Escrito ${OUTPUT}`);
}
