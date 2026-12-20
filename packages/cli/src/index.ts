#!/usr/bin/env node
// CLI `underway` (contracts/cli.md, contracts/cli-admin.md): --version, validar, push y admin.
// En desarrollo corre con el soporte nativo de TypeScript de Node 24; para los repos de cliente y
// administración se empaqueta en templates/avances.mjs (pnpm bundle).
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pkg from '../package.json' with { type: 'json' };
import { runAdmin } from './admin/commands.ts';
import { parseCli, USAGE } from './args.ts';
import { runPush } from './push.ts';
import { lines, type RunResult } from './result.ts';
import { runValidar } from './validar.ts';

export type { RunResult } from './result.ts';

export const VERSION: string = pkg.version;

/** Lo que el CLI toma del entorno; las pruebas lo reemplazan para correr sin red ni esperas. */
export interface Deps {
	cwd: string;
	env: Readonly<Record<string, string | undefined>>;
	fetch: typeof globalThis.fetch;
	sleep: (ms: number) => Promise<void>;
	now: () => Date;
}

export function defaultDeps(): Deps {
	return {
		cwd: process.cwd(),
		env: process.env,
		fetch: globalThis.fetch,
		sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
		now: () => new Date()
	};
}

export function run(args: readonly string[], deps: Partial<Deps> = {}): Promise<RunResult> {
	const d: Deps = { ...defaultDeps(), ...deps };
	const command = parseCli(args);
	switch (command.kind) {
		case 'version':
			return Promise.resolve({ code: 0, stdout: `${VERSION}\n`, stderr: '' });
		case 'usage-error':
			return Promise.resolve({
				code: 1,
				stdout: '',
				stderr: lines([command.message, '']) + (command.usage ?? USAGE)
			});
		case 'validar':
			return Promise.resolve(runValidar(d.cwd));
		case 'push':
			return runPush(d, command).catch((error: unknown) => ({
				code: 1,
				stdout: '',
				stderr: `Error inesperado: ${error instanceof Error ? error.message : String(error)}\n`
			}));
		case 'admin':
			return runAdmin(d, command.command).catch((error: unknown) => ({
				code: 1,
				stdout: '',
				stderr: `Error inesperado: ${error instanceof Error ? error.message : String(error)}\n`
			}));
	}
}

function isMain(): boolean {
	const entry = process.argv[1];
	if (!entry) return false;
	return realpathSync(entry) === fileURLToPath(import.meta.url);
}

if (isMain()) {
	const result = await run(process.argv.slice(2));
	process.stdout.write(result.stdout);
	process.stderr.write(result.stderr);
	process.exitCode = result.code;
}
