// Despachador único de `/api/admin/*` (research R3, contracts/admin-api.md).
// Orden de comprobaciones: llave → ruta → método → tamaño (16 KiB) → JSON/esquema → servicio.
import {
	createClientBodySchema,
	createProjectBodySchema,
	emptyBodySchema,
	formatIssues,
	memberBodySchema,
	renameBodySchema,
	updateProjectBodySchema,
	type AdminErrorBody,
	type AdminErrorCode,
	type CreateClientBody,
	type CreateProjectBody,
	type MemberBody,
	type RenameBody,
	type UpdateProjectBody
} from '@avances/core';
import { describeError } from '#lib/server/auth/index.js';
import { declaredLengthTooLarge, readBodyLimited } from '#lib/server/ingest/body.js';
import { isAdminAuthorized } from './auth.js';
import { grantAdmin, revokeAdmin } from './admins.js';
import { createClient, listClients, renameClient } from './clients.js';
import type { AdminDeps } from './deps.js';
import {
	ADMIN_ERROR_STATUS,
	AdminError,
	adminErrorMessage,
	isApiAdminErrorCode
} from './errors.js';
import { addMember, listMembers, removeMember } from './members.js';
import { createProject, updateProject } from './projects.js';
import { resetSpec } from './specs.js';
import { createToken, listTokens, revokeToken } from './tokens.js';

export const MAX_ADMIN_BODY_BYTES = 16 * 1024;

export type AdminHttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export interface BodySchema<T = unknown> {
	safeParse(
		input: unknown
	):
		| { success: true; data: T }
		| { success: false; error: { issues: Parameters<typeof formatIssues>[0] } };
}

export interface AdminRouteResponse {
	status: number;
	body?: unknown;
}

export interface AdminRoute {
	method: AdminHttpMethod;
	/** Segmentos después de `/api/admin/`, p. ej. `['clients', ':slug']`. */
	pattern: readonly string[];
	/** Esquema zod del cuerpo. Omitir en `GET`; en rutas sin datos usar `emptyBodySchema`. */
	bodySchema?: BodySchema;
	handler: (ctx: {
		deps: AdminDeps;
		params: Record<string, string>;
		body: unknown;
	}) => Promise<AdminRouteResponse>;
}

export type AdminApiDeps = AdminDeps & { adminToken: string | undefined };

/** Tabla de rutas de `/api/admin/*`. Cada historia agrega aquí sus entradas. */
export const ADMIN_ROUTES: AdminRoute[] = [
	{
		method: 'GET',
		pattern: ['clients'],
		handler: async ({ deps }) => ({
			status: 200,
			body: { clients: await listClients(deps) }
		})
	},
	{
		method: 'POST',
		pattern: ['clients'],
		bodySchema: createClientBodySchema,
		handler: async ({ deps, body }) => ({
			status: 201,
			body: { client: await createClient(deps, body as CreateClientBody) }
		})
	},
	{
		method: 'PATCH',
		pattern: ['clients', ':slug'],
		bodySchema: renameBodySchema,
		handler: async ({ deps, params, body }) => ({
			status: 200,
			body: await renameClient(deps, params.slug, (body as RenameBody).name)
		})
	},
	{
		method: 'POST',
		pattern: ['projects'],
		bodySchema: createProjectBodySchema,
		handler: async ({ deps, body }) => ({
			status: 201,
			body: { project: await createProject(deps, body as CreateProjectBody) }
		})
	},
	{
		method: 'PATCH',
		pattern: ['projects', ':slug'],
		bodySchema: updateProjectBodySchema,
		handler: async ({ deps, params, body }) => ({
			status: 200,
			body: await updateProject(deps, params.slug, body as UpdateProjectBody)
		})
	},
	{
		method: 'GET',
		pattern: ['projects', ':slug', 'members'],
		handler: async ({ deps, params }) => ({
			status: 200,
			body: { members: await listMembers(deps, params.slug) }
		})
	},
	{
		method: 'POST',
		pattern: ['projects', ':slug', 'members'],
		bodySchema: memberBodySchema,
		handler: async ({ deps, params, body }) => {
			const result = await addMember(deps, params.slug, (body as MemberBody).email);
			return { status: result.membershipCreated ? 201 : 200, body: result };
		}
	},
	{
		method: 'DELETE',
		pattern: ['projects', ':slug', 'members', ':email'],
		bodySchema: emptyBodySchema,
		handler: async ({ deps, params }) => {
			await removeMember(deps, params.slug, params.email);
			return { status: 204 };
		}
	},
	{
		method: 'GET',
		pattern: ['projects', ':slug', 'tokens'],
		handler: async ({ deps, params }) => ({
			status: 200,
			body: { tokens: await listTokens(deps, params.slug) }
		})
	},
	{
		method: 'POST',
		pattern: ['projects', ':slug', 'tokens'],
		bodySchema: emptyBodySchema,
		handler: async ({ deps, params }) => ({
			status: 201,
			body: await createToken(deps, params.slug)
		})
	},
	{
		method: 'DELETE',
		pattern: ['tokens', ':id'],
		bodySchema: emptyBodySchema,
		handler: async ({ deps, params }) => ({
			status: 200,
			body: await revokeToken(deps, params.id)
		})
	},
	{
		method: 'POST',
		pattern: ['projects', ':slug', 'specs', ':specId', 'reset'],
		bodySchema: emptyBodySchema,
		handler: async ({ deps, params }) => {
			await resetSpec(deps, params.slug, params.specId);
			return { status: 204 };
		}
	},
	{
		method: 'PUT',
		pattern: ['admins', ':email'],
		bodySchema: emptyBodySchema,
		handler: async ({ deps, params }) => ({
			status: 200,
			body: await grantAdmin(deps, params.email)
		})
	},
	{
		method: 'DELETE',
		pattern: ['admins', ':email'],
		bodySchema: emptyBodySchema,
		handler: async ({ deps, params }) => ({
			status: 200,
			body: await revokeAdmin(deps, params.email)
		})
	}
];

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' };

function jsonResponse(
	status: number,
	body: unknown,
	extraHeaders?: Record<string, string>
): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: extraHeaders ? { ...JSON_HEADERS, ...extraHeaders } : JSON_HEADERS
	});
}

function errorResponse(
	code: AdminErrorCode,
	detail?: unknown,
	extraHeaders?: Record<string, string>
): Response {
	const payload: AdminErrorBody =
		detail === undefined
			? { error: code, message: adminErrorMessage(code) }
			: { error: code, message: adminErrorMessage(code), detail };
	return jsonResponse(ADMIN_ERROR_STATUS[code], payload, extraHeaders);
}

/** Mismo 404 para llave inválida, ruta inexistente o segmento mal codificado (FR-002). */
function notFoundResponse(): Response {
	return errorResponse('not_found');
}

function parseSegments(pathname: string): string[] | null {
	const prefix = '/api/admin';
	if (pathname === prefix || pathname === `${prefix}/`) return [];
	if (!pathname.startsWith(`${prefix}/`)) return null;
	const raw = pathname.slice(prefix.length + 1);
	// Quitar una sola barra final si existe (`/api/admin/clients/` → `['clients']`).
	const trimmed = raw.endsWith('/') ? raw.slice(0, -1) : raw;
	if (trimmed === '') return [];
	const parts = trimmed.split('/');
	const decoded: string[] = [];
	for (const part of parts) {
		if (part === '') return null;
		try {
			decoded.push(decodeURIComponent(part));
		} catch {
			return null;
		}
	}
	return decoded;
}

function matchPattern(
	pattern: readonly string[],
	segments: readonly string[]
): Record<string, string> | null {
	if (pattern.length !== segments.length) return null;
	const params: Record<string, string> = {};
	for (let i = 0; i < pattern.length; i += 1) {
		const expected = pattern[i];
		const actual = segments[i];
		if (expected.startsWith(':')) {
			params[expected.slice(1)] = actual;
		} else if (expected !== actual) {
			return null;
		}
	}
	return params;
}

export async function handleAdminRequest(deps: AdminApiDeps, request: Request): Promise<Response> {
	// 1. Llave válida antes de cualquier otra comprobación (FR-001, FR-002).
	if (!(await isAdminAuthorized(request, deps.adminToken))) {
		return notFoundResponse();
	}

	// 2. Ruta y método.
	const segments = parseSegments(new URL(request.url).pathname);
	if (segments === null) return notFoundResponse();

	const matching: Array<{ route: AdminRoute; params: Record<string, string> }> = [];
	for (const route of ADMIN_ROUTES) {
		const params = matchPattern(route.pattern, segments);
		if (params !== null) matching.push({ route, params });
	}
	if (matching.length === 0) return notFoundResponse();

	const hit = matching.find((m) => m.route.method === request.method);
	if (!hit) {
		const allow = Array.from(new Set(matching.map((m) => m.route.method))).join(', ');
		return errorResponse('method_not_allowed', undefined, { allow });
	}

	const { route, params } = hit;

	// 3 y 4. Tamaño y cuerpo JSON/esquema.
	let parsedBody: unknown = undefined;
	if (route.method !== 'GET') {
		if (declaredLengthTooLarge(request, MAX_ADMIN_BODY_BYTES)) {
			return errorResponse('payload_too_large');
		}
		const bodyResult = await readBodyLimited(request, MAX_ADMIN_BODY_BYTES);
		if (!bodyResult.ok) {
			return errorResponse('payload_too_large');
		}
		if (route.bodySchema) {
			if (route.bodySchema === emptyBodySchema && bodyResult.text.trim() === '') {
				parsedBody = {};
			} else {
				let rawJson: unknown;
				try {
					rawJson = JSON.parse(bodyResult.text);
				} catch {
					return errorResponse('invalid_body', [
						{ path: '', message: 'el cuerpo no es JSON válido' }
					]);
				}
				const validation = route.bodySchema.safeParse(rawJson);
				if (!validation.success) {
					return errorResponse('invalid_body', formatIssues(validation.error.issues));
				}
				parsedBody = validation.data;
			}
		}
	}

	// 5 y 6. Servicio y conversión de errores.
	try {
		const result = await route.handler({ deps, params, body: parsedBody });
		if (result.status === 204) {
			return new Response(null, { status: 204 });
		}
		return jsonResponse(result.status, result.body);
	} catch (error) {
		if (error instanceof AdminError && isApiAdminErrorCode(error.code)) {
			return errorResponse(error.code);
		}
		// Registra solo el patrón de la ruta (sin correos ni Authorization) y describeError (FR-022).
		console.error(
			'admin: error inesperado en',
			route.method,
			`/${route.pattern.join('/')}`,
			describeError(error)
		);
		return errorResponse('internal_error');
	}
}
