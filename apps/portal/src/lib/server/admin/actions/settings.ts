// Acciones de los ajustes del proyecto (spec 012, contracts/rutas.md).
import { renameBodySchema, updateProjectBodySchema } from '@avances/core';
import { redirect } from '@sveltejs/kit';
import { m } from '#lib/paraglide/messages.js';
import { AdminError } from '#lib/server/admin/errors.js';
import { changeProjectSlug } from '#lib/server/admin/onboarding.js';
import {
	adminAction,
	isConfirmed,
	parseOrFail,
	readFields,
	type AdminActionConfirm,
	type AdminActionSuccess
} from '#lib/server/admin/page.js';
import { updateProject } from '#lib/server/admin/projects.js';
import { listSpecStates, resetSpec } from '#lib/server/admin/specs.js';
import { isValidProjectSlug } from '#lib/server/auth/normalize.js';
import { disableNotifications, enableNotifications } from '#lib/server/notifications/settings.js';
import { findProjectAccess } from '#lib/server/projects.js';

export const renombrarProyecto = adminAction(
	'renombrarProyecto',
	async (event, { deps, setValues }) => {
		const form = await event.request.formData();
		const fields = readFields(form, ['name'] as const);
		setValues(fields);
		const parsed = parseOrFail('renombrarProyecto', renameBodySchema, fields);
		if (!parsed.ok) return parsed.failure;

		const res = await updateProject(deps, event.params.slug ?? '', { name: parsed.data.name });
		return {
			action: 'renombrarProyecto',
			ok: true,
			message: res.changed.name
				? m.admin_rename_ok({ previous: res.previousName })
				: m.admin_rename_unchanged()
		} satisfies AdminActionSuccess;
	}
);

export const cambiarDireccion = adminAction(
	'cambiarDireccion',
	async (event, { deps, setValues, setProject }) => {
		const form = await event.request.formData();
		const fields = readFields(form, ['projectId', 'slug'] as const);
		setValues({ slug: fields.slug });

		const res = await changeProjectSlug(deps, event.params.slug ?? '', {
			slug: fields.slug.trim(),
			projectId: fields.projectId.trim() || undefined
		});
		if (res.changed) {
			setProject(res.slug);
			redirect(303, `/admin/proyectos/${res.slug}/ajustes`);
		}
		return {
			action: 'cambiarDireccion',
			ok: true,
			message: m.admin_slug_unchanged()
		} satisfies AdminActionSuccess;
	}
);

export const cambiarEstado = adminAction('cambiarEstado', async (event, { deps, setValues }) => {
	const form = await event.request.formData();
	const fields = readFields(form, ['status'] as const);
	setValues(fields);
	const parsed = parseOrFail('cambiarEstado', updateProjectBodySchema, fields);
	if (!parsed.ok) return parsed.failure;

	const res = await updateProject(deps, event.params.slug ?? '', {
		status: parsed.data.status
	});
	const message = !res.changed.status
		? m.admin_project_status_unchanged()
		: res.project.status === 'finished'
			? m.admin_project_marked_finished()
			: m.admin_project_reopened();

	return {
		action: 'cambiarEstado',
		ok: true,
		message
	} satisfies AdminActionSuccess;
});

export const reiniciarSpec = adminAction('reiniciarSpec', async (event, { admin, deps }) => {
	const form = await event.request.formData();
	const { specId } = readFields(form, ['specId'] as const);
	const slug = event.params.slug ?? '';

	const specs = await listSpecStates(deps, slug);
	const target = specs.find((item) => item.specId === specId.trim());
	if (!target) throw new AdminError('spec_state_not_found');

	if (!isConfirmed(form)) {
		const project = await findProjectAccess(deps.db, admin, slug);
		if (!project) throw new AdminError('project_not_found');

		return {
			action: 'reiniciarSpec',
			confirm: {
				kind: 'resetSpec',
				fields: { specId: target.specId },
				title: m.admin_spec_reset_confirm_title({ specId: target.specId }),
				consequence: m.admin_spec_reset_confirm_consequence(),
				confirmLabel: m.admin_spec_reset_confirm_submit()
			}
		} satisfies AdminActionConfirm;
	}

	await resetSpec(deps, slug, target.specId);
	return {
		action: 'reiniciarSpec',
		ok: true,
		message: m.admin_spec_reset_ok({ specId: target.specId })
	} satisfies AdminActionSuccess;
});

export const correosEncender = adminAction('correos-encender', async (event, { admin, deps }) => {
	const slug = event.params.slug ?? '';
	if (!isValidProjectSlug(slug)) throw new AdminError('project_not_found');
	const project = await findProjectAccess(deps.db, admin, slug);
	if (!project) throw new AdminError('project_not_found');

	await enableNotifications(deps.db, project.id, {
		changedBy: admin.id,
		now: deps.now()
	});

	return {
		action: 'correos-encender',
		ok: true,
		message: m.admin_notify_turned_on({ project: project.name })
	} satisfies AdminActionSuccess;
});

export const correosApagar = adminAction('correos-apagar', async (event, { admin, deps }) => {
	const slug = event.params.slug ?? '';
	if (!isValidProjectSlug(slug)) throw new AdminError('project_not_found');
	const project = await findProjectAccess(deps.db, admin, slug);
	if (!project) throw new AdminError('project_not_found');

	await disableNotifications(deps.db, project.id, {
		changedBy: admin.id,
		now: deps.now()
	});

	return {
		action: 'correos-apagar',
		ok: true,
		message: m.admin_notify_turned_off({ project: project.name })
	} satisfies AdminActionSuccess;
});
