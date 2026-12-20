// Acciones del repo conectado (spec 012, contracts/rutas.md; la lógica es la de 009).
import { fail, redirect } from '@sveltejs/kit';
import { githubErrorText } from '#lib/components/admin/github-text.js';
import { m } from '#lib/paraglide/messages.js';
import { AdminError } from '#lib/server/admin/errors.js';
import {
	adminAction,
	isConfirmed,
	readFields,
	type AdminActionConfirm,
	type AdminActionFailure,
	type AdminActionSuccess
} from '#lib/server/admin/page.js';
import {
	connectRepo,
	disconnectRepo,
	getConnection,
	listAvailableRepos
} from '#lib/server/github/connections.js';
import type { GithubDeps } from '#lib/server/github/deps.js';
import { failureFrom, readRepo } from '#lib/server/github/read-repo.js';
import { syncInstallations } from '#lib/server/github/sync.js';
import { getGithubDeps } from '#lib/server/platform.js';
import { findProjectAccess } from '#lib/server/projects.js';

/** Dependencias de GitHub, o `github_not_configured` si la App no está configurada (FR-008). */
function githubOrFail(): GithubDeps {
	const deps = getGithubDeps();
	if (!deps.config) throw new AdminError('github_not_configured');
	return deps;
}

export function createConnectRepoAction(options?: {
	redirectOnCleanRead?: (slug: string) => string;
}) {
	return adminAction('conectarRepo', async (event, { admin, setValues }) => {
		const github = githubOrFail();
		const form = await event.request.formData();
		const fields = readFields(form, ['repoId'] as const);
		setValues(fields);
		const repoId = fields.repoId.trim();
		if (!repoId) {
			return fail(400, {
				action: 'conectarRepo',
				ok: false,
				message: m.admin_repo_picker_required(),
				errors: { repoId: m.admin_repo_picker_required() },
				values: fields
			} satisfies AdminActionFailure);
		}
		if (!/^[1-9]\d{0,15}$/.test(repoId)) throw new AdminError('repo_not_available');
		const slug = event.params.slug ?? '';

		const connection = await connectRepo(github, slug, Number(repoId), admin.id);
		// La lectura completa corre en la misma action, para ver el resultado en esta pantalla (R3).
		const read = await readRepo(github, connection, { kind: 'full' });
		const connected = m.admin_github_connected({ repo: connection.repoFullName });
		if (read.ok) {
			if (options?.redirectOnCleanRead) {
				redirect(303, options.redirectOnCleanRead(slug));
			}
			const count = read.saved ? read.updatedSpecs.length : 0;
			return {
				action: 'conectarRepo',
				ok: true,
				message: `${connected} ${m.admin_github_read_ok({ count, countText: String(count) })}`
			} satisfies AdminActionSuccess;
		}
		return {
			action: 'conectarRepo',
			ok: true,
			alert: true,
			message: `${connected} ${githubErrorText(read.code, slug, read.detail)}`
		} satisfies AdminActionSuccess;
	});
}

export const conectarRepo = createConnectRepoAction();

export const actualizarRepos = adminAction('actualizarRepos', async (event, { admin }) => {
	const github = githubOrFail();
	// La lista es de todo el portal, pero se pide desde un proyecto: si no existe, no se hace nada.
	const { slug } = event.params;
	if (slug !== undefined && !(await findProjectAccess(github.db, admin, slug))) {
		throw new AdminError('project_not_found');
	}
	try {
		await syncInstallations(github);
	} catch (error) {
		// Mismo texto que una lectura fallida; nada de la respuesta de GitHub (T127).
		const { code } = failureFrom(error, 'read');
		return fail(502, {
			action: 'actualizarRepos',
			ok: false,
			message: githubErrorText(code, '')
		} satisfies AdminActionFailure);
	}
	const count = (await listAvailableRepos(github)).length;
	return {
		action: 'actualizarRepos',
		ok: true,
		message: m.admin_github_refreshed({ count, countText: String(count) })
	} satisfies AdminActionSuccess;
});

export const releerRepo = adminAction('releerRepo', async (event, { admin }) => {
	const github = githubOrFail();
	const slug = event.params.slug ?? '';
	const project = await findProjectAccess(github.db, admin, slug);
	if (!project) throw new AdminError('project_not_found');
	const connection = await getConnection(github, project.id);
	if (!connection || connection.status === 'no_access') {
		throw new AdminError('repo_not_available');
	}
	// Lectura completa en la misma action (R3): sin el tope de segundo plano (T125).
	const read = await readRepo(github, connection, { kind: 'full' });
	if (!read.ok) {
		return fail(422, {
			action: 'releerRepo',
			ok: false,
			message: githubErrorText(read.code, slug, read.detail)
		} satisfies AdminActionFailure);
	}
	const count = read.saved ? read.updatedSpecs.length : 0;
	return {
		action: 'releerRepo',
		ok: true,
		message: m.admin_github_read_ok({ count, countText: String(count) })
	} satisfies AdminActionSuccess;
});

export const desconectarRepo = adminAction('desconectarRepo', async (event, { admin }) => {
	const github = githubOrFail();
	const form = await event.request.formData();
	const slug = event.params.slug ?? '';
	const project = await findProjectAccess(github.db, admin, slug);
	if (!project) throw new AdminError('project_not_found');
	const connection = await getConnection(github, project.id);
	if (!connection) throw new AdminError('repo_not_available');

	// Confirmación en dos pasos (T81): el primer envío no cambia nada.
	if (!isConfirmed(form)) {
		return {
			action: 'desconectarRepo',
			confirm: {
				kind: 'disconnectRepo',
				fields: {},
				title: m.admin_github_confirm_disconnect_title({ repo: connection.repoFullName }),
				consequence: m.admin_github_confirm_disconnect_consequence(),
				confirmLabel: m.admin_github_confirm_disconnect_yes()
			}
		} satisfies AdminActionConfirm;
	}

	// Borra solo la conexión: el avance guardado se conserva (T103).
	await disconnectRepo(github, slug);
	return {
		action: 'desconectarRepo',
		ok: true,
		message: m.admin_github_disconnected()
	} satisfies AdminActionSuccess;
});
