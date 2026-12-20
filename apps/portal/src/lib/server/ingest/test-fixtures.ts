// Datos de prueba de la ingesta (solo pruebas), encima del arnés compartido `testing/d1.ts`
// (acuerdo A1: los datos de cada spec nunca van dentro de d1.ts).
import { createIngestToken, newId } from '@avances/core';
import { eq } from 'drizzle-orm';
import { getDb } from '#lib/server/db/index.js';
import {
	clients,
	events,
	ingestTokens,
	projectDays,
	projects,
	snapshots,
	specStates
} from '#lib/server/db/schema.js';

export interface FixtureProject {
	projectId: string;
	slug: string;
	tokenId: string;
	/** Token en claro, para el `Authorization: Bearer`. */
	token: string;
}

export interface IngestFixtures {
	clientId: string;
	demo: FixtureProject;
	otro: FixtureProject;
	createdAt: Date;
}

/** Inserta un cliente, los proyectos `demo` y `otro` (activos, sin config) y un token de cada uno. */
export async function seedIngestFixtures(d1: D1Database): Promise<IngestFixtures> {
	const db = getDb(d1);
	const createdAt = new Date('2026-12-01T00:00:00Z');
	const clientId = newId();
	await db.insert(clients).values({ id: clientId, slug: 'ejemplo', name: 'Ejemplo', createdAt });
	const project = async (slug: string): Promise<FixtureProject> => {
		const projectId = newId();
		const tokenId = newId();
		const { token, hash, prefix } = await createIngestToken();
		await db.insert(projects).values({ id: projectId, clientId, slug, name: slug, createdAt });
		await db
			.insert(ingestTokens)
			.values({ id: tokenId, projectId, tokenHash: hash, prefix, createdAt });
		return { projectId, slug, tokenId, token };
	};
	return { clientId, demo: await project('demo'), otro: await project('otro'), createdAt };
}

/** Deja la base como quedó al sembrar: sin envíos, estados ni eventos, proyectos y tokens limpios. */
export async function resetIngestTables(d1: D1Database): Promise<void> {
	const db = getDb(d1);
	await db.batch([
		db.delete(projectDays),
		db.delete(events),
		db.delete(specStates),
		db.delete(snapshots),
		db.update(projects).set({
			configJson: null,
			configReceivedAt: null,
			status: 'active',
			closedAt: null,
			historyBackfilledAt: null
		}),
		db.update(ingestTokens).set({ lastUsedAt: null, revokedAt: null })
	]);
}

/** Revoca el token de un proyecto (para probar el 401 de un token revocado). */
export async function revokeToken(d1: D1Database, tokenId: string, at = new Date()): Promise<void> {
	await getDb(d1).update(ingestTokens).set({ revokedAt: at }).where(eq(ingestTokens.id, tokenId));
}

/** Foto de todo lo que escribe la ingesta, para comprobar que un rechazo no cambió nada (SC-005). */
export async function countIngestRows(d1: D1Database) {
	const db = getDb(d1);
	const [snapshotRows, stateRows, eventRows, projectRows, tokenRows] = await Promise.all([
		db.select().from(snapshots),
		db.select().from(specStates),
		db.select().from(events),
		db
			.select({
				id: projects.id,
				configJson: projects.configJson,
				configReceivedAt: projects.configReceivedAt,
				status: projects.status,
				closedAt: projects.closedAt
			})
			.from(projects)
			.orderBy(projects.slug),
		db
			.select({
				id: ingestTokens.id,
				lastUsedAt: ingestTokens.lastUsedAt,
				revokedAt: ingestTokens.revokedAt
			})
			.from(ingestTokens)
			.orderBy(ingestTokens.id)
	]);
	return {
		snapshots: snapshotRows.length,
		specStates: stateRows.length,
		events: eventRows.length,
		projects: projectRows,
		tokens: tokenRows
	};
}
