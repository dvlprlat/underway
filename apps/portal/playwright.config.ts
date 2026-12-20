// Prueba de navegador del portal. Corre en local con `pnpm test:e2e` y en el job `navegador` del CI
// en cada PR y push a `main` (decisión T74); no forma parte de `pnpm test`. Lighthouse sigue solo en
// local. Un solo navegador y un solo worker, porque la máquina de desarrollo tiene 14 GB de RAM.
import { defineConfig, devices } from '@playwright/test';

/**
 * Puerto de 004 (acuerdo C4 con 005, que usa 5173). Es el `PUBLIC_ORIGIN` de `.dev.vars.e2e`, el archivo
 * de variables propio de las pruebas de navegador (spec 009, T046): trae una App de GitHub de prueba
 * con una llave generada, y así `.dev.vars` (que puede tener secretos reales) no se lee.
 */
const BASE_URL = 'http://localhost:5174';

export default defineConfig({
	testDir: 'e2e',
	workers: 1,
	fullyParallel: false,
	retries: 0,
	// En CI, un `test.only` olvidado dejaría pasar todo lo demás sin correrlo.
	forbidOnly: !!process.env.CI,
	reporter: 'list',
	// La traza queda en `test-results/` solo si algo falla; el CI la sube como artefacto.
	use: { baseURL: BASE_URL, trace: 'retain-on-failure' },
	projects: [
		// Datos de ejemplo: corre con el servidor ya levantado y antes de las pruebas.
		{ name: 'setup', testMatch: /setup\.ts/ },
		{
			name: 'chromium',
			testMatch: /\.e2e\.ts$/,
			dependencies: ['setup'],
			use: { ...devices['Desktop Chrome'] }
		}
	],
	webServer: {
		command: 'pnpm dev --port 5174 --strictPort',
		env: { AVANCES_ENV_FILE: '.dev.vars.e2e' },
		url: BASE_URL,
		// Siempre el servidor propio: reusar uno ya levantado podría ser el de otro worktree.
		reuseExistingServer: false,
		timeout: 120_000
	}
});
