// Errores de administración, sus códigos HTTP y sus mensajes en español desde Paraglide (R5).
import { ADMIN_ERROR_CODES, type AdminErrorCode } from '@avances/core';
import { formatTime } from '#lib/format.js';
import { m } from '#lib/paraglide/messages.js';

/**
 * Códigos de la sección de GitHub de `/admin` (spec 009, contracts/admin-github.md). Solo los usan las
 * form actions; `/api/admin` (005) sigue respondiendo solo con `ADMIN_ERROR_CODES`.
 */
export const GITHUB_ADMIN_ERROR_CODES = [
	'repo_not_available',
	'repo_already_connected',
	'project_already_connected',
	'github_not_configured'
] as const;
export type GithubAdminErrorCode = (typeof GITHUB_ADMIN_ERROR_CODES)[number];

/**
 * Códigos de la administración guiada (spec 012, data-model.md "Errores nuevos"). Solo de la página:
 * `/api/admin` conserva los suyos.
 */
export const PAGE_ADMIN_ERROR_CODES = [
	'client_name_exists',
	'project_name_exists',
	'slug_unusable',
	'slug_locked',
	'member_already_entered',
	'invite_rate_limited'
] as const;
export type PageAdminErrorCode = (typeof PAGE_ADMIN_ERROR_CODES)[number];
export type PortalAdminErrorCode = AdminErrorCode | GithubAdminErrorCode | PageAdminErrorCode;

/** Lo que un mensaje de la página necesita además del código. */
export interface AdminErrorDetail {
	/** Dirección que se propone en lugar de la escrita. */
	suggestion?: string | undefined;
	/** Nombre del cliente o del proyecto con el que se choca. */
	name?: string;
	clientName?: string;
	/** Dirección del proyecto con el que se choca, para enlazarlo. */
	projectSlug?: string;
	email?: string;
	/** Límite de invitaciones: cuál se pasó y desde cuándo se podrá otra vez. */
	limit?: 'person' | 'admin';
	retryAt?: Date;
}

/** `true` si el código es de `/api/admin` (005). */
export function isApiAdminErrorCode(code: PortalAdminErrorCode): code is AdminErrorCode {
	return (ADMIN_ERROR_CODES as readonly string[]).includes(code);
}

export class AdminError extends Error {
	readonly code: PortalAdminErrorCode;
	readonly detail: AdminErrorDetail;
	constructor(code: PortalAdminErrorCode, detail: AdminErrorDetail = {}) {
		super(adminErrorMessage(code, detail));
		this.name = 'AdminError';
		this.code = code;
		this.detail = detail;
	}
}

export const ADMIN_ERROR_STATUS: Record<PortalAdminErrorCode, number> = {
	not_found: 404,
	method_not_allowed: 405,
	payload_too_large: 413,
	invalid_body: 400,
	invalid_email: 400,
	client_exists: 409,
	project_exists: 409,
	client_not_found: 404,
	project_not_found: 404,
	member_not_found: 404,
	user_not_found: 404,
	token_not_found: 404,
	spec_state_not_found: 404,
	internal_error: 500,
	repo_not_available: 409,
	repo_already_connected: 409,
	project_already_connected: 409,
	github_not_configured: 404,
	client_name_exists: 409,
	project_name_exists: 409,
	slug_unusable: 400,
	slug_locked: 409,
	member_already_entered: 409,
	invite_rate_limited: 429
};

const MESSAGE_BY_CODE: Record<PortalAdminErrorCode, (detail: AdminErrorDetail) => string> = {
	not_found: () => m.admin_error_not_found(),
	method_not_allowed: () => m.admin_error_method_not_allowed(),
	payload_too_large: () => m.admin_error_payload_too_large(),
	invalid_body: () => m.admin_error_invalid_body(),
	invalid_email: () => m.admin_error_invalid_email(),
	client_exists: () => m.admin_error_client_exists(),
	project_exists: ({ suggestion }) =>
		suggestion ? m.admin_error_slug_taken({ suggestion }) : m.admin_error_project_exists(),
	client_not_found: () => m.admin_error_client_not_found(),
	project_not_found: () => m.admin_error_project_not_found(),
	member_not_found: () => m.admin_error_member_not_found(),
	user_not_found: () => m.admin_error_user_not_found(),
	token_not_found: () => m.admin_error_token_not_found(),
	spec_state_not_found: () => m.admin_error_spec_state_not_found(),
	internal_error: () => m.admin_error_internal_error(),
	repo_not_available: () => m.admin_error_repo_not_available(),
	repo_already_connected: () => m.admin_error_repo_already_connected(),
	project_already_connected: () => m.admin_error_project_already_connected(),
	github_not_configured: () => m.admin_error_github_not_configured(),
	client_name_exists: ({ name = '' }) => m.admin_error_client_name_exists({ name }),
	project_name_exists: ({ clientName = '', name = '' }) =>
		m.admin_error_project_name_exists({ client: clientName, name }),
	slug_unusable: ({ suggestion }) =>
		suggestion
			? m.admin_error_slug_unusable_manual({ suggestion })
			: m.admin_error_slug_unusable_name(),
	slug_locked: () => m.admin_error_slug_locked(),
	member_already_entered: ({ email = '' }) => m.admin_error_member_already_entered({ email }),
	invite_rate_limited: ({ limit, retryAt }) => {
		const time = retryAt ? formatTime(retryAt) : '';
		return limit === 'admin'
			? m.admin_error_invite_admin_limit({ time })
			: m.admin_error_invite_person_limit({ time });
	}
};

export function adminErrorMessage(
	code: PortalAdminErrorCode,
	detail: AdminErrorDetail = {}
): string {
	return MESSAGE_BY_CODE[code](detail);
}
