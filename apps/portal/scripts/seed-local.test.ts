// SC-005: correr el seed dos veces deja 1 admin, 1 cliente, 1 proyecto, 1 miembro y 1 token activo.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { newId } from '@avances/core';
import { buildSeedSql, createIngestToken } from './seed-local.ts';

const MIGRATIONS_DIR = fileURLToPath(new URL('../migrations', import.meta.url));

function migratedDb() {
	const db = new DatabaseSync(':memory:');
	db.exec('PRAGMA foreign_keys = ON');
	for (const file of readdirSync(MIGRATIONS_DIR)
		.filter((f) => f.endsWith('.sql'))
		.sort()) {
		for (const stmt of readFileSync(`${MIGRATIONS_DIR}/${file}`, 'utf8').split(
			'--> statement-breakpoint'
		)) {
			if (stmt.trim()) db.exec(stmt);
		}
	}
	return db;
}

const count = (db: DatabaseSync, sql: string) => (db.prepare(sql).get() as { n: number }).n;

describe('createIngestToken', () => {
	it('genera avn_ + 32 bytes en base64url, con hash SHA-256 en hex y prefijo de 6 caracteres', async () => {
		const { token, hash, prefix } = await createIngestToken();
		expect(token).toMatch(/^avn_[A-Za-z0-9_-]{43}$/);
		expect(Buffer.from(token.slice(4), 'base64url')).toHaveLength(32);
		expect(hash).toMatch(/^[0-9a-f]{64}$/);
		expect(prefix).toBe(token.slice(0, 6));
	});
});

describe('seed local', () => {
	it('es repetible: dos corridas dejan un solo registro de cada cosa y un solo token activo', async () => {
		const db = migratedDb();
		const first = await createIngestToken();
		db.exec(buildSeedSql(first, newId(), 1_000));
		const second = await createIngestToken();
		db.exec(buildSeedSql(second, newId(), 2_000));

		expect(count(db, 'SELECT count(*) AS n FROM "user" WHERE is_admin = 1')).toBe(1);
		expect(count(db, 'SELECT count(*) AS n FROM "user" WHERE is_admin = 0')).toBe(1);
		expect(count(db, 'SELECT count(*) AS n FROM clients')).toBe(1);
		expect(count(db, "SELECT count(*) AS n FROM projects WHERE slug = 'demo'")).toBe(1);
		expect(count(db, 'SELECT count(*) AS n FROM projects')).toBe(1);
		expect(count(db, 'SELECT count(*) AS n FROM project_members')).toBe(1);
		expect(count(db, 'SELECT count(*) AS n FROM ingest_tokens WHERE revoked_at IS NULL')).toBe(1);
		expect(count(db, 'SELECT count(*) AS n FROM ingest_tokens')).toBe(2);

		const active = db
			.prepare('SELECT token_hash, prefix FROM ingest_tokens WHERE revoked_at IS NULL')
			.get() as { token_hash: string; prefix: string };
		expect(active.token_hash).toBe(second.hash);
		expect(active.prefix).toBe(second.prefix);

		// el token en claro no se guarda en ninguna columna
		const rows = JSON.stringify(db.prepare('SELECT * FROM ingest_tokens').all());
		expect(rows).not.toContain(second.token);
		expect(rows).not.toContain(first.token);
	});

	it('el miembro de demo no es admin y el proyecto queda activo', async () => {
		const db = migratedDb();
		db.exec(buildSeedSql(await createIngestToken(), newId(), 1_000));
		const member = db
			.prepare(
				'SELECT u.email, u.is_admin FROM project_members pm JOIN "user" u ON u.id = pm.user_id'
			)
			.get() as { email: string; is_admin: number };
		expect(member).toEqual({ email: 'cliente@example.com', is_admin: 0 });
		const project = db.prepare('SELECT status FROM projects').get() as { status: string };
		expect(project.status).toBe('active');
	});
});
