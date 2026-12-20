// Argumentos del CLI (contracts/cli.md) con node:util.parseArgs, sin librerías.
import { parseArgs } from 'node:util';
import { parseAdminCli, type AdminCommand } from './admin/args.ts';

export type Command =
	| { kind: 'version' }
	| { kind: 'validar' }
	| { kind: 'push'; all: boolean; base: string | null; dryRun: boolean }
	| { kind: 'admin'; command: AdminCommand }
	| { kind: 'usage-error'; message: string; usage?: string };

export const USAGE = `Uso:
  underway --version
  underway validar
  underway push [--all] [--base <sha>] [--dry-run]

Opciones de push:
  --all          Envía todos los specs y la configuración, sin mirar el diff.
  --base <sha>   Compara contra este commit en lugar de elegir la base automáticamente.
  --dry-run      Imprime el envío sin mandarlo al portal.
`;

export function parseCli(args: readonly string[]): Command {
	if (args[0] === 'admin') {
		return parseAdminCli(args.slice(1));
	}
	let parsed;
	try {
		parsed = parseArgs({
			args: [...args],
			allowPositionals: true,
			strict: true,
			options: {
				version: { type: 'boolean', short: 'v' },
				all: { type: 'boolean' },
				base: { type: 'string' },
				'dry-run': { type: 'boolean' }
			}
		});
	} catch (error) {
		return { kind: 'usage-error', message: translateParseError(error) };
	}
	const { values, positionals } = parsed;
	if (values.version) return { kind: 'version' };

	const [command, ...rest] = positionals;
	if (rest.length > 0) {
		return { kind: 'usage-error', message: `Argumento de más: ${rest.join(' ')}` };
	}
	const pushFlags = values.all || values.base !== undefined || values['dry-run'];
	switch (command) {
		case 'validar':
			if (pushFlags) {
				return {
					kind: 'usage-error',
					message: 'validar no acepta opciones (--all, --base y --dry-run son de push).'
				};
			}
			return { kind: 'validar' };
		case 'push':
			if (values.base !== undefined && values.base.trim() === '') {
				return { kind: 'usage-error', message: '--base necesita un sha de commit.' };
			}
			return {
				kind: 'push',
				all: values.all ?? false,
				base: values.base ?? null,
				dryRun: values['dry-run'] ?? false
			};
		case undefined:
			return { kind: 'usage-error', message: 'Falta el comando.' };
		default:
			return { kind: 'usage-error', message: `Comando desconocido: ${command}` };
	}
}

function translateParseError(error: unknown): string {
	const code = (error as { code?: string }).code;
	const message = error instanceof Error ? error.message : String(error);
	const option = /'([^']+)'/.exec(message)?.[1];
	switch (code) {
		case 'ERR_PARSE_ARGS_UNKNOWN_OPTION':
			return `Opción desconocida: ${option ?? message}`;
		case 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE':
			return `Valor inválido para la opción ${option ?? ''}`.trim();
		default:
			return `Argumentos inválidos (${code ?? 'error'})`;
	}
}
