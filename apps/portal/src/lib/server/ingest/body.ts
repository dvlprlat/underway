// Tope de 1 MB del cuerpo (T43, T45, research R5): adapter-cloudflare 9 no trae límite propio.
// Dos momentos: la cabecera, antes de autenticar (no cuesta nada), y los bytes leídos, después.

export const MAX_BODY_BYTES = 1_048_576;

/** `true` si `Content-Length` declara más del tope. Sin cabecera o con un valor raro: `false`. */
export function declaredLengthTooLarge(request: Request, max = MAX_BODY_BYTES): boolean {
	const header = request.headers.get('content-length');
	if (header === null || !/^\d+$/.test(header.trim())) return false;
	return Number(header.trim()) > max;
}

export type BodyResult = { ok: true; text: string } | { ok: false };

/**
 * Lee el cuerpo contando bytes y corta en cuanto pasa del tope, sin importar lo que diga
 * `Content-Length` (ausente o falso).
 */
export async function readBodyLimited(request: Request, max = MAX_BODY_BYTES): Promise<BodyResult> {
	if (!request.body) return { ok: true, text: '' };
	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > max) {
			await reader.cancel().catch(() => {});
			return { ok: false };
		}
		chunks.push(value);
	}
	const bytes = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return { ok: true, text: new TextDecoder().decode(bytes) };
}
