// `underway push` (§4.1, FR-009 a FR-015): arma el envío con la lógica de ramas y lo manda al portal.
import {
	formatIssues,
	ingestPayloadSchema,
	issuesToLines,
	readSpec,
	SCHEMA_VERSION,
	specEntries,
	toPayloadSpec,
	type AvancesConfig,
	type IngestPayload,
	type PayloadSpec
} from '@avances/core';
import { changedPaths, chooseBase, currentBranch, GitError, headCommit } from './git.ts';
import { ingestUrl, sendPayload, type HttpDeps } from './http.ts';
import { readSpecSources, SPECS_DIR } from './repo.ts';
import { lines, type RunResult } from './result.ts';
import { validateRepo, validationErrorOutput } from './validar.ts';

type Env = Readonly<Record<string, string | undefined>>;

export interface PushOptions {
	all: boolean;
	base: string | null;
}

export interface PushRunOptions extends PushOptions {
	dryRun: boolean;
}

export interface PushDeps extends HttpDeps {
	cwd: string;
	env: Env;
	now: () => Date;
}

export interface PushPlan {
	/** `null` si no hay nada que enviar. */
	payload: IngestPayload | null;
	/** Cómo se eligió la base y qué se incluye, para stderr. */
	notes: string[];
	/** Avisos (carpetas borradas), para stderr. */
	warnings: string[];
	/** Mensaje para stdout cuando no hay nada que enviar. */
	nothingMessage: string | null;
}

/** Error al armar el envío; se muestra tal cual y sale con código 1. */
export class PushError extends Error {}

export function buildPush(
	cwd: string,
	env: Env,
	options: PushOptions,
	config: AvancesConfig,
	specDirs: readonly string[],
	now: Date
): PushPlan {
	const commit = headCommit(cwd);
	const notes: string[] = [];
	const warnings: string[] = [];

	let full = options.all;
	let baseCommit: string | null = null;
	let ids: string[];
	let sendConfig: boolean;

	if (options.all) {
		if (options.base) baseCommit = chooseBase(cwd, env, options.base).sha;
		notes.push('--all: se envían todos los specs y la configuración.');
		ids = [...specDirs];
		sendConfig = true;
	} else {
		const choice = chooseBase(cwd, env, options.base);
		notes.push(...choice.notes);
		if (choice.sha === null) {
			full = true;
			ids = [...specDirs];
			sendConfig = true;
		} else {
			baseCommit = choice.sha;
			const changed = changedPaths(cwd, choice.sha);
			sendConfig = changed.configChanged;
			const present = new Set(specDirs);
			ids = [];
			for (const id of changed.specIds) {
				if (present.has(id)) ids.push(id);
				else
					warnings.push(
						`Aviso: ${SPECS_DIR}/${id} cambió pero ya no existe en esta rama: no se envía (su estado en el portal no cambia).`
					);
			}
			if (ids.length === 0 && !sendConfig) {
				return {
					payload: null,
					notes,
					warnings,
					nothingMessage: `Sin cambios en specs/ ni .avances.yml desde ${choice.sha.slice(0, 7)}. No se envió nada.`
				};
			}
		}
	}

	const entries = specEntries(config);
	const specs: PayloadSpec[] = ids.map((id) => {
		const sources = readSpecSources(cwd, id);
		if (!sources) throw new PushError(`No se pudo leer ${SPECS_DIR}/${id}.`);
		// Lo que no se muestra no se envía (principio III): sin texto en técnicos o `detalle: false`.
		return toPayloadSpec(readSpec(sources), entries.get(id));
	});

	const candidate = {
		schemaVersion: SCHEMA_VERSION,
		project: config.proyecto,
		branch: currentBranch(cwd, env),
		commit,
		baseCommit,
		sentAt: now.toISOString(),
		full,
		...(sendConfig ? { config } : {}),
		specs
	};
	const parsed = ingestPayloadSchema.safeParse(candidate);
	if (!parsed.success) {
		throw new PushError(
			[
				'El envío no cumple el formato del portal:',
				...issuesToLines(formatIssues(parsed.error.issues)).map((l) => `  ${l}`)
			].join('\n')
		);
	}
	notes.push(
		specs.length === 0
			? 'Specs incluidos: ninguno (solo la configuración).'
			: `Specs incluidos: ${specs.map((s) => s.id).join(', ')}.`
	);
	if (sendConfig && !options.all && !full)
		notes.push('Incluye la configuración (.avances.yml cambió).');
	return { payload: parsed.data, notes, warnings, nothingMessage: null };
}

const MISSING_CONFIG_HINT =
	"Corre: underway push --all (en GitHub: Actions → avances → Run workflow con 'all')";

/** Flujo completo de `underway push` (contracts/cli.md: salidas y códigos). */
export async function runPush(deps: PushDeps, options: PushRunOptions): Promise<RunResult> {
	const validation = validateRepo(deps.cwd);
	if (!validation.ok) {
		return {
			code: 1,
			stdout: '',
			stderr: validationErrorOutput(validation) + lines(validation.warnings)
		};
	}
	const stderr: string[] = [...validation.warnings];
	const token = deps.env.AVANCES_TOKEN?.trim() ?? '';
	if (!token && !options.dryRun) {
		stderr.push('AVANCES_TOKEN no está definido: se validó la configuración y no se envió nada.');
		return { code: 0, stdout: '', stderr: lines(stderr) };
	}

	let plan: PushPlan;
	try {
		plan = buildPush(
			deps.cwd,
			deps.env,
			options,
			validation.config,
			validation.specDirs,
			deps.now()
		);
	} catch (error) {
		if (error instanceof GitError || error instanceof PushError) {
			return { code: 1, stdout: '', stderr: lines([...stderr, error.message]) };
		}
		throw error;
	}
	stderr.push(...plan.notes, ...plan.warnings);

	if (!plan.payload) {
		return {
			code: 0,
			stdout: lines([plan.nothingMessage ?? 'No se envió nada.']),
			stderr: lines(stderr)
		};
	}
	if (options.dryRun) {
		stderr.push('--dry-run: no se contactó al portal.');
		return { code: 0, stdout: `${JSON.stringify(plan.payload, null, 2)}\n`, stderr: lines(stderr) };
	}

	const result = await sendPayload(deps, ingestUrl(deps.env.AVANCES_URL), token, plan.payload);
	switch (result.kind) {
		case 'ok': {
			const { snapshotId, updatedSpecs, events } = result.body;
			const specs = updatedSpecs.length === 1 ? 'spec' : 'specs';
			const list = updatedSpecs.length > 0 ? ` (${updatedSpecs.join(', ')})` : '';
			const ev = events === 1 ? 'evento' : 'eventos';
			return {
				code: 0,
				stdout: `Enviado: ${updatedSpecs.length} ${specs}${list}, ${events} ${ev}. Snapshot ${snapshotId}.\n`,
				stderr: lines(stderr)
			};
		}
		case 'rejected': {
			stderr.push(
				`El portal rechazó el envío (HTTP ${result.status} ${result.error}): ${result.message}`
			);
			stderr.push(...detailLines(result.detail));
			if (result.error === 'missing_config') stderr.push(MISSING_CONFIG_HINT);
			return { code: 1, stdout: '', stderr: lines(stderr) };
		}
		case 'failed':
			stderr.push(
				`No se pudo enviar al portal (${result.cause}). Reejecuta el workflow para reenviar.`
			);
			return { code: 1, stdout: '', stderr: lines(stderr) };
	}
}

/** `detail` del portal: lista de `{ path, message }` o `{ specs: [...] }`. */
function detailLines(detail: unknown): string[] {
	if (Array.isArray(detail)) {
		return detail.map((d: { path?: unknown; message?: unknown }) =>
			typeof d.path === 'string' && d.path
				? `  ${d.path}: ${String(d.message)}`
				: `  ${String(d.message)}`
		);
	}
	const specs = (detail as { specs?: unknown } | null | undefined)?.specs;
	if (Array.isArray(specs)) return [`  Specs: ${specs.join(', ')}`];
	return [];
}

export { GitError };
