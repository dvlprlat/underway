import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestD1, type TestD1 } from './d1.js';

// Tablas de §6 (dominio y Better Auth).
const TABLES = [
	'account',
	'clients',
	'events',
	'github_connections',
	'github_deliveries',
	'github_installations',
	'github_repositories',
	'ingest_tokens',
	'notification_deliveries',
	'notification_global_optouts',
	'notification_optouts',
	'notification_runs',
	'project_days',
	'project_members',
	'project_notifications',
	'projects',
	'rate_limit',
	'session',
	'snapshots',
	'spec_states',
	'user',
	'verification'
];

describe('createTestD1', () => {
	let d1: TestD1;
	beforeAll(async () => {
		d1 = await createTestD1();
	});
	afterAll(() => d1.dispose());

	it('aplica las migraciones y deja las tablas de §6 vacías', async () => {
		const { results } = await d1.db
			.prepare(
				"SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name"
			)
			.all<{ name: string }>();
		expect(results.map((r) => r.name)).toEqual(TABLES);
		const users = await d1.db.prepare('SELECT count(*) AS n FROM user').first<{ n: number }>();
		expect(users?.n).toBe(0);
	});

	it('cada llamada da una base independiente', async () => {
		const other = await createTestD1();
		try {
			await other.db
				.prepare("INSERT INTO clients (id, slug, name, created_at) VALUES ('c1', 'uno', 'Uno', 1)")
				.run();
			const here = await d1.db.prepare('SELECT count(*) AS n FROM clients').first<{ n: number }>();
			expect(here?.n).toBe(0);
		} finally {
			await other.dispose();
		}
	});
});
