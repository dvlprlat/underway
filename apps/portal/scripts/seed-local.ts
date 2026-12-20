// Seed local (research R7, data-model.md): admin, cliente `ejemplo`, proyecto `demo`, un miembro
// sin permisos de admin y un token de ingesta nuevo. Repetible: ids fijos con ON CONFLICT DO NOTHING;
// cada corrida revoca los tokens activos de `demo` y emite uno nuevo, que se imprime una sola vez.
// Solo toca la base local (`wrangler d1 ... --local`). Uso: pnpm db:seed:local
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createIngestToken, newId, type IngestToken } from '@avances/core';

export const SEED_IDS = {
	admin: 'seed-user-admin',
	member: 'seed-user-cliente',
	client: 'seed-client-ejemplo',
	project: 'seed-project-demo'
} as const;

// Generación y hash de tokens: en @avances/core (token.ts, principio VI), sin APIs de Node para que
// también corran en el Worker. Se reexportan para no cambiar la interfaz del seed.
export { createIngestToken, type IngestToken };

const q = (value: string) => `'${value.replaceAll("'", "''")}'`;

/** SQL del seed. `tokenId` y `now` se pasan para poder probarlo. */
export function buildSeedSql(
	token: Pick<IngestToken, 'hash' | 'prefix'>,
	tokenId: string,
	now: number
) {
	const { admin, member, client, project } = SEED_IDS;
	return `
INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at, is_admin)
VALUES (${q(admin)}, 'Admin de ejemplo', 'admin@example.com', 1, ${now}, ${now}, 1)
ON CONFLICT DO NOTHING;

INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at, is_admin)
VALUES (${q(member)}, 'Cliente de ejemplo', 'cliente@example.com', 0, ${now}, ${now}, 0)
ON CONFLICT DO NOTHING;

INSERT INTO clients (id, slug, name, created_at)
VALUES (${q(client)}, 'ejemplo', 'Cliente de ejemplo', ${now})
ON CONFLICT DO NOTHING;

INSERT INTO projects (id, client_id, slug, name, status, created_at)
VALUES (${q(project)}, ${q(client)}, 'demo', 'Proyecto demo', 'active', ${now})
ON CONFLICT DO NOTHING;

INSERT INTO project_members (project_id, user_id, created_at)
VALUES (${q(project)}, ${q(member)}, ${now})
ON CONFLICT DO NOTHING;

UPDATE ingest_tokens SET revoked_at = ${now}
WHERE project_id = ${q(project)} AND revoked_at IS NULL;

INSERT INTO ingest_tokens (id, project_id, token_hash, prefix, created_at)
VALUES (${q(tokenId)}, ${q(project)}, ${q(token.hash)}, ${q(token.prefix)}, ${now});
`.trim();
}

const PORTAL_DIR = fileURLToPath(new URL('..', import.meta.url));
const WRANGLER = path.join(PORTAL_DIR, 'node_modules', '.bin', 'wrangler');

function wrangler(args: string[]): string {
	return execFileSync(WRANGLER, ['d1', 'execute', 'DB', '--local', ...args], {
		cwd: PORTAL_DIR,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe']
	});
}

function hasMigrations(): boolean {
	const out = wrangler([
		'--json',
		'--command',
		"SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'projects'"
	]);
	const parsed = JSON.parse(out) as { results: { name: string }[] }[];
	return (parsed[0]?.results.length ?? 0) > 0;
}

async function main() {
	if (!hasMigrations()) {
		console.error('Aplica primero las migraciones: pnpm db:migrate:local');
		process.exitCode = 1;
		return;
	}

	const token = await createIngestToken();
	const dir = mkdtempSync(path.join(tmpdir(), 'avances-seed-'));
	const file = path.join(dir, 'seed.sql');
	try {
		writeFileSync(file, buildSeedSql(token, newId(), Date.now()));
		wrangler(['--file', file]);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}

	console.log('Seed local aplicado: admin@example.com (admin), cliente@example.com en demo.');
	console.log(`Token de ingesta de demo: ${token.token}`);
	console.log(
		'Guárdalo ahora: en la base solo queda su hash. Los tokens anteriores quedaron revocados.'
	);
}

const entry = process.argv[1];
if (entry && realpathSync(entry) === fileURLToPath(import.meta.url)) {
	await main();
}
