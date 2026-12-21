// Paso 1 del alta guiada: `/admin/nuevo` (spec 012, T026; contracts/rutas.md, contracts/direccion.md).
import { displayNameSchema, projectSlugSchema, slugCandidates, slugFromName } from '@avances/core';
import { fail, redirect } from '@sveltejs/kit';
import { m } from '#lib/paraglide/messages.js';
import { listClients } from '#lib/server/admin/clients.js';
import { ADMIN_ERROR_STATUS, AdminError } from '#lib/server/admin/errors.js';
import { createProjectWithClient, nameKey } from '#lib/server/admin/onboarding.js';
import {
	adminAction,
	adminDeps,
	readFields,
	type AdminActionFailure,
	type FieldName
} from '#lib/server/admin/page.js';
import { requireAdmin } from '#lib/server/auth/guards.js';
import type { Db } from '#lib/server/db/index.js';
import { clients as clientsTable, projects as projectsTable } from '#lib/server/db/schema.js';
import type { Actions, PageServerLoad } from './$types.js';

export const csr = false;

function manualSlugSyntaxError(written: string): string | undefined {
	if (projectSlugSchema.safeParse(written).success) return undefined;
	const suggestion = slugFromName(written);
	return suggestion
		? m.admin_error_slug_unusable_manual({ suggestion })
		: m.admin_error_slug_unusable_name();
}

/**
 * El error que daría la dirección de este intento, sin escribir nada: la escrita mal o ya ocupada, o
 * ninguna que salga del nombre (`projectName` es `null` si el nombre no vale).
 */
function addressError(
	projectRows: readonly { slug: string }[],
	clientChoice: { slug: string } | { newName: string } | null,
	projectName: string | null,
	writtenSlug: string | null
): string | undefined {
	if (writtenSlug === null) {
		if (projectName === null || slugFromName(projectName)) return undefined;
		return m.admin_error_slug_unusable_name();
	}
	const syntaxErr = manualSlugSyntaxError(writtenSlug);
	if (syntaxErr) return syntaxErr;
	const taken = new Set(projectRows.map((row) => row.slug));
	if (!taken.has(writtenSlug)) return undefined;
	let clientSlug: string | undefined;
	if (clientChoice) {
		clientSlug =
			'slug' in clientChoice
				? clientChoice.slug
				: (slugFromName(clientChoice.newName) ?? undefined);
	}
	const suggestion = slugCandidates(writtenSlug, clientSlug).find((s) => !taken.has(s));
	return suggestion ? m.admin_error_slug_taken({ suggestion }) : m.admin_error_project_exists();
}

async function computeCompanionErrors(
	db: Db,
	err: AdminError,
	clientChoice: { slug: string } | { newName: string },
	projectName: string,
	writtenSlug: string | null
): Promise<Partial<Record<FieldName, string>>> {
	const errors: Partial<Record<FieldName, string>> = {};
	switch (err.code) {
		case 'client_not_found':
			errors.clientSlug = m.admin_onboarding_client_not_found();
			break;
		case 'client_name_exists':
			errors.clientName = err.message;
			break;
		case 'project_name_exists':
			errors.name = err.message;
			break;
		case 'slug_unusable':
		case 'project_exists':
			errors.slug = err.message;
			break;
		default:
			return errors;
	}

	const [clientRows, projectRows] = await db.batch([
		db.select({ slug: clientsTable.slug, name: clientsTable.name }).from(clientsTable),
		db.select({ slug: projectsTable.slug }).from(projectsTable)
	]);

	// Si el error principal fue del cliente o del nombre, revisa también la dirección.
	if (!errors.slug) {
		const slugError = addressError(projectRows, clientChoice, projectName, writtenSlug);
		if (slugError) errors.slug = slugError;
	}

	// Si el error principal fue de la dirección, revisa también el cliente.
	if (!errors.clientName && !errors.clientSlug) {
		if ('newName' in clientChoice) {
			const same = clientRows.find((row) => nameKey(row.name) === nameKey(clientChoice.newName));
			if (same) {
				errors.clientName = m.admin_error_client_name_exists({ name: same.name });
			}
		} else if (!clientRows.some((row) => row.slug === clientChoice.slug)) {
			errors.clientSlug = m.admin_onboarding_client_not_found();
		}
	}

	return errors;
}

export const load: PageServerLoad = async (event) => {
	requireAdmin(event);
	const deps = adminDeps();
	const clients = await listClients(deps);
	const requestedClient = event.url.searchParams.get('cliente');
	const selectedClientSlug =
		requestedClient && clients.some((c) => c.slug === requestedClient)
			? requestedClient
			: (clients[0]?.slug ?? '');
	const originPrefix = `${deps.origin.replace(/^https?:\/\//, '').replace(/\/$/, '')}/p/`;

	return {
		clients: clients.map((c) => ({ slug: c.slug, name: c.name })),
		selectedClientSlug,
		originPrefix
	};
};

export const actions: Actions = {
	crear: adminAction('crear', async (event, { admin, deps, setValues, setProject }) => {
		const form = await event.request.formData();
		const fields = readFields(form, [
			'clientMode',
			'clientSlug',
			'clientName',
			'name',
			'slug'
		] as const);
		const clientMode = fields.clientMode === 'new' ? 'new' : 'existing';
		const saved: Partial<Record<FieldName, string>> = { ...fields, clientMode };
		setValues(saved);

		const errors: Partial<Record<FieldName, string>> = {};
		const parsedName = displayNameSchema.safeParse(fields.name);
		if (!parsedName.success) {
			errors.name = m.admin_field_name();
		}

		let clientChoice: { slug: string } | { newName: string } | null = null;
		if (clientMode === 'new') {
			const parsedClientName = displayNameSchema.safeParse(fields.clientName);
			if (!parsedClientName.success) {
				errors.clientName = m.admin_field_name();
			} else {
				clientChoice = { newName: parsedClientName.data };
			}
		} else {
			const slug = fields.clientSlug.trim();
			if (!slug) {
				errors.clientSlug = m.admin_onboarding_client_not_found();
			} else {
				clientChoice = { slug };
			}
		}

		const writtenSlug = fields.slug.trim() || null;
		if (Object.keys(errors).length > 0) {
			const projectRows = await deps.db.select({ slug: projectsTable.slug }).from(projectsTable);
			const slugError = addressError(
				projectRows,
				clientChoice,
				parsedName.success ? parsedName.data : null,
				writtenSlug
			);
			if (slugError) errors.slug = slugError;
		}

		if (Object.keys(errors).length > 0 || !parsedName.success || !clientChoice) {
			return fail(400, {
				action: 'crear',
				ok: false,
				message: `${m.admin_onboarding_error_lead()} ${m.admin_onboarding_error_body()}`,
				errors,
				values: saved
			} satisfies AdminActionFailure);
		}

		let created;
		try {
			created = await createProjectWithClient(deps, {
				client: clientChoice,
				name: parsedName.data,
				slug: writtenSlug ?? undefined,
				changedBy: admin.id
			});
		} catch (err) {
			if (
				err instanceof AdminError &&
				(err.code === 'client_not_found' ||
					err.code === 'client_name_exists' ||
					err.code === 'project_name_exists' ||
					err.code === 'slug_unusable' ||
					err.code === 'project_exists')
			) {
				const combined = await computeCompanionErrors(
					deps.db,
					err,
					clientChoice,
					parsedName.data,
					writtenSlug
				);
				return fail(ADMIN_ERROR_STATUS[err.code], {
					action: 'crear',
					ok: false,
					message: `${m.admin_onboarding_error_lead()} ${m.admin_onboarding_error_body()}`,
					errors: combined,
					values: saved,
					...(err.detail.projectSlug ? { existingProjectSlug: err.detail.projectSlug } : {})
				} satisfies AdminActionFailure);
			}
			throw err;
		}

		setProject(created.slug);

		if (created.kind === 'resumed') {
			const params = new URLSearchParams({ retomado: '1' });
			if (created.ignoredSlug) params.set('direccion', created.ignoredSlug);
			redirect(303, `/admin/nuevo/${created.slug}?${params.toString()}`);
		}

		redirect(303, `/admin/nuevo/${created.slug}`);
	})
};
