// Arnés de D1 para pruebas de integración (acuerdo A1 con 003, research R8).
//
// Levanta una D1 local en memoria con `getPlatformProxy` de wrangler (el mismo motor que producción,
// sin red ni credenciales) y le aplica `migrations/*.sql`. No lleva datos de prueba: cada spec los
// agrega con sus propios helpers encima (002: `access-fixtures.ts`).
//
// Uso: una base por archivo de prueba.
//   let d1: TestD1;
//   beforeAll(async () => { d1 = await createTestD1(); });
//   afterAll(() => d1.dispose());
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getPlatformProxy } from 'wrangler';

const PORTAL_DIR = new URL('../../../../', import.meta.url);
const MIGRATIONS_DIR = fileURLToPath(new URL('migrations/', PORTAL_DIR));
const CONFIG_PATH = fileURLToPath(new URL('wrangler.jsonc', PORTAL_DIR));

export interface TestD1 {
	db: D1Database;
	dispose(): Promise<void>;
}

/** Sentencias de las migraciones en orden, partidas como las escribe drizzle-kit. */
export function migrationStatements(): string[] {
	return readdirSync(MIGRATIONS_DIR)
		.filter((name) => name.endsWith('.sql'))
		.sort()
		.flatMap((name) =>
			readFileSync(`${MIGRATIONS_DIR}${name}`, 'utf8').split('--> statement-breakpoint')
		)
		.map((statement) => statement.trim())
		.filter((statement) => statement.length > 0);
}

export async function createTestD1(): Promise<TestD1> {
	const proxy = await getPlatformProxy<{ DB: D1Database }>({
		configPath: CONFIG_PATH,
		persist: false,
		remoteBindings: false
	});
	try {
		const db = proxy.env.DB;
		await db.batch(migrationStatements().map((statement) => db.prepare(statement)));
		return { db, dispose: () => proxy.dispose() };
	} catch (error) {
		await proxy.dispose();
		throw error;
	}
}
