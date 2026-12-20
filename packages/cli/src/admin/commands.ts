// Ejecución y manejo común de errores de `underway admin ...` (contracts/cli-admin.md).
import type { AdminClient, AdminMember, AdminToken } from '@avances/core';
import type { Deps } from '../index.ts';
import { lines, type RunResult } from '../result.ts';
import type { AdminCommand } from './args.ts';
import { formatDateTime, formatProjectStatus } from './format.ts';
import {
	adminRequest,
	resolvePortalUrl,
	type AdminHttpDeps,
	type AdminHttpResult
} from './http.ts';

interface PortalErrorShape {
	error?: unknown;
	message?: unknown;
	detail?: unknown;
}

export function formatAdminErrorResult(
	result: Exclude<AdminHttpResult, { kind: 'ok' }>,
	baseUrl: string,
	options: { tokenCreateHint?: boolean } = {}
): RunResult {
	if (result.kind === 'network') {
		const out = [`No se pudo contactar al portal en ${baseUrl}: ${result.cause}`];
		if (options.tokenCreateHint) {
			out.push(
				'Si el token se creó, aparece en `admin token listar`; revócalo si nadie lo guardó.'
			);
		}
		return { code: 1, stdout: '', stderr: lines(out) };
	}

	if (result.kind === 'unexpected') {
		return {
			code: 1,
			stdout: '',
			stderr: lines([`Respuesta inesperada del portal (HTTP ${result.status})`])
		};
	}

	const body = result.body as PortalErrorShape;
	if (typeof body.error !== 'string' || typeof body.message !== 'string') {
		return {
			code: 1,
			stdout: '',
			stderr: lines([`Respuesta inesperada del portal (HTTP ${result.status})`])
		};
	}

	const out = [`Error (${body.error}): ${body.message}`];
	if (Array.isArray(body.detail)) {
		for (const rawItem of body.detail as unknown[]) {
			if (rawItem && typeof rawItem === 'object') {
				const item = rawItem as { path?: unknown; message?: unknown };
				if (typeof item.message === 'string') {
					const path = typeof item.path === 'string' ? item.path : '';
					out.push(path ? `  ${path}: ${item.message}` : `  ${item.message}`);
				}
			}
		}
	}
	if (result.status === 404 && body.error === 'not_found') {
		out.push(`Revisa AVANCES_ADMIN_TOKEN y AVANCES_URL (${baseUrl})`);
	}
	return { code: 1, stdout: '', stderr: lines(out) };
}

const usageFailure = (message: string): { ok: false; result: RunResult } => ({
	ok: false,
	result: { code: 1, stdout: '', stderr: lines([message]) }
});

export function makeAdminHttpDeps(
	deps: Deps
): { ok: true; http: AdminHttpDeps } | { ok: false; result: RunResult } {
	const token = deps.env.AVANCES_ADMIN_TOKEN?.trim();
	if (!token) {
		return usageFailure(
			'Falta AVANCES_ADMIN_TOKEN en el entorno. Exporta la llave de administración antes de correr este comando.'
		);
	}
	const portal = resolvePortalUrl(deps.env.AVANCES_URL);
	if (!portal.ok) return usageFailure(portal.message);
	return { ok: true, http: { fetch: deps.fetch, baseUrl: portal.url, token } };
}

export async function runAdmin(deps: Deps, command: AdminCommand): Promise<RunResult> {
	const resolved = makeAdminHttpDeps(deps);
	if (!resolved.ok) return resolved.result;
	const { http } = resolved;

	switch (command.kind) {
		case 'noop': {
			// Solo existe antes de conectar los subcomandos de cada historia; se mantiene para el switch exhaustivo.
			const res = await adminRequest(http, 'GET', '/clients');
			if (res.kind !== 'ok') return formatAdminErrorResult(res, http.baseUrl);
			return { code: 0, stdout: '', stderr: '' };
		}
		case 'admin-user': {
			const encoded = encodeURIComponent(command.email);
			if (command.revoke) {
				const res = await adminRequest(http, 'DELETE', `/admins/${encoded}`);
				if (res.kind !== 'ok') return formatAdminErrorResult(res, http.baseUrl);
				const data = res.body as { user: { email: string }; changed: boolean };
				const summary = data.changed
					? `Listo: ${data.user.email} ya no es administrador.`
					: `Sin cambios: ${data.user.email} no era administrador.`;
				return { code: 0, stdout: lines([summary]), stderr: '' };
			}
			const res = await adminRequest(http, 'PUT', `/admins/${encoded}`);
			if (res.kind !== 'ok') return formatAdminErrorResult(res, http.baseUrl);
			const data = res.body as {
				user: { email: string };
				userCreated: boolean;
				changed: boolean;
			};
			const headline = data.userCreated
				? `Listo: ${data.user.email} es administrador (cuenta creada).`
				: data.changed
					? `Listo: ${data.user.email} es administrador.`
					: `Sin cambios: ${data.user.email} ya era administrador.`;
			return {
				code: 0,
				stdout: lines([headline, `Para entrar: abre ${http.baseUrl}/login y pide tu código.`]),
				stderr: ''
			};
		}
		case 'client-create': {
			const res = await adminRequest(http, 'POST', '/clients', {
				slug: command.slug,
				name: command.name
			});
			if (res.kind !== 'ok') return formatAdminErrorResult(res, http.baseUrl);
			const { client } = res.body as { client: { slug: string; name: string } };
			return {
				code: 0,
				stdout: lines([`Cliente creado: ${client.slug} · ${client.name}`]),
				stderr: ''
			};
		}
		case 'client-rename': {
			const res = await adminRequest(
				http,
				'PATCH',
				`/clients/${encodeURIComponent(command.slug)}`,
				{ name: command.name }
			);
			if (res.kind !== 'ok') return formatAdminErrorResult(res, http.baseUrl);
			const data = res.body as {
				client: { slug: string; name: string };
				previousName: string;
				changed: boolean;
			};
			const summary = data.changed
				? `Nombre cambiado: «${data.previousName}» → «${data.client.name}»`
				: `Sin cambios: ya se llamaba «${data.client.name}»`;
			return { code: 0, stdout: lines([summary]), stderr: '' };
		}
		case 'project-create': {
			const res = await adminRequest(http, 'POST', '/projects', {
				clientSlug: command.clientSlug,
				slug: command.slug,
				name: command.name
			});
			if (res.kind !== 'ok') return formatAdminErrorResult(res, http.baseUrl);
			const { project } = res.body as {
				project: { slug: string; name: string; clientSlug: string };
			};
			return {
				code: 0,
				stdout: lines([
					`Proyecto creado: ${project.slug} · ${project.name} (cliente ${project.clientSlug}, activo)`,
					'Siguiente: `admin invitar` y `admin token crear`.'
				]),
				stderr: ''
			};
		}
		case 'project-rename': {
			const res = await adminRequest(
				http,
				'PATCH',
				`/projects/${encodeURIComponent(command.slug)}`,
				{ name: command.name }
			);
			if (res.kind !== 'ok') return formatAdminErrorResult(res, http.baseUrl);
			const data = res.body as {
				project: { slug: string; name: string };
				previousName: string;
				changed: { name: boolean };
			};
			const summary = data.changed.name
				? `Nombre cambiado: «${data.previousName}» → «${data.project.name}»`
				: `Sin cambios: ya se llamaba «${data.project.name}»`;
			return { code: 0, stdout: lines([summary]), stderr: '' };
		}
		case 'project-status': {
			const res = await adminRequest(
				http,
				'PATCH',
				`/projects/${encodeURIComponent(command.slug)}`,
				{ status: command.status }
			);
			if (res.kind !== 'ok') return formatAdminErrorResult(res, http.baseUrl);
			const data = res.body as {
				project: { slug: string; status: 'active' | 'finished'; closedAt: string | null };
				changed: { status: boolean };
			};
			const label = formatProjectStatus(data.project.status);
			let summary: string;
			if (!data.changed.status) {
				summary = `Sin cambios: ${data.project.slug} ya estaba ${label}.`;
			} else if (data.project.status === 'finished') {
				summary = `Proyecto ${data.project.slug}: terminado (cierre ${formatDateTime(data.project.closedAt)}).`;
			} else {
				summary = `Proyecto ${data.project.slug}: activo.`;
			}
			return { code: 0, stdout: lines([summary]), stderr: '' };
		}
		case 'project-list': {
			const res = await adminRequest(http, 'GET', '/clients');
			if (res.kind !== 'ok') return formatAdminErrorResult(res, http.baseUrl);
			const { clients } = res.body as { clients: AdminClient[] };
			if (clients.length === 0) {
				return { code: 0, stdout: lines(['No hay clientes todavía.']), stderr: '' };
			}
			const out: string[] = [];
			for (const client of clients) {
				out.push(`${client.slug} · ${client.name}`);
				if (client.projects.length === 0) {
					out.push('  (sin proyectos)');
					continue;
				}
				for (const project of client.projects) {
					const statusLabel =
						project.status === 'finished'
							? `terminado ${formatDateTime(project.closedAt)}`
							: 'activo';
					const membersLabel =
						project.memberCount === 1 ? '1 miembro' : `${project.memberCount} miembros`;
					out.push(`  ${project.slug} · ${project.name} · ${statusLabel} · ${membersLabel}`);
				}
			}
			return { code: 0, stdout: lines(out), stderr: '' };
		}
		case 'member-invite': {
			const res = await adminRequest(
				http,
				'POST',
				`/projects/${encodeURIComponent(command.projectSlug)}/members`,
				{ email: command.email }
			);
			if (res.kind !== 'ok') return formatAdminErrorResult(res, http.baseUrl);
			const data = res.body as {
				email: string;
				userCreated: boolean;
				membershipCreated: boolean;
				notified: boolean;
			};
			const out: string[] = [];
			if (data.userCreated) out.push(`Cuenta creada para ${data.email}.`);
			if (data.membershipCreated) {
				out.push(`Ahora es miembro de ${command.projectSlug}.`);
				if (data.notified) {
					out.push('Aviso enviado por correo.');
				} else {
					out.push(
						`Advertencia: el aviso no se pudo enviar; avísale por otro medio que ya puede entrar en ${http.baseUrl}/login.`
					);
				}
			} else {
				out.push(`Ya era miembro de ${command.projectSlug}; no se reenvió el aviso.`);
			}
			return { code: 0, stdout: lines(out), stderr: '' };
		}
		case 'member-remove': {
			const res = await adminRequest(
				http,
				'DELETE',
				`/projects/${encodeURIComponent(command.projectSlug)}/members/${encodeURIComponent(command.email)}`
			);
			if (res.kind !== 'ok') return formatAdminErrorResult(res, http.baseUrl);
			return {
				code: 0,
				stdout: lines([`Listo: ${command.email} ya no es miembro de ${command.projectSlug}.`]),
				stderr: ''
			};
		}
		case 'member-list': {
			const res = await adminRequest(
				http,
				'GET',
				`/projects/${encodeURIComponent(command.projectSlug)}/members`
			);
			if (res.kind !== 'ok') return formatAdminErrorResult(res, http.baseUrl);
			const { members } = res.body as { members: AdminMember[] };
			if (members.length === 0) {
				return { code: 0, stdout: lines(['El proyecto no tiene miembros.']), stderr: '' };
			}
			const out = members.map((m) => {
				const parts = [m.email, `desde ${formatDateTime(m.addedAt)}`];
				if (m.isAdmin) parts.push('admin');
				parts.push(m.verified ? 'ya entró' : 'no ha entrado');
				return parts.join(' · ');
			});
			return { code: 0, stdout: lines(out), stderr: '' };
		}
		case 'token-create': {
			const res = await adminRequest(
				http,
				'POST',
				`/projects/${encodeURIComponent(command.projectSlug)}/tokens`
			);
			if (res.kind !== 'ok') {
				return formatAdminErrorResult(res, http.baseUrl, { tokenCreateHint: true });
			}
			const data = res.body as {
				id: string;
				token: string;
				prefix: string;
				createdAt: string;
				otherActive: number;
			};
			const out = [
				data.token,
				`Id: ${data.id} · prefijo ${data.prefix}`,
				'Guárdalo ahora como secreto AVANCES_TOKEN del repo del proyecto: no se vuelve a mostrar.',
				"El primer envío debe ser completo: corre el workflow a mano con 'all' (underway push --all)."
			];
			if (data.otherActive > 0) {
				const plural = data.otherActive === 1 ? 'token vigente' : 'tokens vigentes';
				out.push(
					`Este proyecto tiene ${data.otherActive} ${plural} más: revoca el anterior cuando el nuevo ya esté en el repo (admin token listar).`
				);
			}
			return { code: 0, stdout: lines(out), stderr: '' };
		}
		case 'token-list': {
			const res = await adminRequest(
				http,
				'GET',
				`/projects/${encodeURIComponent(command.projectSlug)}/tokens`
			);
			if (res.kind !== 'ok') return formatAdminErrorResult(res, http.baseUrl);
			const { tokens } = res.body as { tokens: AdminToken[] };
			if (tokens.length === 0) {
				return { code: 0, stdout: lines(['El proyecto no tiene tokens todavía.']), stderr: '' };
			}
			const out = tokens.map((t) => {
				const state = t.revokedAt ? `revocado ${formatDateTime(t.revokedAt)}` : 'vigente';
				return `${t.id} · ${t.prefix}… · creado ${formatDateTime(t.createdAt)} · último uso ${formatDateTime(t.lastUsedAt)} · ${state}`;
			});
			return { code: 0, stdout: lines(out), stderr: '' };
		}
		case 'token-revoke': {
			const res = await adminRequest(http, 'DELETE', `/tokens/${encodeURIComponent(command.id)}`);
			if (res.kind !== 'ok') return formatAdminErrorResult(res, http.baseUrl);
			const data = res.body as {
				token: { id: string; revokedAt: string | null };
				changed: boolean;
			};
			const summary = data.changed
				? `Token revocado (${data.token.id}).`
				: `Ya estaba revocado desde ${formatDateTime(data.token.revokedAt)}.`;
			return { code: 0, stdout: lines([summary]), stderr: '' };
		}
		case 'spec-reset': {
			const res = await adminRequest(
				http,
				'POST',
				`/projects/${encodeURIComponent(command.projectSlug)}/specs/${encodeURIComponent(command.specId)}/reset`
			);
			if (res.kind !== 'ok') return formatAdminErrorResult(res, http.baseUrl);
			return {
				code: 0,
				stdout: lines([
					`Avance de ${command.specId} borrado; el portal lo mostrará como Por iniciar hasta el siguiente envío.`
				]),
				stderr: ''
			};
		}
	}
}
