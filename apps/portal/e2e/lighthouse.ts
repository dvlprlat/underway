// Accesibilidad de todas las pantallas del portal con Lighthouse (specs 011 y 012, T034: 100 en móvil
// y escritorio, incluyendo todas las rutas de /admin, confirmación, errores y plegables abiertos).
// Solo en local (T50), con el portal ya levantado:
// `AVANCES_ENV_FILE=.dev.vars.e2e pnpm dev --port 5174 --strictPort` y luego `pnpm test:a11y`.
//
// Con `--idioma en` (spec 014, T027) mide la instancia en inglés: levanta el portal con
// `AVANCES_ENV_FILE=.dev.vars.e2e-en pnpm dev --port 5174 --strictPort` y corre `pnpm test:a11y --idioma en`.
// Los reportes llevan `-en` en el nombre para no pisar los de español, y antes de medir comprueba que el
// portal que responde habla el idioma pedido. Las capturas de `capturas.ts --idioma en` ya comprueban que
// nada se corta a 360 px.
//
// Un navegador a la vez: primero uno de Playwright para entrar y tomar la cookie de sesión; se cierra,
// y después se abre el que mide Lighthouse. Sale con código 1 si alguna puntuación es menor que 100.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from '@playwright/test';
import lighthouse, { desktopConfig, snapshot, type RunnerResult } from 'lighthouse';
import puppeteer, { type Page as PuppeteerPage } from 'puppeteer-core';
import { signUnsubscribeToken } from '../src/lib/server/notifications/token.js';
import { clearLocalRateLimit, DEMO_URL, loadDemoData } from './demo-data.js';
import { DEMO_LANG } from './demo-language.js';
import { loginAsAdmin, loginAsMultiClient } from './login.js';

const MINIMUM = 100;
const PORTAL_DIR = fileURLToPath(new URL('..', import.meta.url));
const REPORTS_DIR = fileURLToPath(new URL('.reports/', import.meta.url));
const E2E_VARS_FILE = path.join(PORTAL_DIR, '.dev.vars.e2e');
const D1_DIR = path.join(
	PORTAL_DIR,
	'.wrangler',
	'state',
	'v3',
	'd1',
	'miniflare-D1DatabaseObject'
);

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
	'/correos',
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
	const suffix = DEMO_LANG === 'en' ? '-en' : '';
	const file = `accesibilidad-${label.replaceAll(/[^a-z0-9]+/gi, '-')}-${profile.name}${suffix}.html`;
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

function readE2eSecret(): string {
	const raw = readFileSync(E2E_VARS_FILE, 'utf8');
	for (const line of raw.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith('#')) continue;
		const eq = trimmed.indexOf('=');
		if (eq === -1) continue;
		if (trimmed.slice(0, eq).trim() === 'BETTER_AUTH_SECRET') {
			return trimmed.slice(eq + 1).trim();
		}
	}
	throw new Error('Falta BETTER_AUTH_SECRET en .dev.vars.e2e');
}

function demoUnsubscribeIds(): { userId: string; projectId: string } {
	const files = readdirSync(D1_DIR)
		.filter((file) => file.endsWith('.sqlite') && file !== 'metadata.sqlite')
		.map((file) => path.join(D1_DIR, file));
	for (const file of files) {
		const db = new DatabaseSync(file, { readOnly: true });
		try {
			if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'projects'").get()) continue;
			const u = db.prepare("SELECT id FROM user WHERE email = 'cliente@example.com'").get() as
				{ id: string } | undefined;
			const p = db.prepare("SELECT id FROM projects WHERE slug = 'demo'").get() as
				{ id: string } | undefined;
			if (u && p) return { userId: u.id, projectId: p.id };
		} finally {
			db.close();
		}
	}
	throw new Error('No se encontraron los datos de demo en la D1 local.');
}

/** Falla si el portal que responde no habla el idioma de la corrida (instancia equivocada). */
async function assertInstanceLanguage(): Promise<void> {
	const html = await (await fetch(`${DEMO_URL}/login`)).text();
	const lang = /<html[^>]*\slang="([^"]*)"/.exec(html)?.[1];
	if (lang !== DEMO_LANG) {
		throw new Error(
			`El portal en ${DEMO_URL} habla "${lang ?? '?'}" y esta corrida es "${DEMO_LANG}": levántalo con el archivo de variables que corresponde.`
		);
	}
}

async function measure(): Promise<boolean> {
	await assertInstanceLanguage();
	await loadDemoData();
	mkdirSync(REPORTS_DIR, { recursive: true });

	const { userId, projectId } = demoUnsubscribeIds();
	const unsubscribeToken = await signUnsubscribeToken(readE2eSecret(), userId, projectId);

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
	results.push(await measureUrl(`/baja/${unsubscribeToken}`, ''));
	results.push(
		await measureSnapshot('/baja/[token] (listo)', '', async (page) => {
			await page.goto(`${DEMO_URL}/baja/${unsubscribeToken}`, { waitUntil: 'networkidle0' });
			await Promise.all([
				page.waitForNavigation({ waitUntil: 'networkidle0' }),
				page.click('form[action="?/proyecto"] button[type="submit"]')
			]);
			await page.waitForSelector('[role="status"]');
		})
	);
	results.push(await measureUrl('/baja/enlace-invalido-a11y', ''));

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
