// Acciones de las llaves de envío (spec 012, contracts/rutas.md).
import { m } from '#lib/paraglide/messages.js';
import { AdminError } from '#lib/server/admin/errors.js';
import {
	adminAction,
	isConfirmed,
	readFields,
	type AdminActionConfirm,
	type AdminActionSuccess
} from '#lib/server/admin/page.js';
import { createToken, listTokens, revokeToken } from '#lib/server/admin/tokens.js';
import { findProjectAccess } from '#lib/server/projects.js';

export const generarToken = adminAction('generarToken', async (event, { deps }) => {
	const created = await createToken(deps, event.params.slug ?? '');
	return {
		action: 'generarToken',
		ok: true,
		message: m.admin_token_generated_ok(),
		reveal: {
			token: created.token,
			prefix: created.prefix,
			otherActive: created.otherActive
		}
	} satisfies AdminActionSuccess;
});

export const revocarToken = adminAction('revocarToken', async (event, { admin, deps }) => {
	const form = await event.request.formData();
	const { tokenId } = readFields(form, ['tokenId'] as const);
	const slug = event.params.slug ?? '';

	// Comprueba pertenencia al proyecto en los dos pasos (R9): `revokeToken` no filtra por proyecto.
	const tokens = await listTokens(deps, slug);
	const target = tokens.find((item) => item.id === tokenId.trim());
	if (!target) throw new AdminError('token_not_found');

	if (!isConfirmed(form)) {
		const project = await findProjectAccess(deps.db, admin, slug);
		if (!project) throw new AdminError('project_not_found');

		const activeCount = tokens.filter((item) => item.revokedAt === null).length;
		const isOnlyActive = target.revokedAt === null && activeCount === 1;

		return {
			action: 'revocarToken',
			confirm: {
				kind: 'revokeToken',
				fields: { tokenId: target.id },
				title: m.admin_token_revoke_confirm_title({ prefix: target.prefix }),
				consequence: isOnlyActive
					? m.admin_token_revoke_confirm_last_active()
					: m.admin_token_revoke_confirm_consequence(),
				confirmLabel: m.admin_token_revoke_confirm_submit()
			}
		} satisfies AdminActionConfirm;
	}

	const res = await revokeToken(deps, target.id);
	return {
		action: 'revocarToken',
		ok: true,
		message: res.changed
			? m.admin_token_revoked_ok({ prefix: res.token.prefix })
			: m.admin_token_already_revoked()
	} satisfies AdminActionSuccess;
});
