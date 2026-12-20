// `POST /api/github/webhook` (spec 009, contracts/webhook.md, R2, T107). Sin `cloudflare:workers`: las
// dependencias llegan como parámetro, igual que `handleIngest`.
//
// Orden (cada paso que falla responde y termina sin escribir):
// 1. App sin configurar → 404.  2. `Content-Length` > 25 MB → 413.  3. Faltan cabeceras → 400.
// 4. Cuerpo leído > 25 MB → 413.  5. Firma HMAC-SHA256 del cuerpo crudo → 401.
// 6. JSON y esquema del evento → 400.  7. Entrega repetida → 200 duplicate.  8. Evento.
//
// La firma se verifica antes de interpretar nada (FR-009). Ninguna respuesta ni registro lleva el
// cuerpo del aviso, la firma ni el secreto.
import { eq, lt } from 'drizzle-orm';
import { z } from 'zod';
import { githubConnections, githubDeliveries } from '#lib/server/db/schema.js';
import { jsonResponse } from '#lib/server/ingest/errors.js';
import type { GithubDeps } from './deps.js';
import { readRepo, type ReadResult } from './read-repo.js';
import { applyInstallationEvent, syncInstallations } from './sync.js';

/** Tope de GitHub para un aviso (V8). */
export const MAX_WEBHOOK_BYTES = 26_214_400;

export const WEBHOOK_ERRORS = {
	not_found: { status: 404, message: 'No encontrado.' },
	payload_too_large: { status: 413, message: 'El aviso pesa más de 25 MB.' },
	bad_request: { status: 400, message: 'Faltan cabeceras del aviso de GitHub.' },
	invalid_signature: { status: 401, message: 'La firma del aviso no es válida.' },
	invalid_payload: { status: 400, message: 'El aviso no tiene el formato esperado.' },
	method_not_allowed: { status: 405, message: 'Solo se acepta POST en /api/github/webhook.' },
	internal_error: { status: 500, message: 'Error interno del portal.' }
} as const satisfies Record<string, { status: number; message: string }>;

export type WebhookErrorCode = keyof typeof WEBHOOK_ERRORS;

export function webhookError(code: WebhookErrorCode, headers: HeadersInit = {}): Response {
	const { status, message } = WEBHOOK_ERRORS[code];
	return jsonResponse({ error: code, message }, status, headers);
}

export const webhookMethodNotAllowed = (): Response =>
	webhookError('method_not_allowed', { Allow: 'POST' });

// --- Esquemas de los eventos (solo lo que se usa; lo demás pasa sin validar) ---

const accountSchema = z.looseObject({
	id: z.number().int(),
	login: z.string(),
	type: z.string()
});
const repoRefSchema = z.looseObject({ id: z.number().int(), full_name: z.string() });

export const pushEventSchema = z.looseObject({
	ref: z.string(),
	before: z.string(),
	after: z.string(),
	created: z.boolean(),
	deleted: z.boolean(),
	forced: z.boolean(),
	repository: z.looseObject({
		id: z.number().int(),
		full_name: z.string(),
		owner: z.looseObject({ id: z.number().int() })
	}),
	installation: z.looseObject({ id: z.number().int() })
});
export type PushEvent = z.infer<typeof pushEventSchema>;

export const installationEventSchema = z.looseObject({
	action: z.string(),
	installation: z.looseObject({ id: z.number().int(), account: accountSchema }),
	repositories: z.array(repoRefSchema).optional()
});
export type InstallationEvent = z.infer<typeof installationEventSchema>;

export const installationRepositoriesEventSchema = z.looseObject({
	action: z.string(),
	installation: z.looseObject({ id: z.number().int(), account: accountSchema }),
	/** `all` o `selected`: qué eligió quien instaló, después del cambio. */
	repository_selection: z.string().optional(),
	repositories_added: z.array(repoRefSchema),
	repositories_removed: z.array(repoRefSchema)
});
export type InstallationRepositoriesEvent = z.infer<typeof installationRepositoriesEventSchema>;

const anyObjectSchema = z.looseObject({});

export type WebhookEvent =
	| { name: 'push'; payload: PushEvent }
	| { name: 'installation'; payload: InstallationEvent }
	| { name: 'installation_repositories'; payload: InstallationRepositoriesEvent }
	| { name: 'ping' | 'other'; payload: Record<string, unknown> };

/** Evento ya firmado y validado, o `null` si el JSON no es válido o no cumple su esquema. */
export function parseEvent(eventName: string, body: string): WebhookEvent | null {
	let raw: unknown;
	try {
		raw = JSON.parse(body);
	} catch {
		return null;
	}
	switch (eventName) {
		case 'push': {
			const parsed = pushEventSchema.safeParse(raw);
			return parsed.success ? { name: 'push', payload: parsed.data } : null;
		}
		case 'installation': {
			const parsed = installationEventSchema.safeParse(raw);
			return parsed.success ? { name: 'installation', payload: parsed.data } : null;
		}
		case 'installation_repositories': {
			const parsed = installationRepositoriesEventSchema.safeParse(raw);
			return parsed.success ? { name: 'installation_repositories', payload: parsed.data } : null;
		}
		default: {
			const parsed = anyObjectSchema.safeParse(raw);
			if (!parsed.success) return null;
			return { name: eventName === 'ping' ? 'ping' : 'other', payload: parsed.data };
		}
	}
}

// --- Cuerpo y firma ---

function declaredTooLarge(request: Request): boolean {
	const header = request.headers.get('content-length');
	if (header === null || !/^\d+$/.test(header.trim())) return false;
	return Number(header.trim()) > MAX_WEBHOOK_BYTES;
}

/** Bytes crudos del cuerpo (la firma es sobre ellos), o `null` si pasan de 25 MB. */
async function readRawBody(request: Request): Promise<Uint8Array<ArrayBuffer> | null> {
	if (!request.body) return new Uint8Array();
	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > MAX_WEBHOOK_BYTES) {
			await reader.cancel().catch(() => {});
			return null;
		}
		chunks.push(value);
	}
	const bytes = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes;
}

const SIGNATURE = /^sha256=([0-9a-f]{64})$/;

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
	const bytes = new Uint8Array(hex.length / 2);
	for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
	return bytes;
}

/** HMAC-SHA256 del cuerpo crudo con el secreto, en tiempo constante (`crypto.subtle.verify`, V8). */
export async function verifySignature(
	secret: string,
	body: Uint8Array<ArrayBuffer>,
	header: string
): Promise<boolean> {
	const match = SIGNATURE.exec(header.trim());
	if (!match) return false;
	const key = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['verify']
	);
	return crypto.subtle.verify('HMAC', key, hexToBytes(match[1]), body);
}

export interface WebhookDeps extends GithubDeps {
	request: Request;
}

/** Aviso firmado y validado (pasos 1 a 6), o la respuesta de error. */
export async function acceptWebhook(
	deps: WebhookDeps
): Promise<
	| { ok: true; event: WebhookEvent; deliveryId: string; eventName: string }
	| { ok: false; response: Response }
> {
	const { request, config } = deps;
	const fail = (code: WebhookErrorCode) => ({ ok: false as const, response: webhookError(code) });

	// 1. Sin las cuatro piezas, la ruta no existe (FR-008).
	if (!config) return fail('not_found');
	// 2. Tamaño declarado, sin leer el cuerpo.
	if (declaredTooLarge(request)) return fail('payload_too_large');
	// 3. Cabeceras de GitHub.
	const eventName = request.headers.get('x-github-event')?.trim() ?? '';
	const deliveryId = request.headers.get('x-github-delivery')?.trim() ?? '';
	const signature = request.headers.get('x-hub-signature-256') ?? '';
	if (!eventName || !deliveryId || !signature) return fail('bad_request');
	// 4. Cuerpo crudo contando bytes (no se confía en Content-Length).
	const body = await readRawBody(request);
	if (!body) return fail('payload_too_large');
	// 5. Firma antes de interpretar nada.
	if (!(await verifySignature(config.webhookSecret, body, signature))) {
		return fail('invalid_signature');
	}
	// 6. JSON y esquema del evento.
	const event = parseEvent(eventName, new TextDecoder().decode(body));
	if (!event) return fail('invalid_payload');
	return { ok: true, event, deliveryId, eventName };
}

/** `processPush` en `waitUntil`: nunca rechaza (un error solo se registra por su nombre). */
async function runPush(deps: GithubDeps, push: PushEvent, deliveryId: string): Promise<void> {
	try {
		const result = await processPush(deps, push);
		// Una lectura fallida olvida su entrega: un reenvío manual desde GitHub sí se procesa (R8).
		if (result && !result.ok) await forgetDelivery(deps, deliveryId);
	} catch (error) {
		console.error(
			'github: lectura de push con error inesperado',
			error instanceof Error ? error.name : typeof error
		);
		await forgetDelivery(deps, deliveryId).catch(() => {});
	}
}

/**
 * Relee la lista de repos en `waitUntil` (T133): nunca rechaza. Si falla, queda lo que aplicó el aviso
 * y «Actualizar lista» la corrige.
 */
async function runSync(deps: GithubDeps): Promise<void> {
	try {
		await syncInstallations(deps);
	} catch (error) {
		console.error(
			'github: no se pudo releer la lista de repos',
			error instanceof Error ? error.name : typeof error
		);
	}
}

/** Las entregas se recuerdan 7 días (R8). */
export const DELIVERY_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Registra la entrega (R8, T113): `true` si es nueva, `false` si ya estaba (GitHub reenvía con el mismo
 * `X-GitHub-Delivery`). De paso borra las de más de 7 días (índice por `received_at`).
 */
export async function registerDelivery(
	deps: Pick<GithubDeps, 'db' | 'now'>,
	deliveryId: string,
	eventName: string
): Promise<boolean> {
	const now = deps.now();
	const [inserted] = await deps.db.batch([
		deps.db
			.insert(githubDeliveries)
			.values({ deliveryId, event: eventName, receivedAt: new Date(now) })
			.onConflictDoNothing()
			.returning({ deliveryId: githubDeliveries.deliveryId }),
		deps.db
			.delete(githubDeliveries)
			.where(lt(githubDeliveries.receivedAt, new Date(now - DELIVERY_TTL_MS)))
	]);
	return inserted.length > 0;
}

/** Olvida una entrega, para que un reenvío manual desde GitHub sí se procese (R8). */
export async function forgetDelivery(
	deps: Pick<GithubDeps, 'db'>,
	deliveryId: string
): Promise<void> {
	await deps.db.delete(githubDeliveries).where(eq(githubDeliveries.deliveryId, deliveryId));
}

/**
 * Lectura de un push en segundo plano (contracts/webhook.md, "Lectura de un push"). Pasos 1 a 3: la
 * conexión por `repo_id` (nunca por nombre), ramas y dueño; después `readRepo` marca la lectura en
 * curso (T120) y lee lo que cambió. Devuelve `null` si no había nada que leer.
 */
export async function processPush(deps: GithubDeps, push: PushEvent): Promise<ReadResult | null> {
	const rows = await deps.db
		.select({
			id: githubConnections.id,
			ownerId: githubConnections.ownerId,
			status: githubConnections.status
		})
		.from(githubConnections)
		.where(eq(githubConnections.repoId, push.repository.id))
		.limit(1);
	const connection = rows[0];
	// 1. Sin conexión o sin acceso: nada.
	if (!connection || connection.status !== 'active') return null;
	// 2. Etiquetas y ramas borradas se ignoran.
	if (!push.ref.startsWith('refs/heads/') || push.deleted) return null;
	if (push.repository.owner.id !== connection.ownerId) {
		// El repo pasó a otra cuenta (T123): no se lee nada.
		await deps.db
			.update(githubConnections)
			.set({
				status: 'no_access',
				lastErrorCode: 'owner_changed',
				lastErrorDetail: null,
				lastErrorAt: new Date(deps.now()),
				needsFullRead: true
			})
			.where(eq(githubConnections.id, connection.id));
		return null;
	}
	// 3. Nombre e instalación vigentes, del aviso ya firmado.
	await deps.db
		.update(githubConnections)
		.set({ repoFullName: push.repository.full_name, installationId: push.installation.id })
		.where(eq(githubConnections.id, connection.id));
	return readRepo(deps, connection, { kind: 'push', push }, { background: true });
}

/** Maneja un aviso de GitHub. Nunca lanza: una excepción responde `500 internal_error`. */
export async function handleGithubWebhook(deps: WebhookDeps): Promise<Response> {
	let registered: string | null = null;
	try {
		const accepted = await acceptWebhook(deps);
		if (!accepted.ok) return accepted.response;
		// 7. Entrega repetida.
		if (!(await registerDelivery(deps, accepted.deliveryId, accepted.eventName))) {
			return jsonResponse({ duplicate: true }, 200);
		}
		registered = accepted.deliveryId;
		// 8. Evento.
		const { event } = accepted;
		if (event.name === 'push') {
			// La misma respuesta para un repo conectado y uno que no (FR-013); la lectura sigue después.
			deps.waitUntil(runPush(deps, event.payload, accepted.deliveryId));
			return jsonResponse({ accepted: true }, 202);
		}
		// Avisos de instalación: escrituras cortas en D1, antes de responder (R10).
		if (event.name === 'installation') {
			await applyInstallationEvent(deps, {
				event: 'installation',
				action: event.payload.action,
				installation: event.payload.installation,
				repositories: event.payload.repositories
			});
			return jsonResponse({ ok: true }, 200);
		}
		if (event.name === 'installation_repositories') {
			await applyInstallationEvent(deps, {
				event: 'installation_repositories',
				action: event.payload.action,
				installation: event.payload.installation,
				repositoriesAdded: event.payload.repositories_added,
				repositoriesRemoved: event.payload.repositories_removed
			});
			// Al pasar de "todos los repos" a "solo algunos", GitHub avisa `added` con los elegidos y no
			// dice cuáles dejó fuera: hay que leer la lista completa (T133).
			if (event.payload.action === 'added' && event.payload.repository_selection !== 'all') {
				deps.waitUntil(runSync(deps));
			}
			return jsonResponse({ ok: true }, 200);
		}
		if (event.name === 'ping') return jsonResponse({ ok: true }, 200);
		return jsonResponse({ ignored: true }, 200);
	} catch (error) {
		// Solo el nombre del error: nada del aviso ni de la respuesta de GitHub.
		console.error(
			'github: aviso con error inesperado',
			error instanceof Error ? error.name : typeof error
		);
		if (registered) await forgetDelivery(deps, registered).catch(() => {});
		return webhookError('internal_error');
	}
}
