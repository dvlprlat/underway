import { defineConfig } from 'drizzle-kit';

// Solo para `drizzle-kit generate` (research R3): escribe el SQL en ./migrations.
// Las migraciones se aplican con `wrangler d1 migrations apply`, nunca con drizzle-kit.
export default defineConfig({
	dialect: 'sqlite',
	schema: './src/lib/server/db/schema.ts',
	out: './migrations',
	verbose: true,
	strict: true
});
