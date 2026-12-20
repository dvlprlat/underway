import { drizzle } from 'drizzle-orm/d1';
import * as schema from './schema';

/**
 * Instancia de Drizzle sobre D1 con el esquema completo. Se crea por request:
 * `getDb(env.DB)`, con `import { env } from 'cloudflare:workers'`.
 */
export const getDb = (d1: D1Database) => drizzle(d1, { schema });

export type Db = ReturnType<typeof getDb>;
