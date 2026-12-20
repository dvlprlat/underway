// Envío al portal (§4.1 paso 6, decisión T40): hasta 3 intentos, con esperas de 1 s y 3 s, ante error
// de red, timeout de 30 s, `429` o `5xx`. Los demás `4xx` no se reintentan.

export const DEFAULT_URL = 'https://avances.astel.mx';
export const RETRY_DELAYS_MS = [1_000, 3_000] as const;
export const TIMEOUT_MS = 30_000;

export interface IngestSuccess {
	snapshotId: string;
	updatedSpecs: string[];
	events: number;
}

export type SendResult =
	| { kind: 'ok'; body: IngestSuccess }
	| { kind: 'rejected'; status: number; error: string; message: string; detail?: unknown }
	| { kind: 'failed'; cause: string };

export interface HttpDeps {
	fetch: typeof globalThis.fetch;
	sleep: (ms: number) => Promise<void>;
	timeoutMs?: number;
}

/** `${AVANCES_URL}/api/ingest`, con `https://avances.astel.mx` si la variable falta o está vacía. */
export function ingestUrl(avancesUrl: string | undefined): string {
	const base = avancesUrl?.trim() || DEFAULT_URL;
	return `${base.replace(/\/+$/, '')}/api/ingest`;
}

type Attempt = SendResult | { kind: 'retry'; cause: string };

async function attempt(deps: HttpDeps, url: string, token: string, body: string): Promise<Attempt> {
	let response: Response;
	try {
		response = await deps.fetch(url, {
			method: 'POST',
			headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
			body,
			signal: AbortSignal.timeout(deps.timeoutMs ?? TIMEOUT_MS)
		});
	} catch (error) {
		const name = (error as { name?: string }).name;
		if (name === 'TimeoutError' || name === 'AbortError') {
			return {
				kind: 'retry',
				cause: `sin respuesta en ${(deps.timeoutMs ?? TIMEOUT_MS) / 1000} s`
			};
		}
		const cause = (error as { cause?: { code?: string } }).cause?.code;
		return {
			kind: 'retry',
			cause: `error de red${cause ? ` (${cause})` : ''}: ${error instanceof Error ? error.message : String(error)}`
		};
	}

	const text = await response.text().catch(() => '');
	let json: unknown;
	try {
		json = text ? JSON.parse(text) : null;
	} catch {
		json = null;
	}
	const errorBody = json as { error?: unknown; message?: unknown; detail?: unknown } | null;

	if (response.status === 429 || response.status >= 500) {
		const code = typeof errorBody?.error === 'string' ? ` ${errorBody.error}` : '';
		return { kind: 'retry', cause: `HTTP ${response.status}${code}` };
	}
	if (response.ok) {
		const ok = json as Partial<IngestSuccess> | null;
		if (ok && typeof ok.snapshotId === 'string' && Array.isArray(ok.updatedSpecs)) {
			return {
				kind: 'ok',
				body: {
					snapshotId: ok.snapshotId,
					updatedSpecs: ok.updatedSpecs,
					events: typeof ok.events === 'number' ? ok.events : 0
				}
			};
		}
		return { kind: 'failed', cause: `respuesta inesperada del portal (HTTP ${response.status})` };
	}
	return {
		kind: 'rejected',
		status: response.status,
		error: typeof errorBody?.error === 'string' ? errorBody.error : `http_${response.status}`,
		message:
			typeof errorBody?.message === 'string'
				? errorBody.message
				: `El portal respondió HTTP ${response.status}.`,
		...(errorBody?.detail !== undefined ? { detail: errorBody.detail } : {})
	};
}

export async function sendPayload(
	deps: HttpDeps,
	url: string,
	token: string,
	payload: unknown
): Promise<SendResult> {
	const body = JSON.stringify(payload);
	let cause = '';
	for (let i = 0; i <= RETRY_DELAYS_MS.length; i++) {
		if (i > 0) await deps.sleep(RETRY_DELAYS_MS[i - 1]!);
		const result = await attempt(deps, url, token, body);
		if (result.kind !== 'retry') return result;
		cause = result.cause;
	}
	return { kind: 'failed', cause };
}
