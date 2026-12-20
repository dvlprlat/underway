// Accesibilidad de todas las pantallas del portal con Lighthouse (specs 011 y 012, T034: 100 en móvil
// y escritorio, incluyendo todas las rutas de /admin, confirmación, errores y plegables abiertos).
// Solo en local (T50), con el portal ya levantado:
// `AVANCES_ENV_FILE=.dev.vars.e2e pnpm dev --port 5174 --strictPort` y luego `pnpm test:a11y`.
//
// Un navegador a la vez: primero uno de Playwright para entrar y tomar la cookie de sesión; se cierra,
// y después se abre el que mide Lighthouse. Sale con código 1 si alguna puntuación es menor que 100.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from '@playwright/test';
import lighthouse, { desktopConfig, snapshot, type RunnerResult } from 'lighthouse';
import puppeteer, { type Page as PuppeteerPage } from 'puppeteer-core';
import { clearLocalRateLimit, DEMO_URL, loadDemoData } from './demo-data.js';
import { loginAsAdmin, loginAsMultiClient } from './login.js';

const MINIMUM = 100;
const REPORTS_DIR = fileURLToPath(new URL('.reports/', import.meta.url));

const PROFILES = [
	{ name: 'móvil', config: undefined, viewport: { width: 412, height: 823, isMobile: true } },
	{
		name: 'escritorio',
		config: desktopConfig,
		viewport: { width: 1350, height: 940, isMobile: false }
	}
] as const;

type Profile = (typeof PROFILES)[number];

const PROJECT_SCREENS = ['', '/etapas', '/historial', '/imprimir'] as const;

const CLIENT_SCREENS: readonly string[] = [
	'/',
	...['demo', 'demo-largo'].flatMap((slug) => PROJECT_SCREENS.map((tab) => `/p/${slug}${tab}`)),
	'/p/demo-largo/historial?todo=1'
];

const ADMIN_SCREENS = [
	'/admin',
	'/admin?terminados=1',
	'/admin/clientes',
	'/admin/administradores',
	'/admin/nuevo',
	'/admin/nuevo/aviso-sin-fuente',
	'/admin/nuevo/aviso-sin-fuente?paso=nombre',
	'/admin/nuevo/aviso-lectura?paso=repo',
	'/admin/nuevo/aviso-sin-personas?paso=cliente',
	'/admin/nuevo/al-corriente',
	'/admin/proyectos/demo',
	'/admin/proyectos/aviso-sin-fuente',
	'/admin/proyectos/aviso-no-entra/personas',
	'/admin/proyectos/demo/repositorio',
	'/admin/proyectos/aviso-lectura/repositorio',
	'/admin/proyectos/demo/ajustes'
] as const;

/** El `Cookie` de la sesión tras ejecutar `login`. */
async function sessionCookie(login: (page: Page) => Promise<void>): Promise<string> {
	// El tope de códigos por IP y por correo (T30) no debe depender de lo que se haya corrido antes.
	clearLocalRateLimit();
	const browser = await chromium.launch();
	try {
		const context = await browser.newContext({ baseURL: DEMO_URL });
		await login(await context.newPage());
		const cookies = await context.cookies();
		return cookies.map(({ name, value }) => `${name}=${value}`).join('; ');
	} finally {
		await browser.close();
	}
}

function freePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const server = createServer();
		server.on('error', reject);
		server.listen(0, '127.0.0.1', () => {
			const address = server.address();
			server.close(() =>
				typeof address === 'object' && address
					? resolve(address.port)
					: reject(new Error('sin puerto libre'))
			);
		});
	});
}

/**
 * Mide con un navegador recién abierto. Con el mismo para los dos perfiles, las cookies que quedan
 * del primero reemplazan la cabecera `Cookie` y el segundo termina en la pantalla de entrada.
 */
async function withDebugBrowser<T>(run: (port: number) => Promise<T>): Promise<T> {
	// La API de Node de Lighthouse no abre el navegador: se conecta al puerto de depuración de uno.
	const port = await freePort();
	const browser = await chromium.launch({
		executablePath: chromium.executablePath(),
		args: [`--remote-debugging-port=${port}`]
	});
	try {
		return await run(port);
	} finally {
		await browser.close();
	}
}

/** Escribe el reporte, imprime la puntuación con lo que falló y dice si llegó al mínimo. */
function record(label: string, profile: Profile, result: RunnerResult | undefined): boolean {
	if (!result) throw new Error('Lighthouse no devolvió resultado.');
	const accessibility = result.lhr.categories.accessibility;
	const score = Math.floor((accessibility?.score ?? 0) * 100 + 1e-9);
	const file = `accesibilidad-${label.replaceAll(/[^a-z0-9]+/gi, '-')}-${profile.name}.html`;
	writeFileSync(`${REPORTS_DIR}${file}`, [result.report].flat().join(''));
	console.log(`Accesibilidad ${label} (${profile.name}): ${score}`);
	for (const ref of accessibility?.auditRefs ?? []) {
		const failed = result.lhr.audits[ref.id];
		if (failed && failed.score !== null && failed.score < 1) {
			console.log(`  - ${failed.id}: ${failed.title}`);
		}
	}
	return score >= MINIMUM;
}

/** Una pantalla a la que se llega por GET; `cookie` vacío es sin sesión. */
async function measureUrl(path: string, cookie: string): Promise<boolean> {
	const target = `${DEMO_URL}${path}`;
	let passed = true;
	for (const profile of PROFILES) {
		const result = await withDebugBrowser((port) =>
			lighthouse(
				target,
				{
					port,
					output: 'html',
					logLevel: 'error',
					onlyCategories: ['accessibility'],
					// La página de error responde 404 a propósito.
					ignoreStatusCode: true,
					extraHeaders: cookie ? { Cookie: cookie } : {}
				},
				profile.config
			)
		);
		// Sin sesión se mediría la pantalla de entrada, que también pasaría.
		const shown = result?.lhr.finalDisplayedUrl;
		if (shown !== target) throw new Error(`Lighthouse terminó en ${shown}, no en ${target}.`);
		if (!record(path, profile, result)) passed = false;
	}
	return passed;
}

/** Mide con `snapshot` una pantalla ya abierta tras una interacción (confirmación, error, plegables). */
async function measureSnapshot(
	label: string,
	cookie: string,
	prepare: (page: PuppeteerPage) => Promise<void>
): Promise<boolean> {
	let passed = true;
	for (const profile of PROFILES) {
		const result = await withDebugBrowser(async (port) => {
			const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${port}` });
			try {
				const page = await browser.newPage();
				await page.setViewport(profile.viewport);
				if (cookie) {
					await page.setExtraHTTPHeaders({ Cookie: cookie });
				}
				await prepare(page);
				return await snapshot(page, {
					...(profile.config ? { config: profile.config } : {}),
					flags: { output: 'html', logLevel: 'error', onlyCategories: ['accessibility'] }
				});
			} finally {
				await browser.disconnect();
			}
		});
		if (!record(label, profile, result)) passed = false;
	}
	return passed;
}

async function measure(): Promise<boolean> {
	await loadDemoData();
	mkdirSync(REPORTS_DIR, { recursive: true });

	const results: boolean[] = [];
	results.push(await measureUrl('/login', ''));
	results.push(
		await measureSnapshot('/login (código)', '', async (page) => {
			clearLocalRateLimit();
			await page.goto(`${DEMO_URL}/login`, { waitUntil: 'networkidle0' });
			await page.type('#email', 'cliente@example.com');
			await page.click('button[type="submit"]');
			await page.waitForSelector('#code');
		})
	);
	results.push(await measureUrl('/no-existe', ''));

	const clientCookie = await sessionCookie((page) => loginAsMultiClient(page, '/p/demo'));
	for (const path of CLIENT_SCREENS) results.push(await measureUrl(path, clientCookie));

	const adminCookie = await sessionCookie((page) => loginAsAdmin(page, '/admin'));
	for (const path of ADMIN_SCREENS) results.push(await measureUrl(path, adminCookie));

	// Estados interactivos de /admin: confirmación, errores de formulario y plegables abiertos (T034).
	results.push(
		await measureSnapshot('/admin (confirmación quitar)', adminCookie, async (page) => {
			await page.goto(`${DEMO_URL}/admin/proyectos/aviso-no-entra/personas`, {
				waitUntil: 'networkidle0'
			});
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'networkidle0' }),
				page.click('form[action="?/quitarMiembro"] button[type="submit"]')
			]);
			await page.waitForSelector('form[action="?/quitarMiembro"] input[name="confirmar"]');
		})
	);
	results.push(
		await measureSnapshot('/admin/nuevo (errores)', adminCookie, async (page) => {
			await page.goto(`${DEMO_URL}/admin/nuevo`, { waitUntil: 'networkidle0' });
			await page.click('input[name="clientMode"][value="new"]');
			await page.type('#new-client-name', 'Cafe tres rios');
			await page.type('#project-name', '日本語');
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'networkidle0' }),
				page.click('form[action="?/crear"] button[type="submit"]')
			]);
			await page.waitForSelector('[role="alert"]');
		})
	);
	results.push(
		await measureSnapshot('/admin (plegables abiertos)', adminCookie, async (page) => {
			await page.goto(`${DEMO_URL}/admin/proyectos/demo/ajustes`, { waitUntil: 'networkidle0' });
			if (!page.url().includes('/admin/proyectos/demo/ajustes')) {
				throw new Error(`Esperaba /admin/proyectos/demo/ajustes y abrió ${page.url()}`);
			}
			await page.evaluate(() => {
				for (const d of document.querySelectorAll('details')) d.open = true;
			});
		})
	);
	results.push(
		await measureSnapshot('/admin/clientes (plegables abiertos)', adminCookie, async (page) => {
			await page.goto(`${DEMO_URL}/admin/clientes`, { waitUntil: 'networkidle0' });
			if (!page.url().includes('/admin/clientes')) {
				throw new Error(`Esperaba /admin/clientes y abrió ${page.url()}`);
			}
			await page.evaluate(() => {
				for (const d of document.querySelectorAll('details')) d.open = true;
			});
		})
	);

	return results.every(Boolean);
}

if (!(await measure())) process.exit(1);
