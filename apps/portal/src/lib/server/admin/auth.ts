// Autenticación de `/api/admin/*` mediante `ADMIN_TOKEN` en tiempo constante (FR-001, research R4).
// Usa SHA-256 con Web Crypto + bucle XOR sin salida temprana: portable entre Cloudflare Workers y Node.

const encoder = new TextEncoder();

async function sha256Bytes(value: string): Promise<Uint8Array> {
	const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
	return new Uint8Array(digest);
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) {
		diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
	}
	return diff === 0;
}

/**
 * Comprueba `Authorization: Bearer <valor>` contra `adminToken`.
 * Un `adminToken` ausente, vacío o solo espacios siempre devuelve `false`.
 */
export async function isAdminAuthorized(
	request: Request,
	adminToken: string | undefined
): Promise<boolean> {
	if (!adminToken || adminToken.trim().length === 0) return false;
	const header = request.headers.get('authorization');
	if (!header) return false;
	const match = /^bearer\s+(.+)$/i.exec(header.trim());
	if (!match) return false;
	const provided = match[1]?.trim() ?? '';
	if (provided.length === 0) return false;

	const [providedHash, expectedHash] = await Promise.all([
		sha256Bytes(provided),
		sha256Bytes(adminToken)
	]);
	return timingSafeEqualBytes(providedHash, expectedHash);
}
