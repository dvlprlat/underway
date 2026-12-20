// Argumentos de `underway admin ...` (contracts/cli-admin.md) con `node:util.parseArgs`.
import {
	clientSlugSchema,
	displayNameSchema,
	emailSchema,
	formatIssues,
	normalizeEmail,
	projectSlugSchema,
	specIdSchema,
	type ProjectStatusValue
} from '@avances/core';
import { parseArgs, type ParseArgsConfig } from 'node:util';

export type AdminCommand =
	| { kind: 'noop' }
	| { kind: 'admin-user'; email: string; revoke: boolean }
	| { kind: 'client-create'; slug: string; name: string }
	| { kind: 'client-rename'; slug: string; name: string }
	| { kind: 'project-create'; clientSlug: string; slug: string; name: string }
	| { kind: 'project-rename'; slug: string; name: string }
	| { kind: 'project-status'; slug: string; status: ProjectStatusValue }
	| { kind: 'project-list' }
	| { kind: 'member-invite'; projectSlug: string; email: string }
	| { kind: 'member-remove'; projectSlug: string; email: string }
	| { kind: 'member-list'; projectSlug: string }
	| { kind: 'token-create'; projectSlug: string }
	| { kind: 'token-list'; projectSlug: string }
	| { kind: 'token-revoke'; id: string }
	| { kind: 'spec-reset'; projectSlug: string; specId: string };

export type AdminParseResult =
	| { kind: 'admin'; command: AdminCommand }
	| { kind: 'usage-error'; message: string; usage: string };

export const ADMIN_USAGE = `Uso de administración (requiere AVANCES_ADMIN_TOKEN y AVANCES_URL):
  underway admin usuario admin --email <correo> [--quitar]
  underway admin cliente crear --slug <slug> --nombre <nombre>
  underway admin cliente renombrar --cliente <slug> --nombre <nombre>
  underway admin proyecto crear --cliente <slug> --slug <slug> --nombre <nombre>
  underway admin proyecto renombrar --proyecto <slug> --nombre <nombre>
  underway admin proyecto estado --proyecto <slug> --estado activo|terminado
  underway admin proyecto listar
  underway admin invitar --proyecto <slug> --email <correo>
  underway admin quitar --proyecto <slug> --email <correo>
  underway admin miembros --proyecto <slug>
  underway admin token crear --proyecto <slug>
  underway admin token listar --proyecto <slug>
  underway admin token revocar --id <id>
  underway admin spec reiniciar --proyecto <slug> --spec <id>
`;

export function adminUsageError(message: string): AdminParseResult {
	return { kind: 'usage-error', message, usage: ADMIN_USAGE };
}

export function translateAdminParseError(error: unknown): string {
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

export function parseAdminOptions<T extends NonNullable<ParseArgsConfig['options']>>(
	args: readonly string[],
	options: T
):
	| { ok: true; values: Record<string, string | boolean | undefined> }
	| { ok: false; error: AdminParseResult } {
	let parsed;
	try {
		parsed = parseArgs({
			args: [...args],
			allowPositionals: true,
			strict: true,
			options
		});
	} catch (error) {
		return { ok: false, error: adminUsageError(translateAdminParseError(error)) };
	}
	if (parsed.positionals.length > 0) {
		return {
			ok: false,
			error: adminUsageError(`Argumento de más: ${parsed.positionals.join(' ')}`)
		};
	}
	return {
		ok: true,
		values: parsed.values
	};
}

export function parseEmailOption(
	raw: string | boolean | undefined
): { ok: true; value: string } | { ok: false; error: AdminParseResult } {
	if (typeof raw !== 'string' || raw.trim() === '') {
		return { ok: false, error: adminUsageError('Falta la opción obligatoria --email <correo>.') };
	}
	const email = normalizeEmail(raw);
	if (!emailSchema.safeParse(email).success) {
		return {
			ok: false,
			error: adminUsageError('El correo en --email no tiene un formato válido.')
		};
	}
	return { ok: true, value: email };
}

function parseSlugOption(
	raw: string | boolean | undefined,
	flag: string,
	schema: typeof clientSlugSchema
): { ok: true; value: string } | { ok: false; error: AdminParseResult } {
	if (typeof raw !== 'string' || raw.trim() === '') {
		return { ok: false, error: adminUsageError(`Falta la opción obligatoria ${flag} <slug>.`) };
	}
	const res = schema.safeParse(raw);
	if (!res.success) {
		const msg = formatIssues(res.error.issues)[0]?.message ?? 'formato inválido';
		return { ok: false, error: adminUsageError(`Valor inválido en ${flag}: ${msg}`) };
	}
	return { ok: true, value: res.data };
}

function parseNameOption(
	raw: string | boolean | undefined
): { ok: true; value: string } | { ok: false; error: AdminParseResult } {
	if (typeof raw !== 'string') {
		return { ok: false, error: adminUsageError('Falta la opción obligatoria --nombre <nombre>.') };
	}
	const res = displayNameSchema.safeParse(raw);
	if (!res.success) {
		const msg = formatIssues(res.error.issues)[0]?.message ?? 'nombre inválido';
		return { ok: false, error: adminUsageError(`Valor inválido en --nombre: ${msg}`) };
	}
	return { ok: true, value: res.data };
}

export function parseAdminCli(args: readonly string[]): AdminParseResult {
	const [sub, action, ...rest] = args;
	if (!sub) {
		return adminUsageError('Falta el subcomando de admin.');
	}
	if (sub === 'usuario' && action === 'admin') {
		const parsed = parseAdminOptions(rest, {
			email: { type: 'string' },
			quitar: { type: 'boolean' }
		});
		if (!parsed.ok) return parsed.error;
		const email = parseEmailOption(parsed.values.email);
		if (!email.ok) return email.error;
		return {
			kind: 'admin',
			command: { kind: 'admin-user', email: email.value, revoke: Boolean(parsed.values.quitar) }
		};
	}
	if (sub === 'cliente' && action === 'crear') {
		const parsed = parseAdminOptions(rest, {
			slug: { type: 'string' },
			nombre: { type: 'string' }
		});
		if (!parsed.ok) return parsed.error;
		const slug = parseSlugOption(parsed.values.slug, '--slug', clientSlugSchema);
		if (!slug.ok) return slug.error;
		const name = parseNameOption(parsed.values.nombre);
		if (!name.ok) return name.error;
		return {
			kind: 'admin',
			command: { kind: 'client-create', slug: slug.value, name: name.value }
		};
	}
	if (sub === 'cliente' && action === 'renombrar') {
		const parsed = parseAdminOptions(rest, {
			cliente: { type: 'string' },
			nombre: { type: 'string' }
		});
		if (!parsed.ok) return parsed.error;
		const slug = parseSlugOption(parsed.values.cliente, '--cliente', clientSlugSchema);
		if (!slug.ok) return slug.error;
		const name = parseNameOption(parsed.values.nombre);
		if (!name.ok) return name.error;
		return {
			kind: 'admin',
			command: { kind: 'client-rename', slug: slug.value, name: name.value }
		};
	}
	if (sub === 'proyecto' && action === 'crear') {
		const parsed = parseAdminOptions(rest, {
			cliente: { type: 'string' },
			slug: { type: 'string' },
			nombre: { type: 'string' }
		});
		if (!parsed.ok) return parsed.error;
		const clientSlug = parseSlugOption(parsed.values.cliente, '--cliente', clientSlugSchema);
		if (!clientSlug.ok) return clientSlug.error;
		const slug = parseSlugOption(parsed.values.slug, '--slug', projectSlugSchema);
		if (!slug.ok) return slug.error;
		const name = parseNameOption(parsed.values.nombre);
		if (!name.ok) return name.error;
		return {
			kind: 'admin',
			command: {
				kind: 'project-create',
				clientSlug: clientSlug.value,
				slug: slug.value,
				name: name.value
			}
		};
	}
	if (sub === 'proyecto' && action === 'renombrar') {
		const parsed = parseAdminOptions(rest, {
			proyecto: { type: 'string' },
			nombre: { type: 'string' }
		});
		if (!parsed.ok) return parsed.error;
		const slug = parseSlugOption(parsed.values.proyecto, '--proyecto', projectSlugSchema);
		if (!slug.ok) return slug.error;
		const name = parseNameOption(parsed.values.nombre);
		if (!name.ok) return name.error;
		return {
			kind: 'admin',
			command: { kind: 'project-rename', slug: slug.value, name: name.value }
		};
	}
	if (sub === 'proyecto' && action === 'estado') {
		const parsed = parseAdminOptions(rest, {
			proyecto: { type: 'string' },
			estado: { type: 'string' }
		});
		if (!parsed.ok) return parsed.error;
		const slug = parseSlugOption(parsed.values.proyecto, '--proyecto', projectSlugSchema);
		if (!slug.ok) return slug.error;
		const rawStatus = typeof parsed.values.estado === 'string' ? parsed.values.estado.trim() : '';
		if (rawStatus !== 'activo' && rawStatus !== 'terminado') {
			return adminUsageError('Valor inválido en --estado: usa "activo" o "terminado".');
		}
		const status: ProjectStatusValue = rawStatus === 'terminado' ? 'finished' : 'active';
		return { kind: 'admin', command: { kind: 'project-status', slug: slug.value, status } };
	}
	if (sub === 'proyecto' && action === 'listar') {
		const parsed = parseAdminOptions(rest, {});
		if (!parsed.ok) return parsed.error;
		return { kind: 'admin', command: { kind: 'project-list' } };
	}
	if (sub === 'invitar') {
		const parsed = parseAdminOptions(args.slice(1), {
			proyecto: { type: 'string' },
			email: { type: 'string' }
		});
		if (!parsed.ok) return parsed.error;
		const projectSlug = parseSlugOption(parsed.values.proyecto, '--proyecto', projectSlugSchema);
		if (!projectSlug.ok) return projectSlug.error;
		const email = parseEmailOption(parsed.values.email);
		if (!email.ok) return email.error;
		return {
			kind: 'admin',
			command: { kind: 'member-invite', projectSlug: projectSlug.value, email: email.value }
		};
	}
	if (sub === 'quitar') {
		const parsed = parseAdminOptions(args.slice(1), {
			proyecto: { type: 'string' },
			email: { type: 'string' }
		});
		if (!parsed.ok) return parsed.error;
		const projectSlug = parseSlugOption(parsed.values.proyecto, '--proyecto', projectSlugSchema);
		if (!projectSlug.ok) return projectSlug.error;
		const email = parseEmailOption(parsed.values.email);
		if (!email.ok) return email.error;
		return {
			kind: 'admin',
			command: { kind: 'member-remove', projectSlug: projectSlug.value, email: email.value }
		};
	}
	if (sub === 'miembros') {
		const parsed = parseAdminOptions(args.slice(1), {
			proyecto: { type: 'string' }
		});
		if (!parsed.ok) return parsed.error;
		const projectSlug = parseSlugOption(parsed.values.proyecto, '--proyecto', projectSlugSchema);
		if (!projectSlug.ok) return projectSlug.error;
		return { kind: 'admin', command: { kind: 'member-list', projectSlug: projectSlug.value } };
	}
	if (sub === 'token' && action === 'crear') {
		const parsed = parseAdminOptions(rest, {
			proyecto: { type: 'string' }
		});
		if (!parsed.ok) return parsed.error;
		const projectSlug = parseSlugOption(parsed.values.proyecto, '--proyecto', projectSlugSchema);
		if (!projectSlug.ok) return projectSlug.error;
		return { kind: 'admin', command: { kind: 'token-create', projectSlug: projectSlug.value } };
	}
	if (sub === 'token' && action === 'listar') {
		const parsed = parseAdminOptions(rest, {
			proyecto: { type: 'string' }
		});
		if (!parsed.ok) return parsed.error;
		const projectSlug = parseSlugOption(parsed.values.proyecto, '--proyecto', projectSlugSchema);
		if (!projectSlug.ok) return projectSlug.error;
		return { kind: 'admin', command: { kind: 'token-list', projectSlug: projectSlug.value } };
	}
	if (sub === 'token' && action === 'revocar') {
		const parsed = parseAdminOptions(rest, {
			id: { type: 'string' }
		});
		if (!parsed.ok) return parsed.error;
		const id = typeof parsed.values.id === 'string' ? parsed.values.id.trim() : '';
		if (id.length === 0 || id.length > 64) {
			return adminUsageError('Falta o es inválido --id <id> (1 a 64 caracteres).');
		}
		return { kind: 'admin', command: { kind: 'token-revoke', id } };
	}
	if (sub === 'spec' && action === 'reiniciar') {
		const parsed = parseAdminOptions(rest, {
			proyecto: { type: 'string' },
			spec: { type: 'string' }
		});
		if (!parsed.ok) return parsed.error;
		const projectSlug = parseSlugOption(parsed.values.proyecto, '--proyecto', projectSlugSchema);
		if (!projectSlug.ok) return projectSlug.error;
		const rawSpec = typeof parsed.values.spec === 'string' ? parsed.values.spec.trim() : '';
		const specRes = specIdSchema.safeParse(rawSpec);
		if (!specRes.success) {
			const msg =
				formatIssues(specRes.error.issues)[0]?.message ?? 'identificador de spec inválido';
			return adminUsageError(`Valor inválido en --spec: ${msg}`);
		}
		return {
			kind: 'admin',
			command: { kind: 'spec-reset', projectSlug: projectSlug.value, specId: specRes.data }
		};
	}
	return adminUsageError(`Subcomando de admin desconocido: ${args.join(' ')}`);
}
