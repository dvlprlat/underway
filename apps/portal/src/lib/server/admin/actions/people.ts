// Acciones de personas (spec 012, contracts/rutas.md). Cada una es una sola función que usan las
// páginas que la ofrecen; `adminAction` comprueba la sesión antes de leer o escribir.
import { normalizeEmail } from '@avances/core';
import { fail } from '@sveltejs/kit';
import { m } from '#lib/paraglide/messages.js';
import { AdminError } from '#lib/server/admin/errors.js';
import { inviteFromPage, listMembers, removeMember } from '#lib/server/admin/members.js';
import {
	adminAction,
	isConfirmed,
	readFields,
	type AdminActionConfirm,
	type AdminActionFailure,
	type AdminActionSuccess
} from '#lib/server/admin/page.js';
import { InviteError, resendInvite } from '#lib/server/members/invite.js';
import { findProjectAccess } from '#lib/server/projects.js';

export const invitar = adminAction('invitar', async (event, { admin, deps, setValues }) => {
	const form = await event.request.formData();
	const fields = readFields(form, ['email'] as const);
	setValues(fields);

	const res = await inviteFromPage(deps, admin.id, event.params.slug ?? '', fields.email);
	if (!res.membershipCreated) {
		return {
			action: 'invitar',
			ok: true,
			message: m.admin_invite_already_member({ email: res.email })
		} satisfies AdminActionSuccess;
	}

	if (res.notified) {
		return {
			action: 'invitar',
			ok: true,
			alert: false,
			message: m.admin_invite_ok({ email: res.email })
		} satisfies AdminActionSuccess;
	}

	return {
		action: 'invitar',
		ok: true,
		alert: true,
		message: m.admin_invite_notify_failed({ email: res.email, origin: deps.origin })
	} satisfies AdminActionSuccess;
});

export const reenviarInvitacion = adminAction(
	'reenviarInvitacion',
	async (event, { admin, deps }) => {
		const form = await event.request.formData();
		const { email } = readFields(form, ['email'] as const);
		const projectSlug = event.params.slug ?? '';

		let res;
		try {
			res = await resendInvite(deps, { adminId: admin.id, projectSlug, email });
		} catch (error) {
			if (error instanceof InviteError) throw new AdminError(error.code, error.detail);
			throw error;
		}

		if (!res.sent) {
			return fail(502, {
				action: 'reenviarInvitacion',
				ok: false,
				message: m.admin_invite_resend_failed()
			} satisfies AdminActionFailure);
		}

		return {
			action: 'reenviarInvitacion',
			ok: true,
			message: m.admin_invite_resent({ email: res.email })
		} satisfies AdminActionSuccess;
	}
);

export const quitarMiembro = adminAction('quitarMiembro', async (event, { admin, deps }) => {
	const form = await event.request.formData();
	const { email: rawEmail } = readFields(form, ['email'] as const);
	const slug = event.params.slug ?? '';
	const email = normalizeEmail(rawEmail);

	if (!isConfirmed(form)) {
		const [project, members] = await Promise.all([
			findProjectAccess(deps.db, admin, slug),
			listMembers(deps, slug)
		]);
		if (!project) throw new AdminError('project_not_found');
		const target = members.find((item) => item.email === email);
		if (!target) throw new AdminError('member_not_found');

		return {
			action: 'quitarMiembro',
			confirm: {
				kind: 'removeMember',
				fields: { email: target.email },
				title: m.admin_member_remove_confirm_title({ email: target.email }),
				consequence: m.admin_member_remove_confirm_consequence({ project: project.name }),
				confirmLabel: m.admin_member_remove_confirm_submit()
			}
		} satisfies AdminActionConfirm;
	}

	await removeMember(deps, slug, email);
	return {
		action: 'quitarMiembro',
		ok: true,
		message: m.admin_member_removed_ok({ email })
	} satisfies AdminActionSuccess;
});
