// Adaptador entre las form actions de SvelteKit y los servicios de 005 (contracts/page-helpers.md).
// No importa `$app` ni `cloudflare:workers` directamente: las dependencias reales salen de platform.ts.
import {
	fail,
	isActionFailure,
	isHttpError,
	isRedirect,
	type ActionFailure,
	type RequestEvent
} from '@sveltejs/kit';
import { m } from '#lib/paraglide/messages.js';
import { requireAdmin } from '#lib/server/auth/guards.js';
import { describeError } from '#lib/server/auth/index.js';
import { isValidProjectSlug } from '#lib/server/auth/normalize.js';
import type { AuthUser } from '#lib/server/auth/types.js';
import { getAuthDeps } from '#lib/server/platform.js';
import type { AdminDeps } from './deps.js';
import { ADMIN_ERROR_STATUS, AdminError, type PortalAdminErrorCode } from './errors.js';

export type FieldName =
	| 'slug'
	| 'name'
	| 'clientSlug'
	| 'clientMode'
	| 'clientName'
	| 'email'
	| 'status'
	| 'repoId'
	| 'mandarCorreos';

const VALID_FIELD_NAMES: ReadonlySet<string> = new Set<FieldName>([
	'slug',
	'name',
	'clientSlug',
	'clientMode',
	'clientName',
	'email',
	'status',
	'repoId',
	'mandarCorreos'
]);

function isFieldName(value: unknown): value is FieldName {
	return typeof value === 'string' && VALID_FIELD_NAMES.has(value);
}

export interface TokenReveal {
	token: string;
	prefix: string;
	otherActive: number;
}

export interface Confirmation {
	kind: 'removeMember' | 'revokeToken' | 'resetSpec' | 'disconnectRepo';
	fields: Record<string, string>;
	title: string;
	consequence: string;
	confirmLabel: string;
}

export interface AdminActionSuccess {
	action: string;
	ok: true;
	message: string;
	reveal?: TokenReveal;
	/** Enlace al proyecto recién creado (`crearProyecto`). */
	createdProjectSlug?: string;
	/** Si el éxito incluye una alerta (p. ej. aviso de invitación no enviado). */
	alert?: boolean;
	/** Identificador del cliente afectado cuando varios formularios comparten acción. */
	targetSlug?: string;
}

export interface AdminActionFailure {
	action: string;
	ok: false;
	message: string;
	errors?: Partial<Record<FieldName, string>>;
	values?: Partial<Record<FieldName, string>>;
	targetSlug?: string;
	/** Dirección del proyecto ya existente cuando falla por `project_name_exists`. */
	existingProjectSlug?: string;
}

export interface AdminActionConfirm {
	action: string;
	confirm: Confirmation;
}

export type AdminActionResult = AdminActionSuccess | AdminActionFailure | AdminActionConfirm;

export interface SafeParseable<T> {
	safeParse(
		input: unknown
	):
		| { success: true; data: T }
		| { success: false; error: { issues: { path: readonly PropertyKey[] }[] } };
}

export interface AdminActionContext {
	admin: AuthUser;
	deps: AdminDeps;
	/** Guarda los valores del formulario para conservarlos si el servicio lanza `AdminError`. */
	setValues: (values: Partial<Record<FieldName, string>>, targetSlug?: string) => void;
	/** Para el registro, cuando la dirección del proyecto no viene en la URL (al crearlo). */
	setProject: (slug: string) => void;
}

/** Dependencias reales a partir de `getAuthDeps()`: `{ db, sendEmail, origin, now }`. */
export function adminDeps(): AdminDeps {
	const { db, sendEmail, baseURL, brandName, logo } = getAuthDeps();
	return {
		db,
		sendEmail,
		origin: baseURL,
		brandName,
		logo,
		now: () => new Date()
	};
}

function fieldForAdminError(code: PortalAdminErrorCode, action: string): FieldName | undefined {
	if (
		code === 'client_exists' ||
		code === 'project_exists' ||
		code === 'slug_unusable' ||
		code === 'slug_locked'
	)
		return 'slug';
	if (code === 'client_not_found' && (action === 'crearProyecto' || action === 'crear'))
		return 'clientSlug';
	if (code === 'client_name_exists') return action === 'crearCliente' ? 'name' : 'clientName';
	if (code === 'project_name_exists' && action === 'crear') return 'name';
	if (code === 'invalid_email') return 'email';
	if (
		action === 'conectarRepo' &&
		(code === 'repo_not_available' || code === 'repo_already_connected')
	)
		return 'repoId';
	return undefined;
}

function fieldErrorMessage(field: FieldName): string {
	switch (field) {
		case 'slug':
		case 'clientSlug':
			return m.admin_field_slug();
		case 'name':
		case 'clientName':
			return m.admin_field_name();
		case 'clientMode':
		case 'mandarCorreos':
			return m.admin_error_invalid_body();
		case 'email':
			return m.admin_field_email();
		case 'status':
			return m.admin_field_status();
		case 'repoId':
			return m.admin_error_repo_not_available();
	}
}

/**
 * Una línea por acción que cambia algo (FR-055, T179): qué fue, quién (identificador interno), en qué
 * proyecto y si salió bien. Nunca correos, llaves ni lo que se escribió.
 */
function logAction(action: string, adminId: string, project: string | null, ok: boolean): void {
	console.log(
		`admin: acción=${action} admin=${adminId} proyecto=${project ?? '-'} resultado=${ok ? 'ok' : 'error'}`
	);
}

/** El primer paso de una confirmación (T81) no cambia nada. */
function isConfirmStep(result: unknown): boolean {
	return typeof result === 'object' && result !== null && 'confirm' in result;
}

/**
 * Envoltorio obligatorio de toda action de `/admin` (research R2, R13).
 * Exige sesión de admin con la URL sin query antes de leer o escribir nada.
 */
export function adminAction<T, E extends RequestEvent = RequestEvent>(
	action: string,
	handler: (event: E, ctx: AdminActionContext) => Promise<T>
): (event: E) => Promise<T | ActionFailure<AdminActionFailure>> {
	return async (event) => {
		// Sin query (`?/accion`): tras iniciar sesión se vuelve a la página por GET (R13).
		const urlWithoutQuery = new URL(event.url.pathname, event.url.origin);
		const admin = requireAdmin({ locals: event.locals, url: urlWithoutQuery });
		const deps = adminDeps();

		let savedValues: Partial<Record<FieldName, string>> | undefined;
		let savedTargetSlug: string | undefined;
		const setValues = (values: Partial<Record<FieldName, string>>, targetSlug?: string) => {
			savedValues = values;
			savedTargetSlug = targetSlug;
		};

		// Solo la dirección con formato válido: el resto de la URL no llega a los registros.
		const { slug } = event.params;
		let project = slug && isValidProjectSlug(slug) ? slug : null;
		const setProject = (created: string) => {
			project = created;
		};

		try {
			const result = await handler(event, { admin, deps, setValues, setProject });
			if (!isConfirmStep(result)) {
				logAction(action, admin.id, project, !isActionFailure(result));
			}
			return result;
		} catch (err) {
			// Redirigir es la forma de terminar bien de algunas acciones.
			logAction(action, admin.id, project, isRedirect(err));
			if (isRedirect(err) || isHttpError(err)) {
				throw err;
			}
			if (err instanceof AdminError) {
				const status = ADMIN_ERROR_STATUS[err.code];
				const { message } = err;
				const field = fieldForAdminError(err.code, action);
				const failure: AdminActionFailure = { action, ok: false, message };
				if (field) {
					failure.errors = { [field]: message };
				}
				if (savedValues) {
					failure.values = savedValues;
				}
				if (savedTargetSlug) {
					failure.targetSlug = savedTargetSlug;
				}
				if (err.detail.projectSlug) {
					failure.existingProjectSlug = err.detail.projectSlug;
				}
				return fail(status, failure);
			}
			// Nunca imprime datos del formulario ni correos/códigos (FR-021).
			console.error(`admin: falló ${action}`, describeError(err));
			return fail(500, {
				action,
				ok: false,
				message: m.admin_error_internal_error()
			} satisfies AdminActionFailure);
		}
	};
}

/**
 * Lee solo los campos `names` del `FormData` como texto (un campo ausente es `''`);
 * ignora campos extra para no romper los esquemas estrictos de `@avances/core`.
 */
export function readFields<N extends string>(
	form: FormData,
	names: readonly N[]
): Record<N, string> {
	const result = {} as Record<N, string>;
	for (const name of names) {
		const raw = form.get(name);
		result[name] = typeof raw === 'string' ? raw : '';
	}
	return result;
}

/**
 * Valida con un esquema de `@avances/core`; si falla, devuelve `fail(400, ...)`
 * con el primer error de cada campo en Paraglide y los valores escritos conservados.
 */
export function parseOrFail<T>(
	action: string,
	schema: SafeParseable<T>,
	input: Record<string, string>,
	targetSlug?: string
): { ok: true; data: T } | { ok: false; failure: ActionFailure<AdminActionFailure> } {
	const parsed = schema.safeParse(input);
	if (parsed.success) {
		return { ok: true, data: parsed.data };
	}

	const errors: Partial<Record<FieldName, string>> = {};
	for (const issue of parsed.error.issues) {
		const key = issue.path[0];
		if (isFieldName(key) && errors[key] === undefined) {
			errors[key] = fieldErrorMessage(key);
		}
	}

	const values: Partial<Record<FieldName, string>> = {};
	for (const [key, val] of Object.entries(input)) {
		if (isFieldName(key)) {
			values[key] = val;
		}
	}

	const failure: AdminActionFailure = {
		action,
		ok: false,
		message: m.admin_error_invalid_body(),
		errors,
		values
	};
	if (targetSlug) {
		failure.targetSlug = targetSlug;
	}

	return { ok: false, failure: fail(400, failure) };
}

/** `true` si el formulario trae `confirmar=si` (paso 2 de T81). */
export function isConfirmed(form: FormData): boolean {
	return form.get('confirmar') === 'si';
}
