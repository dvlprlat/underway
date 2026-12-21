import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { defineConfig } from 'vitest/config';
import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

// Debe coincidir con `vars.PUBLIC_ORIGIN` de wrangler.jsonc: si cambia uno, cambia el otro.
const PUBLIC_ORIGIN = 'https://avances.astel.mx';

// Solo en `dev` (T129): copia de wrangler.jsonc que admite las dos secretas de la App de GitHub, generada
// por `scripts/local-config.ts dev`. El build sigue con wrangler.jsonc (`platformProxy` no se usa al
// compilar). Las pruebas de navegador ponen AVANCES_ENV_FILE=.dev.vars.e2e para no leer .dev.vars.
const LOCAL_CONFIG = fileURLToPath(new URL('./wrangler.local.jsonc', import.meta.url));
const envFile = process.env.AVANCES_ENV_FILE;
if (envFile) {
	// El adapter copia a process.env las `vars` y los secretos de `secrets.required` que encuentre en
	// .dev.vars, y wrangler da prioridad a process.env sobre `envFiles`. Cargar antes el archivo de
	// pruebas hace que ningún valor de .dev.vars llegue al servidor de pruebas (el archivo de pruebas
	// define todas esas claves).
	const values = parseEnv(readFileSync(fileURLToPath(new URL(envFile, import.meta.url)), 'utf8'));
	for (const [key, value] of Object.entries(values))
		if (value !== undefined) process.env[key] = value;
}

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter({
				platformProxy: {
					...(existsSync(LOCAL_CONFIG) ? { configPath: LOCAL_CONFIG } : {}),
					...(envFile ? { envFiles: [envFile] } : {})
				}
			}),
			// CSP de §11 (decisión T26). En modo 'auto' SvelteKit agrega hashes a las páginas
			// prerenderizadas y un nonce por respuesta a las renderizadas en el servidor.
			csp: {
				mode: 'auto',
				directives: {
					'default-src': ['self'],
					'script-src': ['self'],
					'object-src': ['none'],
					'base-uri': ['self'],
					'form-action': ['self'],
					'frame-ancestors': ['none']
				}
			},
			paths: {
				// Origen público (§9): SvelteKit lo usa como origen de confianza en la protección CSRF
				// de los form actions. Debe coincidir con vars.PUBLIC_ORIGIN de wrangler.jsonc.
				origin: PUBLIC_ORIGIN
			}
		}),

		paraglideVitePlugin({
			project: './project.inlang',
			outdir: './src/lib/paraglide',
			emitTsDeclarations: true,
			// Un idioma por instancia (spec 014, research R3): `custom-instance` lo define hooks.server.ts (lee
			// PORTAL_LANG) y hooks.client.ts (lee el `lang` del documento). Sin `cookie`, `url` ni
			// `preferredLanguage`: ninguna cookie ni cabecera de la petición cambia el idioma.
			strategy: ['custom-instance', 'baseLocale']
		})
	],
	server: {
		// En dev, miniflare escribe los correos simulados y el estado de D1 en .wrangler/: sin esto,
		// Vite recarga la página del navegador en cada envío (y /login volvería al paso 1).
		watch: { ignored: ['**/.wrangler/**'] }
	},
	test: {
		expect: { requireAssertions: true },
		// Cada archivo de pruebas de integración levanta su propio workerd (getPlatformProxy), que pesa
		// cientos de MB. Con dos en paralelo, la suite cabe en una laptop de 14 GB aunque otro agente
		// esté probando a la vez. Se puede subir con VITEST_MAX_WORKERS (por ejemplo, en CI).
		maxWorkers: process.env.VITEST_MAX_WORKERS ?? 2,
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: [
						'src/**/*.{test,spec}.{js,ts}',
						'scripts/**/*.{test,spec}.ts',
						'messages/**/*.{test,spec}.ts'
					],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}'],
					// Solo en pruebas (acuerdo A2 con 003): `cloudflare:workers` no existe en Node.
					// En dev y build lo provee el adapter; nunca va en `resolve.alias`.
					alias: {
						'cloudflare:workers': fileURLToPath(
							new URL('./src/lib/server/testing/cloudflare-workers.ts', import.meta.url)
						)
					}
				}
			}
		]
	}
});
