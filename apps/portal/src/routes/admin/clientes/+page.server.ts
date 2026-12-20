// Página `/admin/clientes` (spec 012, T024; contracts/rutas.md, maquetas/admin-clientes.html).
import { clientSlugSchema, displayNameSchema, slugFromName } from '@avances/core';
import { fail } from '@sveltejs/kit';
import { m } from '#lib/paraglide/messages.js';
import { listClients, renameClient } from '#lib/server/admin/clients.js';
import { createUniqueClient } from '#lib/server/admin/onboarding.js';
import {
	adminAction,
	adminDeps,
	readFields,
	type AdminActionFailure,
	type AdminActionSuccess
} from '#lib/server/admin/page.js';
import { requireAdmin } from '#lib/server/auth/guards.js';
import type { Actions, PageServerLoad } from './$types.js';

export const csr = false;

export const load: PageServerLoad = async (event) => {
	requireAdmin(event);
	const clients = await listClients(adminDeps());
	return {
		clients: clients.map((c) => ({
			slug: c.slug,
			name: c.name,
			createdAt: c.createdAt,
			projects: c.projects.map((p) => ({ slug: p.slug, name: p.name }))
		}))
	};
};

export const actions: Actions = {
	crearCliente: adminAction('crearCliente', async (event, { deps, setValues }) => {
		const form = await event.request.formData();
		const fields = readFields(form, ['name', 'slug'] as const);
		setValues(fields);

		const parsedName = displayNameSchema.safeParse(fields.name);
		if (!parsedName.success) {
			return fail(400, {
				action: 'crearCliente',
				ok: false,
				message: m.admin_field_name(),
				errors: { name: m.admin_field_name() },
				values: fields
			} satisfies AdminActionFailure);
		}

		const manualSlug = fields.slug.trim();
		if (manualSlug && !clientSlugSchema.safeParse(manualSlug).success) {
			const suggestion = slugFromName(manualSlug);
			const message = suggestion
				? m.admin_error_slug_unusable_manual({ suggestion })
				: m.admin_field_slug();
			return fail(400, {
				action: 'crearCliente',
				ok: false,
				message,
				errors: { slug: message },
				values: fields
			} satisfies AdminActionFailure);
		}

		const created = await createUniqueClient(deps, {
			name: parsedName.data,
			slug: manualSlug || undefined
		});
		return {
			action: 'crearCliente',
			ok: true,
			message: m.admin_client_created_ok({ name: created.name })
		} satisfies AdminActionSuccess;
	}),

	renombrarCliente: adminAction('renombrarCliente', async (event, { deps, setValues }) => {
		const form = await event.request.formData();
		const fields = readFields(form, ['slug', 'name'] as const);
		setValues({ name: fields.name }, fields.slug);

		const parsedName = displayNameSchema.safeParse(fields.name);
		if (!parsedName.success) {
			return fail(400, {
				action: 'renombrarCliente',
				ok: false,
				message: m.admin_field_name(),
				errors: { name: m.admin_field_name() },
				values: { name: fields.name },
				targetSlug: fields.slug
			} satisfies AdminActionFailure);
		}

		const res = await renameClient(deps, fields.slug, parsedName.data);
		return {
			action: 'renombrarCliente',
			ok: true,
			targetSlug: res.client.slug,
			message: res.changed
				? m.admin_rename_ok({ previous: res.previousName })
				: m.admin_rename_unchanged()
		} satisfies AdminActionSuccess;
	})
};
