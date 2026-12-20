// Esquemas de entrada y formas compartidas de la administración (spec 005-admin, research R6).
// Los usan el portal (validación de cuerpos de `/api/admin/*`) y el CLI (`underway admin ...`).
import { z } from 'zod';
import { projectSlugSchema } from './config.ts';

export const DISPLAY_NAME_MAX_LENGTH = 120;

/** Slug de cliente: mismo formato que el de proyecto (`projectSlugSchema`, máx. 64). */
export const clientSlugSchema = projectSlugSchema;

/** Nombre visible de cliente o proyecto: se recortan bordes, 1 a 120 caracteres, sin saltos de línea. */
export const displayNameSchema = z
	.string()
	.trim()
	.min(1)
	.max(DISPLAY_NAME_MAX_LENGTH)
	.refine((v) => !/[\r\n]/.test(v), {
		message: 'no puede contener saltos de línea'
	});

/** Valores de estado del proyecto en la API (contrato interno en inglés). */
export const PROJECT_STATUS_VALUES = ['active', 'finished'] as const;
export type ProjectStatusValue = (typeof PROJECT_STATUS_VALUES)[number];

export const projectStatusValueSchema = z.enum(PROJECT_STATUS_VALUES);

export const createClientBodySchema = z.strictObject({
	slug: clientSlugSchema,
	name: displayNameSchema
});
export type CreateClientBody = z.output<typeof createClientBodySchema>;

export const renameBodySchema = z.strictObject({
	name: displayNameSchema
});
export type RenameBody = z.output<typeof renameBodySchema>;

export const createProjectBodySchema = z.strictObject({
	clientSlug: clientSlugSchema,
	slug: projectSlugSchema,
	name: displayNameSchema
});
export type CreateProjectBody = z.output<typeof createProjectBodySchema>;

export const updateProjectBodySchema = z
	.strictObject({
		status: projectStatusValueSchema.optional(),
		name: displayNameSchema.optional()
	})
	.refine((v) => v.status !== undefined || v.name !== undefined, {
		message: 'debe incluir al menos status o name'
	});
export type UpdateProjectBody = z.output<typeof updateProjectBodySchema>;

// El formato del correo lo valida `addMember` (`inviteMember`) para responder `400 invalid_email`
// en lugar de `400 invalid_body` (data-model.md).
export const memberBodySchema = z.strictObject({
	email: z.string()
});
export type MemberBody = z.output<typeof memberBodySchema>;

export const emptyBodySchema = z.strictObject({});
export type EmptyBody = z.output<typeof emptyBodySchema>;

export const ADMIN_ERROR_CODES = [
	'not_found',
	'method_not_allowed',
	'payload_too_large',
	'invalid_body',
	'invalid_email',
	'client_exists',
	'project_exists',
	'client_not_found',
	'project_not_found',
	'member_not_found',
	'user_not_found',
	'token_not_found',
	'spec_state_not_found',
	'internal_error'
] as const;
export type AdminErrorCode = (typeof ADMIN_ERROR_CODES)[number];

export interface AdminProjectSummary {
	slug: string;
	name: string;
	status: ProjectStatusValue;
	closedAt: string | null;
	memberCount: number;
	createdAt: string;
}

export interface AdminClient {
	slug: string;
	name: string;
	createdAt: string;
	projects: AdminProjectSummary[];
}

export interface AdminProject {
	slug: string;
	name: string;
	clientSlug: string;
	status: ProjectStatusValue;
	closedAt: string | null;
	createdAt: string;
}

export interface AdminMember {
	email: string;
	isAdmin: boolean;
	verified: boolean;
	addedAt: string;
}

export interface AdminToken {
	id: string;
	prefix: string;
	createdAt: string;
	lastUsedAt: string | null;
	revokedAt: string | null;
}

export interface AdminUser {
	email: string;
	isAdmin: boolean;
}

export interface AdminErrorBody {
	error: AdminErrorCode;
	message: string;
	detail?: unknown;
}
