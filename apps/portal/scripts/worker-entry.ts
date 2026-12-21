// Paso posterior a `vite build` (spec 013, contracts/tarea.md, R1).
//
// `adapter-cloudflare` 9.0.1 genera `.svelte-kit/cloudflare/worker/wrangler.json` con `main: "index.js"`
// y `no_bundle: true` (reglas `ESModule` solo para `*.js` y `*.mjs`). Este script transpila
// `src/worker-entry.ts` a `worker-entry.js`, escribe `entry.js` envolviendo `index.js` con
// `wrapWorker`, y cambia `main` a `"entry.js"`. Si `wrangler.json` no existe o su `main` no es
// `"index.js"`, falla el build para detectar cambios del adapter.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const PORTAL_DIR = fileURLToPath(new URL('../', import.meta.url));
const DEFAULT_WORKER_DIR = path.join(PORTAL_DIR, '.svelte-kit/cloudflare/worker');
const DEFAULT_SOURCE_PATH = path.join(PORTAL_DIR, 'src/worker-entry.ts');

export const ENTRY_JS = [
	"import worker from './index.js';",
	"import { wrapWorker } from './worker-entry.js';",
	'export default wrapWorker(worker);',
	''
].join('\n');

const FORBIDDEN_MODULE_SYNTAX_RE = /\bimport\b|\sfrom\s/;

function assertNoExternalImports(jsSource: string): void {
	const sf = ts.createSourceFile('worker-entry.js', jsSource, ts.ScriptTarget.ES2022, false);
	let foundImport = false;
	const visit = (node: ts.Node) => {
		if (
			ts.isImportDeclaration(node) ||
			ts.isImportEqualsDeclaration(node) ||
			node.kind === ts.SyntaxKind.ImportKeyword ||
			(ts.isExportDeclaration(node) && node.moduleSpecifier !== undefined)
		) {
			foundImport = true;
			return;
		}
		ts.forEachChild(node, visit);
	};
	visit(sf);

	if (foundImport || FORBIDDEN_MODULE_SYNTAX_RE.test(jsSource)) {
		throw new Error(
			'worker-entry: src/worker-entry.ts no puede contener imports ni dependencias externas (no_bundle: true)'
		);
	}
}

export function transpileWorkerEntry(tsSource: string): string {
	const result = ts.transpileModule(tsSource, {
		compilerOptions: {
			target: ts.ScriptTarget.ES2022,
			module: ts.ModuleKind.ESNext,
			removeComments: true
		},
		reportDiagnostics: true
	});
	const errors = (result.diagnostics ?? []).filter(
		(d) => d.category === ts.DiagnosticCategory.Error
	);
	if (errors.length > 0) {
		throw new Error(`worker-entry: error al transpilar src/worker-entry.ts (${errors.length})`);
	}
	assertNoExternalImports(result.outputText);
	return result.outputText;
}

export function applyWorkerEntry(
	workerDir: string = DEFAULT_WORKER_DIR,
	sourcePath: string = DEFAULT_SOURCE_PATH
): void {
	const wranglerPath = path.join(workerDir, 'wrangler.json');
	if (!existsSync(wranglerPath)) {
		throw new Error(`worker-entry: no existe ${wranglerPath}`);
	}

	const config = JSON.parse(readFileSync(wranglerPath, 'utf8')) as Record<string, unknown>;
	if (config.main !== 'index.js') {
		throw new Error(
			`worker-entry: se esperaba main "index.js" en ${wranglerPath}, pero llegó ${JSON.stringify(config.main)}`
		);
	}

	const tsSource = readFileSync(sourcePath, 'utf8');
	const jsOutput = transpileWorkerEntry(tsSource);

	writeFileSync(path.join(workerDir, 'worker-entry.js'), jsOutput, 'utf8');
	writeFileSync(path.join(workerDir, 'entry.js'), ENTRY_JS, 'utf8');

	config.main = 'entry.js';
	writeFileSync(wranglerPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
	applyWorkerEntry();
}
