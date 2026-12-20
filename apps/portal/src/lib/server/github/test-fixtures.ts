// Ayudas de las pruebas de la App de GitHub (solo pruebas): dependencias con el falso de GitHub y la D1
// del arnés, conexión sembrada y un `.avances.yml` armado desde una lista de specs.
import { newId } from '@avances/core';
import { getDb } from '#lib/server/db/index.js';
import {
	githubConnections,
	githubInstallations,
	githubRepositories
} from '#lib/server/db/schema.js';
import { readGithubAppConfig } from './config.js';
import type { GithubDeps } from './deps.js';
import { createFakeGithub, type FakeGithub, type FakeRepo } from './fake-github.js';

export const OWNER = { id: 500, login: 'acme', type: 'Organization' as const };
export const INSTALLATION_ID = 10;
export const REPO_ID = 77;
export const WEBHOOK_SECRET = 'secreto-del-webhook-de-prueba';

/** Reloj de prueba: avanza a mano. */
export function testClock(start = Date.parse('2026-12-14T12:00:00Z')) {
	let now = start;
	return {
		now: () => now,
		advance(ms: number) {
			now += ms;
		},
		set(value: number) {
			now = value;
		}
	};
}

export interface GithubTestDeps extends GithubDeps {
	pending: Promise<unknown>[];
	flush(): Promise<void>;
}

export function githubDeps(
	d1: D1Database,
	gh: FakeGithub,
	clock: { now: () => number },
	options: { configured?: boolean } = {}
): GithubTestDeps {
	const pending: Promise<unknown>[] = [];
	return {
		db: getDb(d1),
		config:
			options.configured === false
				? null
				: readGithubAppConfig({
						GITHUB_APP_CLIENT_ID: gh.clientId,
						GITHUB_APP_SLUG: 'avances-prueba',
						GITHUB_APP_PRIVATE_KEY: gh.privateKeyPem,
						GITHUB_WEBHOOK_SECRET: WEBHOOK_SECRET
					}),
		fetch: gh.fetch,
		waitUntil: (promise) => {
			pending.push(promise);
		},
		now: clock.now,
		pending,
		async flush() {
			while (pending.length > 0) await Promise.allSettled(pending.splice(0, pending.length));
		}
	};
}

/** Falso de GitHub con la instalación de `acme` y el repo `acme/tienda` (sin commits). */
export function fakeWithRepo(): { gh: FakeGithub; repo: FakeRepo } {
	const gh = createFakeGithub();
	gh.addInstallation({ id: INSTALLATION_ID, account: OWNER });
	const repo = gh.addRepo({
		id: REPO_ID,
		fullName: 'acme/tienda',
		installationId: INSTALLATION_ID
	});
	return { gh, repo };
}

export interface SpecLine {
	id: string;
	tecnico?: boolean;
	detalle?: boolean;
}

/** `.avances.yml` con una etapa y los specs dados. */
export function avancesYml(project: string, specs: SpecLine[], extra = ''): string {
	const lines = [`proyecto: ${project}`, 'etapas:', '  - nombre: Base', '    specs:'];
	for (const spec of specs) {
		lines.push(`      - id: ${spec.id}`, `        titulo: Spec ${spec.id}`);
		if (spec.tecnico !== undefined) lines.push(`        tecnico: ${String(spec.tecnico)}`);
		if (spec.detalle !== undefined) lines.push(`        detalle: ${String(spec.detalle)}`);
	}
	return `${lines.join('\n')}\n${extra}`;
}

/** Instalación, repo disponible y conexión del repo con el proyecto. Devuelve el id de la conexión. */
export async function seedConnection(
	d1: D1Database,
	projectId: string,
	options: Partial<typeof githubConnections.$inferInsert> = {}
): Promise<string> {
	const db = getDb(d1);
	const at = new Date('2026-12-14T00:00:00Z');
	const id = options.id ?? newId();
	await db
		.insert(githubInstallations)
		.values({
			id: INSTALLATION_ID,
			accountLogin: OWNER.login,
			accountId: OWNER.id,
			accountType: OWNER.type,
			status: 'active',
			createdAt: at,
			updatedAt: at
		})
		.onConflictDoNothing();
	await db
		.insert(githubRepositories)
		.values({
			id: REPO_ID,
			installationId: INSTALLATION_ID,
			fullName: 'acme/tienda',
			available: true,
			updatedAt: at
		})
		.onConflictDoNothing();
	await db.insert(githubConnections).values({
		id,
		projectId,
		repoId: REPO_ID,
		ownerId: OWNER.id,
		installationId: INSTALLATION_ID,
		repoFullName: 'acme/tienda',
		status: 'active',
		connectedAt: at,
		...options
	});
	return id;
}

/** Borra todo lo de GitHub (para empezar cada prueba desde cero). */
export async function resetGithubTables(d1: D1Database): Promise<void> {
	const db = getDb(d1);
	await db.batch([
		db.delete(githubConnections),
		db.delete(githubRepositories),
		db.delete(githubInstallations)
	]);
}
