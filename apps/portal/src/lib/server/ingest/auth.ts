// Autenticación del envío (§5.1, §11, research R6): `Authorization: Bearer <token>`, formato antes que
// nada, y búsqueda por hash SHA-256 entre los tokens no revocados. Un token de un proyecto borrado no
// aparece en el join y se trata como inválido.
import { hashIngestToken, INGEST_TOKEN_PATTERN } from '@avances/core';
import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '#lib/server/db/index.js';
import { ingestTokens, projects } from '#lib/server/db/schema.js';

export interface IngestAuth {
	tokenId: string;
	projectId: string;
	projectSlug: string;
	/** `projects.config_json`: última config recibida, o `null`. */
	configJson: string | null;
	status: 'active' | 'finished';
}

/** Token del `Authorization: Bearer`, solo si tiene el formato de §11. */
export function bearerToken(request: Request): string | null {
	const header = request.headers.get('authorization');
	const match = header ? /^Bearer\s+(\S+)\s*$/i.exec(header) : null;
	const token = match?.[1];
	return token && INGEST_TOKEN_PATTERN.test(token) ? token : null;
}

export async function authenticate(db: Db, request: Request): Promise<IngestAuth | null> {
	const token = bearerToken(request);
	if (!token) return null;
	const hash = await hashIngestToken(token);
	const rows = await db
		.select({
			tokenId: ingestTokens.id,
			projectId: projects.id,
			projectSlug: projects.slug,
			configJson: projects.configJson,
			status: projects.status
		})
		.from(ingestTokens)
		.innerJoin(projects, eq(projects.id, ingestTokens.projectId))
		.where(and(eq(ingestTokens.tokenHash, hash), isNull(ingestTokens.revokedAt)))
		.limit(1);
	return rows[0] ?? null;
}
