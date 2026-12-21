// Prueba de esquema (research R9): aplica las migraciones de `migrations/` sobre SQLite en memoria
// y compara tablas, columnas, nulabilidad, defaults, llaves e índices contra data-model.md y §6.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { beforeAll, describe, expect, it } from 'vitest';
import {
	EVENT_TYPES as CORE_EVENT_TYPES,
	SPEC_STATUSES as CORE_SPEC_STATUSES
} from '@avances/core';
import { EVENT_TYPES, SPEC_STATUSES } from './schema';

const MIGRATIONS_DIR = fileURLToPath(new URL('../../../../migrations', import.meta.url));

/** [tipo, not null, default (tal como lo guarda SQLite), posición en la PK (0 = no es PK)] */
type Col = [type: string, notNull: boolean, dflt: string | null, pk: number];
type Fk = [from: string, table: string, to: string, onDelete: string];

interface TableSpec {
	columns: Record<string, Col>;
	/** índices únicos que no son la PK, como listas de columnas */
	unique?: string[][];
	/** índices no únicos, como listas de columnas */
	indexes?: string[][];
	fks?: Fk[];
}

const T = 'text';
const I = 'integer';
const pk = (type: string): Col => [type, true, null, 1];
const req = (type: string, dflt: string | null = null): Col => [type, true, dflt, 0];
const opt = (type: string): Col => [type, false, null, 0];
/** Default que el CLI de Better Auth pone a created_at/updated_at: ahora en epoch ms. */
const NOW_MS = "cast(unixepoch('subsecond') * 1000 as integer)";
const stamp = (): Col => [I, true, NOW_MS, 0];

const EXPECTED: Record<string, TableSpec> = {
	// ---- Dominio (§6) ----
	clients: {
		columns: { id: pk(T), slug: req(T), name: req(T), created_at: req(I) },
		unique: [['slug']]
	},
	projects: {
		columns: {
			id: pk(T),
			client_id: req(T),
			slug: req(T),
			name: req(T),
			status: req(T, "'active'"),
			closed_at: opt(I),
			config_json: opt(T),
			config_received_at: opt(I),
			created_at: req(I),
			history_backfilled_at: opt(I)
		},
		unique: [['slug']],
		fks: [['client_id', 'clients', 'id', 'NO ACTION']]
	},
	project_members: {
		columns: {
			project_id: [T, true, null, 1],
			user_id: [T, true, null, 2],
			created_at: req(I)
		},
		indexes: [['user_id']],
		fks: [
			['project_id', 'projects', 'id', 'CASCADE'],
			['user_id', 'user', 'id', 'CASCADE']
		]
	},
	ingest_tokens: {
		columns: {
			id: pk(T),
			project_id: req(T),
			token_hash: req(T),
			prefix: req(T),
			created_at: req(I),
			last_used_at: opt(I),
			revoked_at: opt(I)
		},
		unique: [['token_hash']],
		fks: [['project_id', 'projects', 'id', 'CASCADE']]
	},
	snapshots: {
		columns: {
			id: pk(T),
			project_id: req(T),
			branch: req(T),
			commit: req(T),
			base_commit: opt(T),
			received_at: req(I),
			payload_json: req(T),
			source: req(T, "'token'")
		},
		fks: [['project_id', 'projects', 'id', 'CASCADE']]
	},
	spec_states: {
		columns: {
			project_id: [T, true, null, 1],
			spec_id: [T, true, null, 2],
			status: req(T),
			tasks_total: req(I, '0'),
			tasks_done: req(I, '0'),
			items_json: opt(T),
			has_spec: req(I, 'false'),
			has_plan: req(I, 'false'),
			has_tasks: req(I, 'false'),
			branch: opt(T),
			commit: opt(T),
			snapshot_id: opt(T),
			updated_at: req(I)
		},
		fks: [
			['project_id', 'projects', 'id', 'CASCADE'],
			['snapshot_id', 'snapshots', 'id', 'NO ACTION']
		]
	},
	events: {
		columns: {
			id: pk(T),
			project_id: req(T),
			spec_id: opt(T),
			stage_name: opt(T),
			type: req(T),
			detail_json: req(T),
			snapshot_id: opt(T),
			created_at: req(I)
		},
		indexes: [['project_id', 'created_at']],
		fks: [
			['project_id', 'projects', 'id', 'CASCADE'],
			['snapshot_id', 'snapshots', 'id', 'NO ACTION']
		]
	},
	project_days: {
		columns: {
			project_id: [T, true, null, 1],
			day: [T, true, null, 2],
			stages_json: req(T),
			recorded_at: req(I)
		},
		fks: [['project_id', 'projects', 'id', 'CASCADE']]
	},

	// ---- App de GitHub (spec 009, data-model.md) ----
	github_installations: {
		columns: {
			id: pk(I),
			account_login: req(T),
			account_id: req(I),
			account_type: req(T),
			status: req(T),
			created_at: req(I),
			updated_at: req(I)
		}
	},
	github_repositories: {
		columns: {
			id: pk(I),
			installation_id: req(I),
			full_name: req(T),
			available: req(I),
			updated_at: req(I)
		},
		indexes: [['installation_id']],
		fks: [['installation_id', 'github_installations', 'id', 'NO ACTION']]
	},
	github_connections: {
		columns: {
			id: pk(T),
			project_id: req(T),
			repo_id: req(I),
			owner_id: req(I),
			installation_id: req(I),
			repo_full_name: req(T),
			default_branch: opt(T),
			status: req(T),
			needs_full_read: req(I, 'false'),
			read_started_at: opt(I),
			connected_by: opt(T),
			connected_at: req(I),
			last_attempt_at: opt(I),
			last_read_at: opt(I),
			last_read_branch: opt(T),
			last_read_commit: opt(T),
			last_error_code: opt(T),
			last_error_detail: opt(T),
			last_error_at: opt(I)
		},
		unique: [['project_id'], ['repo_id']],
		fks: [
			['project_id', 'projects', 'id', 'CASCADE'],
			['connected_by', 'user', 'id', 'SET NULL']
		]
	},
	github_deliveries: {
		columns: { delivery_id: pk(T), event: req(T), received_at: req(I) },
		indexes: [['received_at']]
	},

	// ---- Better Auth (generadas con su CLI; columnas en snake_case, research R4) ----
	user: {
		columns: {
			id: pk(T),
			name: req(T),
			email: req(T),
			email_verified: req(I, 'false'),
			image: opt(T),
			created_at: stamp(),
			updated_at: stamp(),
			is_admin: req(I, 'false')
		},
		unique: [['email']]
	},
	session: {
		columns: {
			id: pk(T),
			expires_at: req(I),
			token: req(T),
			created_at: stamp(),
			updated_at: req(I),
			ip_address: opt(T),
			user_agent: opt(T),
			user_id: req(T)
		},
		unique: [['token']],
		indexes: [['user_id']],
		fks: [['user_id', 'user', 'id', 'CASCADE']]
	},
	account: {
		columns: {
			id: pk(T),
			account_id: req(T),
			provider_id: req(T),
			user_id: req(T),
			access_token: opt(T),
			refresh_token: opt(T),
			id_token: opt(T),
			access_token_expires_at: opt(I),
			refresh_token_expires_at: opt(I),
			scope: opt(T),
			password: opt(T),
			created_at: stamp(),
			updated_at: req(I)
		},
		indexes: [['user_id']],
		fks: [['user_id', 'user', 'id', 'CASCADE']]
	},
	verification: {
		columns: {
			id: pk(T),
			identifier: req(T),
			value: req(T),
			expires_at: req(I),
			created_at: stamp(),
			updated_at: stamp()
		},
		indexes: [['identifier']]
	},
	// El CLI de Better Auth nombra la tabla `rate_limit` (modelo `rateLimit`).
	rate_limit: {
		columns: {
			id: pk(T),
			key: req(T),
			count: req(I),
			last_request: req(I)
		},
		unique: [['key']]
	},
	// ---- Correos de avance (spec 013) ----
	project_notifications: {
		columns: {
			project_id: pk(T),
			enabled: req(I),
			changed_at: req(I),
			changed_by: opt(T),
			baseline_json: opt(T),
			baseline_status: opt(T),
			baseline_day: opt(T),
			baseline_skip_json: opt(T),
			baseline_at: opt(I)
		},
		fks: [
			['project_id', 'projects', 'id', 'CASCADE'],
			['changed_by', 'user', 'id', 'SET NULL']
		]
	},
	notification_optouts: {
		columns: {
			user_id: [T, true, null, 1],
			project_id: [T, true, null, 2],
			source: req(T),
			created_at: req(I)
		},
		fks: [
			['user_id', 'user', 'id', 'CASCADE'],
			['project_id', 'projects', 'id', 'CASCADE']
		]
	},
	notification_global_optouts: {
		columns: {
			user_id: pk(T),
			source: req(T),
			created_at: req(I)
		},
		fks: [['user_id', 'user', 'id', 'CASCADE']]
	},
	notification_runs: {
		columns: {
			project_id: [T, true, null, 1],
			day: [T, true, null, 2],
			run_id: req(T),
			compared_day: opt(T),
			baseline_day: opt(T),
			digest_json: opt(T),
			created_at: req(I)
		},
		fks: [['project_id', 'projects', 'id', 'CASCADE']]
	},
	notification_deliveries: {
		columns: {
			project_id: [T, true, null, 1],
			day: [T, true, null, 2],
			user_id: [T, true, null, 3],
			status: req(T),
			attempts: req(I, '0'),
			last_error_code: opt(T),
			updated_at: req(I),
			sent_at: opt(I)
		},
		indexes: [['day', 'status']],
		fks: [
			['project_id', 'projects', 'id', 'CASCADE'],
			['user_id', 'user', 'id', 'CASCADE']
		]
	}
};

interface ColumnInfo {
	name: string;
	type: string;
	notnull: number;
	dflt_value: string | null;
	pk: number;
}
interface IndexInfo {
	name: string;
	unique: number;
	origin: string;
}
interface FkInfo {
	from: string;
	table: string;
	to: string;
	on_delete: string;
}

let db: DatabaseSync;

function migrationFiles(): string[] {
	return readdirSync(MIGRATIONS_DIR)
		.filter((f) => f.endsWith('.sql'))
		.sort();
}

function applyMigrations(target: DatabaseSync) {
	for (const file of migrationFiles()) {
		const sql = readFileSync(`${MIGRATIONS_DIR}/${file}`, 'utf8');
		// drizzle-kit separa sentencias con este marcador
		for (const stmt of sql.split('--> statement-breakpoint')) {
			if (stmt.trim()) target.exec(stmt);
		}
	}
}

function tables(): string[] {
	return (
		db
			.prepare(
				"SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
			)
			.all() as { name: string }[]
	).map((r) => r.name);
}

function indexColumns(name: string): string[] {
	return (db.prepare(`PRAGMA index_info("${name}")`).all() as { name: string }[]).map(
		(r) => r.name
	);
}

beforeAll(() => {
	db = new DatabaseSync(':memory:');
	db.exec('PRAGMA foreign_keys = ON');
	applyMigrations(db);
});

describe('migraciones', () => {
	it('existe al menos una migración versionada', () => {
		expect(migrationFiles().length).toBeGreaterThan(0);
	});

	it('crean exactamente las tablas de §6 y de Better Auth, sin tablas extra', () => {
		expect(tables()).toEqual(Object.keys(EXPECTED).sort());
	});
});

describe.each(Object.entries(EXPECTED))('tabla %s', (table, spec) => {
	it('tiene las columnas, tipos, nulabilidad, defaults y PK esperados', () => {
		const actual = Object.fromEntries(
			(db.prepare(`PRAGMA table_info("${table}")`).all() as unknown as ColumnInfo[]).map((c) => [
				c.name,
				[c.type.toLowerCase(), c.notnull === 1, c.dflt_value, c.pk] satisfies Col
			])
		);
		expect(actual).toEqual(spec.columns);
	});

	it('tiene los índices únicos y no únicos esperados', () => {
		const list = (db.prepare(`PRAGMA index_list("${table}")`).all() as unknown as IndexInfo[])
			.filter((i) => i.origin !== 'pk')
			.map((i) => ({ unique: i.unique === 1, columns: indexColumns(i.name) }));
		const sortCols = (xs: string[][]) => xs.map((c) => c.join(',')).sort();
		expect(sortCols(list.filter((i) => i.unique).map((i) => i.columns))).toEqual(
			sortCols(spec.unique ?? [])
		);
		expect(sortCols(list.filter((i) => !i.unique).map((i) => i.columns))).toEqual(
			sortCols(spec.indexes ?? [])
		);
	});

	it('tiene las llaves foráneas esperadas', () => {
		const fks = (db.prepare(`PRAGMA foreign_key_list("${table}")`).all() as unknown as FkInfo[])
			.map((f) => [f.from, f.table, f.to, f.on_delete].join(' '))
			.sort();
		expect(fks).toEqual((spec.fks ?? []).map((f) => f.join(' ')).sort());
	});
});

describe('migración 0001_conexion_github (spec 009)', () => {
	it('solo agrega: CREATE TABLE, CREATE INDEX y ALTER TABLE … ADD', () => {
		const sql = readFileSync(`${MIGRATIONS_DIR}/0001_conexion_github.sql`, 'utf8');
		const statements = sql
			.split('--> statement-breakpoint')
			.map((stmt) => stmt.trim())
			.filter((stmt) => stmt.length > 0);
		expect(statements.length).toBeGreaterThan(0);
		for (const stmt of statements) {
			expect(stmt).toMatch(
				/^(CREATE TABLE|CREATE INDEX|CREATE UNIQUE INDEX|ALTER TABLE `\w+` ADD `)/
			);
		}
	});

	it('snapshots.source vale token si no se indica (filas de antes de 009)', () => {
		db.exec(
			"INSERT INTO clients VALUES ('c1','c1','C',0); INSERT INTO projects (id, client_id, slug, name, created_at) VALUES ('p1','c1','p1','P',0); INSERT INTO snapshots (id, project_id, branch, \"commit\", received_at, payload_json) VALUES ('s1','p1','main','abc',0,'{}')"
		);
		expect(db.prepare("SELECT source FROM snapshots WHERE id = 's1'").get()).toEqual({
			source: 'token'
		});
	});
});

describe('migración 0002_historial_dias (spec 011)', () => {
	it('solo agrega: CREATE TABLE y ALTER TABLE … ADD', () => {
		const sql = readFileSync(`${MIGRATIONS_DIR}/0002_historial_dias.sql`, 'utf8');
		const statements = sql
			.split('--> statement-breakpoint')
			.map((stmt) => stmt.trim())
			.filter((stmt) => stmt.length > 0);
		expect(statements).toHaveLength(2);
		for (const stmt of statements) {
			expect(stmt).toMatch(
				/^(CREATE TABLE|CREATE INDEX|CREATE UNIQUE INDEX|ALTER TABLE `\w+` ADD `)/
			);
		}
	});

	it('projects.history_backfilled_at queda NULL si no se indica (filas de antes de 011)', () => {
		expect(db.prepare("SELECT history_backfilled_at FROM projects WHERE id = 'p1'").get()).toEqual({
			history_backfilled_at: null
		});
	});
});

// contracts/core-api.md (003): schema.ts no importa de core, así que esta prueba ata los dos arreglos.
describe('enums compartidos con @avances/core', () => {
	it('SPEC_STATUSES y EVENT_TYPES son los mismos', () => {
		expect(SPEC_STATUSES).toEqual(CORE_SPEC_STATUSES);
		expect(EVENT_TYPES).toEqual(CORE_EVENT_TYPES);
	});
});
