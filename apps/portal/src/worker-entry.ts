// Envoltorio del Worker generado por adapter-cloudflare (spec 013, contracts/tarea.md, R1 y R8).
// Sin imports de SvelteKit ni de `#lib`: se empaqueta/carga directo junto al Worker compilado.

const ONE_CLICK_PATH_RE = /^\/baja\/[A-Za-z0-9_.-]+\/un-clic$/;
const TASK_KEY_CONTEXT = 'avances:tarea:correos:v1';
const encoder = new TextEncoder();

export interface WrappedWorkerEnv {
	PUBLIC_ORIGIN: string;
	BETTER_AUTH_SECRET: string;
}

export interface InnerWorker<E extends WrappedWorkerEnv = WrappedWorkerEnv> {
	fetch(request: Request, env: E, ctx: ExecutionContext): Promise<Response> | Response;
}

export interface WrappedWorker<E extends WrappedWorkerEnv = WrappedWorkerEnv> {
	fetch(request: Request, env: E, ctx: ExecutionContext): Promise<Response> | Response;
	scheduled(controller: ScheduledController, env: E, ctx: ExecutionContext): Promise<void>;
}

async function computeTaskKey(secret: string): Promise<string> {
	if (!secret || secret.trim().length === 0) {
		throw new Error('worker-entry: BETTER_AUTH_SECRET vacío');
	}
	const cryptoKey = await crypto.subtle.importKey(
		'raw',
		encoder.encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const signature = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(TASK_KEY_CONTEXT));
	const bytes = new Uint8Array(signature);
	let hex = '';
	for (const byte of bytes) {
		hex += byte.toString(16).padStart(2, '0');
	}
	return hex;
}

function isOneClickUnsubscribeRequest(request: Request): boolean {
	if (request.method !== 'POST') return false;
	const { pathname } = new URL(request.url);
	return ONE_CLICK_PATH_RE.test(pathname);
}

/**
 * Envuelve el Worker de SvelteKit para:
 * 1. Fijar `Origin: env.PUBLIC_ORIGIN` únicamente en `POST /baja/<token>/un-clic` (RFC 8058, R8).
 * 2. Exponer `scheduled`, que dispara `POST /_tareas/correos` con `x-avances-tarea` dentro de
 *    `ctx.waitUntil` (R1).
 */
export function wrapWorker<E extends WrappedWorkerEnv = WrappedWorkerEnv>(
	worker: InnerWorker<E>
): WrappedWorker<E> {
	return {
		fetch(request: Request, env: E, ctx: ExecutionContext): Promise<Response> | Response {
			if (isOneClickUnsubscribeRequest(request)) {
				const headers = new Headers(request.headers);
				headers.set('origin', env.PUBLIC_ORIGIN);
				const rewritten = new Request(request, { headers });
				return worker.fetch(rewritten, env, ctx);
			}
			return worker.fetch(request, env, ctx);
		},

		async scheduled(controller: ScheduledController, env: E, ctx: ExecutionContext): Promise<void> {
			const task = (async () => {
				const key = await computeTaskKey(env.BETTER_AUTH_SECRET);
				const origin = env.PUBLIC_ORIGIN.replace(/\/+$/, '');
				const request = new Request(`${origin}/_tareas/correos`, {
					method: 'POST',
					headers: {
						'content-type': 'application/json',
						'x-avances-tarea': key
					},
					body: JSON.stringify({ scheduledTime: controller.scheduledTime })
				});
				const response = await worker.fetch(request, env, ctx);
				if (!response.ok) {
					throw new Error(`notifications: tarea interna respondió ${response.status}`);
				}
			})();
			ctx.waitUntil(task);
			await task;
		}
	};
}
