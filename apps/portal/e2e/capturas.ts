// Capturas de las pantallas del portal junto a sus maquetas aprobadas (specs 011 y 012, T034).
// Solo en local, con el portal levantado en 5174 (`AVANCES_ENV_FILE=.dev.vars.e2e pnpm dev --port 5174 --strictPort`)
// y luego `pnpm --filter @avances/portal capturas`.
// Deja los PNG y un `index.html` comparativo en `apps/portal/e2e/.reports/capturas/`.
//
// Con `--idioma en` (spec 014, T025) toma las mismas pantallas con el portal en inglés: levántalo con
// `AVANCES_ENV_FILE=.dev.vars.e2e-en pnpm dev --port 5174 --strictPort` (el archivo lo genera `e2e/setup.ts`
// o `tsx e2e/vars-en.ts`) y corre `pnpm --filter @avances/portal capturas:en`. Deja todo en
// `e2e/.reports/capturas-en/` (con `index.html` y los correos en `correos/`). Las maquetas aprobadas están en
// español, así que ahí no se comparan: la comparación es contra el catálogo (`messages/en.json`) y la prueba
// falla si alguna pantalla no sale en inglés.
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import path from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, type Browser, type Page } from '@playwright/test';
import { spanishFragments, spanishLeaks } from '../messages/spanish-fragments.js';
import { calendarDay } from '../src/lib/calendar.js';
import { signUnsubscribeToken } from '../src/lib/server/notifications/token.js';
import { SAMPLE_EMAILS_DIR, writeSampleEmails } from './correos-muestra.js';
import { DEMO_LANG } from './demo-language.js';
import { clearLocalRateLimit, DEMO_URL, loadDemoData, removeLocalUser } from './demo-data.js';
import { label } from './labels.js';
import { loginAsAdmin, loginAsMultiClient } from './login.js';

const PORTAL_DIR = fileURLToPath(new URL('..', import.meta.url));
const E2E_VARS_FILE = path.join(PORTAL_DIR, '.dev.vars.e2e');
const REPO_ROOT = path.resolve(PORTAL_DIR, '..', '..');
const MOCKUPS_011 = path.join(REPO_ROOT, 'specs', '011-reporte-cliente', 'maquetas');
const MOCKUPS_012 = path.join(REPO_ROOT, 'specs', '012-admin-guiada', 'maquetas');
const MOCKUPS_013 = path.join(REPO_ROOT, 'specs', '013-notificaciones', 'maquetas');
const OUT_DIR = path.join(
	PORTAL_DIR,
	'e2e',
	'.reports',
	DEMO_LANG === 'en' ? 'capturas-en' : 'capturas'
);
/** Las maquetas aprobadas están en español: en inglés no hay con qué comparar. */
const WITH_MOCKUPS = DEMO_LANG === 'es';
/** miniflare deja cada correo simulado en `.wrangler/tmp/email/<id>/email-html/`. */
const EMAIL_DIR = path.join(PORTAL_DIR, '.wrangler', 'tmp', 'email');
const INVITED_EMAIL = 'invitada-capturas@example.com';
const D1_DIR = path.join(
	PORTAL_DIR,
	'.wrangler',
	'state',
	'v3',
	'd1',
	'miniflare-D1DatabaseObject'
);

const VIEWPORTS = [
	{ key: '1280', width: 1280, height: 900 },
	{ key: '360', width: 360, height: 780 }
] as const;

interface ScreenTarget {
	readonly id: string;
	readonly label: string;
	readonly route?: string;
	readonly mockup?: string;
	readonly mockupDir?: string;
	/** Plegable que se abre antes de capturar (el primero con este texto), como en su maqueta. */
	readonly expand?: string;
}

/** Pantallas del reporte, que se capturan con la sesión de `varios@example.com`. */
const TARGETS: readonly ScreenTarget[] = [
	{ id: 'portada', label: 'Portada', route: '/', mockup: 'portada.html' },
	{ id: 'demo-resumen', label: 'demo · Resumen', route: '/p/demo', mockup: 'cliente-d.html' },
	{
		id: 'demo-etapas',
		label: 'demo · Etapas',
		route: '/p/demo/etapas',
		mockup: 'cliente-d-etapas.html'
	},
	{
		id: 'demo-historial',
		label: 'demo · Historial',
		route: '/p/demo/historial',
		mockup: 'cliente-d-historial.html'
	},
	{ id: 'demo-imprimir', label: 'demo · Imprimir', route: '/p/demo/imprimir' },
	{
		id: 'demo-largo-resumen',
		label: 'demo-largo · Resumen',
		route: '/p/demo-largo',
		mockup: 'cliente-d-largo.html'
	},
	{
		id: 'demo-largo-etapas',
		label: 'demo-largo · Etapas',
		route: '/p/demo-largo/etapas',
		mockup: 'cliente-d-largo-etapas.html'
	},
	{
		id: 'demo-largo-historial',
		label: 'demo-largo · Historial',
		route: '/p/demo-largo/historial',
		mockup: 'cliente-d-largo-historial.html'
	},
	{ id: 'demo-largo-imprimir', label: 'demo-largo · Imprimir', route: '/p/demo-largo/imprimir' },
	{
		id: 'grafica-historial',
		label: 'Maqueta · Gráfica de historial',
		mockup: 'historial-grafica.html'
	}
];

/** Pantallas de la administración guiada (spec 012), cada una frente a su maqueta. */
const ADMIN_TARGETS: readonly ScreenTarget[] = [
	{
		id: 'admin-inicio',
		label: 'Admin · Inicio',
		route: '/admin',
		mockup: 'admin-inicio.html',
		mockupDir: MOCKUPS_012
	},
	{
		id: 'admin-inicio-terminados',
		label: 'Admin · Inicio con terminados',
		route: '/admin?terminados=1'
	},
	{
		id: 'admin-clientes',
		label: 'Admin · Clientes',
		route: '/admin/clientes',
		expand: label('admin_rename_toggle'),
		mockup: 'admin-clientes.html',
		mockupDir: MOCKUPS_012
	},
	{
		id: 'admin-administradores',
		label: 'Admin · Administradores',
		route: '/admin/administradores',
		expand: label('admin_admins_cli_toggle'),
		mockup: 'admin-administradores.html',
		mockupDir: MOCKUPS_012
	},
	{
		id: 'admin-nuevo-1',
		label: 'Admin · Alta paso 1',
		route: '/admin/nuevo',
		mockup: 'admin-nuevo-1.html',
		mockupDir: MOCKUPS_012
	},
	{
		id: 'admin-nuevo-1-cambiar',
		label: 'Admin · Alta corregir paso 1',
		route: '/admin/nuevo/aviso-sin-fuente?paso=nombre',
		mockup: 'admin-nuevo-1-cambiar.html',
		mockupDir: MOCKUPS_012
	},
	{
		id: 'admin-nuevo-2',
		label: 'Admin · Alta paso 2 (con repos)',
		route: '/admin/nuevo/aviso-sin-fuente',
		mockup: 'admin-nuevo.html',
		mockupDir: MOCKUPS_012
	},
	{
		id: 'admin-nuevo-2-error',
		label: 'Admin · Alta paso 2 (archivo faltante)',
		route: '/admin/nuevo/aviso-lectura?paso=repo',
		mockup: 'admin-nuevo-2-error.html',
		mockupDir: MOCKUPS_012
	},
	{
		id: 'admin-nuevo-3',
		label: 'Admin · Alta paso 3 (invitar)',
		route: '/admin/nuevo/aviso-sin-personas?paso=cliente',
		mockup: 'admin-nuevo-3.html',
		mockupDir: MOCKUPS_012
	},
	{
		id: 'admin-nuevo-listo',
		label: 'Admin · Alta lista',
		route: '/admin/nuevo/al-corriente',
		mockup: 'admin-nuevo-listo.html',
		mockupDir: MOCKUPS_012
	},
	{
		id: 'admin-proyecto',
		label: 'Admin · Resumen (demo)',
		route: '/admin/proyectos/demo',
		mockup: 'admin-proyecto.html',
		mockupDir: MOCKUPS_012
	},
	{
		id: 'admin-proyecto-vacio',
		label: 'Admin · Resumen vacío',
		route: '/admin/proyectos/aviso-sin-fuente',
		mockup: 'admin-proyecto-vacio.html',
		mockupDir: MOCKUPS_012
	},
	{
		id: 'admin-personas',
		label: 'Admin · Personas',
		route: '/admin/proyectos/aviso-no-entra/personas',
		mockup: 'admin-personas.html',
		mockupDir: MOCKUPS_012
	},
	{
		id: 'admin-repositorio',
		label: 'Admin · Repositorio (error de lectura)',
		route: '/admin/proyectos/aviso-lectura/repositorio',
		mockup: 'admin-repositorio.html',
		mockupDir: MOCKUPS_012
	},
	{
		id: 'admin-ajustes',
		label: 'Admin · Ajustes',
		route: '/admin/proyectos/demo/ajustes',
		expand: label('admin_settings_specs_summary'),
		mockup: 'admin-ajustes.html',
		mockupDir: MOCKUPS_012
	}
];

interface CapturedPair {
	readonly label: string;
	readonly viewport: string;
	readonly portalFile: string | null;
	readonly mockupFile: string | null;
}

/** Rótulos de las capturas en inglés (el índice es lo que lee quien revisa; los de las pantallas están en español). */
const LABELS_EN: Readonly<Record<string, string>> = {
	'013 · Admin Ajustes (apagados)': 'Admin · Settings (progress emails off)',
	'013 · Admin Ajustes (encendidos)': 'Admin · Settings (progress emails on)',
	'013 · Admin Alta paso 3 (casilla correos)': 'Admin · Setup step 3 (emails checkbox)',
	'013 · Admin Personas (correos)': 'Admin · People (emails)',
	'013 · Baja (enlace inválido)': 'Unsubscribe · invalid link',
	'013 · Baja (lista)': 'Unsubscribe · done',
	'013 · Baja (pregunta)': 'Unsubscribe · question',
	'013 · Correo de avance': 'Email · progress (milestones)',
	'013 · Correo de bajada': 'Email · progress (drop)',
	'013 · Correo de proyecto terminado': 'Email · project completed',
	'013 · /correos (baja de todos)': '/correos · unsubscribed from all',
	'013 · /correos (por proyecto)': '/correos · by project',
	'Admin · Administradores': 'Admin · Admins',
	'Admin · Ajustes': 'Admin · Settings',
	'Admin · Alta corregir paso 1': 'Admin · Setup, fix step 1',
	'Admin · Alta lista': 'Admin · Setup done',
	'Admin · Alta paso 1': 'Admin · Setup step 1',
	'Admin · Alta paso 1 con errores': 'Admin · Setup step 1 with errors',
	'Admin · Alta paso 2 (archivo faltante)': 'Admin · Setup step 2 (missing file)',
	'Admin · Alta paso 2 (con repos)': 'Admin · Setup step 2 (with repositories)',
	'Admin · Alta paso 2 sin repos': 'Admin · Setup step 2 without repositories',
	'Admin · Alta paso 3 (invitar)': 'Admin · Setup step 3 (invite)',
	'Admin · Clientes': 'Admin · Clients',
	'Admin · Confirmación': 'Admin · Confirmation',
	'Admin · Inicio': 'Admin · Home',
	'Admin · Inicio con terminados': 'Admin · Home with completed projects',
	'Admin · Inicio vacío': 'Admin · Empty home',
	'Admin · Personas': 'Admin · People',
	'Admin · Repositorio (error de lectura)': 'Admin · Repository (read error)',
	'Admin · Repositorio (llave nueva)': 'Admin · Repository (new push key)',
	'Admin · Resumen (demo)': 'Admin · Summary (demo)',
	'Admin · Resumen vacío': 'Admin · Empty summary',
	'Correo de invitación': 'Email · invitation',
	'Correo del código': 'Email · sign-in code',
	'demo · Etapas': 'demo · Stages',
	'demo · Historial': 'demo · History',
	'demo · Imprimir': 'demo · Print',
	'demo-largo · Etapas': 'demo-largo · Stages',
	'demo-largo · Historial': 'demo-largo · History',
	'demo-largo · Imprimir': 'demo-largo · Print',
	'demo-largo · Resumen': 'demo-largo · Summary',
	'demo · Resumen': 'demo · Summary',
	Entrada: 'Sign in',
	'Entrada · código': 'Sign in · code',
	'Error 404': 'Error 404',
	'Maqueta · Gráfica de historial': 'Mockup · History chart',
	Portada: 'Home'
};

function captionLabel(spanish: string): string {
	if (DEMO_LANG === 'es') return spanish;
	const english = LABELS_EN[spanish];
	if (english === undefined) throw new Error(`Falta el rótulo en inglés de «${spanish}».`);
	return english;
}

const SPANISH_FRAGMENTS = DEMO_LANG === 'en' ? spanishFragments() : [];

/**
 * En inglés, falla si la página mostrada no está en inglés: el `lang` del documento y ningún texto del
 * catálogo español (de más de 12 caracteres) en lo que se ve. Con `/login` es lo que descubre un portal que,
 * al hidratar, vuelve al español.
 */
async function assertLanguage(page: Page, where: string): Promise<void> {
	if (DEMO_LANG !== 'en') return;
	const { lang, text } = await page.evaluate(() => ({
		lang: document.documentElement.lang,
		text: document.body.innerText
	}));
	if (lang !== DEMO_LANG) throw new Error(`${where}: lang="${lang}", se esperaba "${DEMO_LANG}".`);
	const leaked = spanishLeaks(text, SPANISH_FRAGMENTS);
	if (leaked.length > 0)
		throw new Error(`${where}: texto en español en inglés: ${leaked.join('; ')}`);
}

/**
 * En inglés y a 360 px, falla si algo se corta: la página que desborda en horizontal, o un elemento con
 * `overflow` oculto cuyo contenido es más ancho que él (un texto largo en inglés que se recorta).
 */
async function assertNothingCut(page: Page, where: string): Promise<void> {
	if (DEMO_LANG !== 'en') return;
	await assertNoHorizontalOverflow(page, where);
	const cut = await page.evaluate(() =>
		[...document.body.querySelectorAll<HTMLElement>('*')]
			.filter((el) => {
				const style = getComputedStyle(el);
				const clips = ['hidden', 'clip'].includes(style.overflowX);
				return (
					clips &&
					style.display !== 'none' &&
					// `sr-only` mide 1 px a propósito: no es texto recortado.
					el.clientWidth > 1 &&
					el.scrollWidth > el.clientWidth + 1 &&
					(el.textContent ?? '').trim().length > 0
				);
			})
			.map((el) => `${el.tagName.toLowerCase()}.${el.className}`.slice(0, 80))
	);
	if (cut.length > 0) throw new Error(`${where}: contenido recortado: ${cut.join('; ')}`);
}

async function waitForReady(page: Page): Promise<void> {
	await page.evaluate(async () => {
		if ('fonts' in document) {
			await document.fonts.ready;
		}
	});
}

function escapeRegExp(value: string): string {
	return value.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escapeHtml(value: string): string {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
}

function buildIndexHtml(pairs: readonly CapturedPair[]): string {
	const sections = pairs
		.map((pair) => {
			const cols: string[] = [];
			if (pair.portalFile) {
				cols.push(
					`<figure><figcaption>Portal (${escapeHtml(pair.portalFile)})</figcaption><img src="${escapeHtml(pair.portalFile)}" alt="Portal ${escapeHtml(pair.label)}"></figure>`
				);
			}
			if (pair.mockupFile) {
				cols.push(
					`<figure><figcaption>Maqueta (${escapeHtml(pair.mockupFile)})</figcaption><img src="${escapeHtml(pair.mockupFile)}" alt="Maqueta ${escapeHtml(pair.label)}"></figure>`
				);
			}
			return `<section><h2>${escapeHtml(pair.label)} · ${escapeHtml(pair.viewport)} px</h2><div class="pair">${cols.join('')}</div></section>`;
		})
		.join('\n');

	return `<!doctype html>
<html lang="${DEMO_LANG}">
<head>
<meta charset="utf-8">
<title>${DEMO_LANG === 'en' ? 'Screenshots in English · spec 014' : 'Capturas · 011, 012 y 013'}</title>
<style>
body { font-family: system-ui, sans-serif; margin: 24px; background: #f3f1f5; color: #121015; }
section { margin: 0 0 40px; padding-top: 16px; border-top: 2px solid #121015; }
h2 { margin: 0 0 12px; font-size: 18px; }
.pair { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 20px; align-items: start; }
figure { margin: 0; background: #fff; padding: 12px; border: 1px solid #d8d3df; }
figcaption { font-size: 13px; color: #5e5868; margin-bottom: 8px; }
img { max-width: 100%; height: auto; display: block; border: 1px solid #d8d3df; }
</style>
</head>
<body>
<h1>${DEMO_LANG === 'en' ? 'Portal screenshots in English (360 and 1280 px)' : 'Capturas del portal frente a las maquetas'}</h1>
${sections}
</body>
</html>
`;
}

/** Captura, a los dos anchos, lo que `page` muestra (si `shown`) y su maqueta, si la hay. */
async function capture(
	browser: Browser,
	pairs: CapturedPair[],
	target: ScreenTarget,
	page: Page | null
): Promise<void> {
	const dir = target.mockupDir ?? MOCKUPS_011;
	const mockupPath = WITH_MOCKUPS && target.mockup ? path.join(dir, target.mockup) : null;
	for (const vp of VIEWPORTS) {
		const size = { width: vp.width, height: vp.height };
		let portalFile: string | null = null;
		let mockupFile: string | null = null;

		if (page) {
			await page.setViewportSize(size);
			await waitForReady(page);
			await assertLanguage(page, `${target.label} (${vp.key})`);
			if (vp.width === 360) await assertNothingCut(page, `${target.label} (360)`);
			portalFile = `${target.id}-${vp.key}-portal.png`;
			await page.screenshot({ path: path.join(OUT_DIR, portalFile), fullPage: true });
			console.log(`Captura: ${portalFile}`);
		}

		if (mockupPath && existsSync(mockupPath)) {
			const mockupPage = await browser.newPage({ viewport: size });
			await mockupPage.goto(pathToFileURL(mockupPath).href, { waitUntil: 'load' });
			await waitForReady(mockupPage);
			mockupFile = `${target.id}-${vp.key}-maqueta.png`;
			await mockupPage.screenshot({ path: path.join(OUT_DIR, mockupFile), fullPage: true });
			await mockupPage.close();
			console.log(`Maqueta: ${mockupFile}`);
		}

		if (portalFile || mockupFile) {
			pairs.push({ label: captionLabel(target.label), viewport: vp.key, portalFile, mockupFile });
		}
	}
}

/** Abre `target.route` y la captura; una respuesta inesperada detiene todo. */
async function captureRoute(
	browser: Browser,
	pairs: CapturedPair[],
	page: Page,
	target: ScreenTarget,
	status = 200
): Promise<void> {
	if (!target.route) {
		await capture(browser, pairs, target, null);
		return;
	}
	const response = await page.goto(target.route, { waitUntil: 'load' });
	if (response?.status() !== status) {
		throw new Error(`${target.route}: HTTP ${response?.status() ?? 'sin respuesta'}`);
	}
	if (target.expand) await page.locator('summary', { hasText: target.expand }).first().click();
	await capture(browser, pairs, target, page);
}

/** Lee `BETTER_AUTH_SECRET` de `.dev.vars.e2e` (nunca de `.dev.vars`). */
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

/** Comprueba que la página no desborde en horizontal al ancho actual (360 px). */
async function assertNoHorizontalOverflow(page: Page, label: string): Promise<void> {
	const { scrollWidth, clientWidth } = await page.evaluate(() => ({
		scrollWidth: document.documentElement.scrollWidth,
		clientWidth: document.documentElement.clientWidth
	}));
	if (scrollWidth > clientWidth) {
		throw new Error(`${label} desborda horizontalmente: ${scrollWidth} > ${clientWidth}`);
	}
}

/** Busca el identificador interno de un usuario y un proyecto en la D1 local. */
function queryDemoIds(email: string, projectSlug: string): { userId: string; projectId: string } {
	const db = new DatabaseSync(localD1File(), { readOnly: true });
	try {
		const userRow = db.prepare('SELECT id FROM user WHERE email = ?').get(email) as
			{ id: string } | undefined;
		const projectRow = db.prepare('SELECT id FROM projects WHERE slug = ?').get(projectSlug) as
			{ id: string } | undefined;
		if (!userRow || !projectRow) {
			throw new Error(`No se encontró ${email} o ${projectSlug} en la D1 local.`);
		}
		return { userId: userRow.id, projectId: projectRow.id };
	} finally {
		db.close();
	}
}

/** El archivo SQLite de la D1 local (el de miniflare que tiene las tablas del portal). */
function localD1File(): string {
	const files = readdirSync(D1_DIR)
		.filter((file) => file.endsWith('.sqlite') && file !== 'metadata.sqlite')
		.map((file) => path.join(D1_DIR, file))
		.filter((file) => {
			const db = new DatabaseSync(file, { readOnly: true });
			try {
				return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'projects'").get());
			} finally {
				db.close();
			}
		});
	const [file] = files;
	if (!file || files.length > 1) throw new Error(`Se esperaba una sola D1 local en ${D1_DIR}.`);
	return file;
}

/**
 * Cambia la D1 local solo mientras corre `shoot`, para los estados que los datos de muestra no
 * tienen, y la deja como estaba (copia y restaura con la API de respaldo de SQLite). Si restaurar
 * falla, la copia queda en `respaldo-d1.sqlite`.
 */
async function withTemporaryData(sql: string, shoot: () => Promise<void>): Promise<void> {
	const file = localD1File();
	const copy = path.join(OUT_DIR, 'respaldo-d1.sqlite');
	// Sin llaves foráneas: basta con vaciar una tabla y el resto no se toca.
	const db = new DatabaseSync(file, { enableForeignKeyConstraints: false, timeout: 5000 });
	try {
		await backup(db, copy);
		try {
			db.exec(sql);
			await shoot();
		} finally {
			const saved = new DatabaseSync(copy);
			try {
				await backup(saved, file);
			} finally {
				saved.close();
			}
		}
	} finally {
		db.close();
	}
	for (const suffix of ['', '-wal', '-shm']) rmSync(`${copy}${suffix}`, { force: true });
}

function htmlEmails(): string[] {
	if (!existsSync(EMAIL_DIR)) return [];
	return readdirSync(EMAIL_DIR, { recursive: true, encoding: 'utf8' })
		.filter((file) => /(^|\/)email-html\/[^/]+$/.test(file))
		.map((file) => path.join(EMAIL_DIR, file));
}

/** Captura el correo HTML que apareció después de `previous`, tal como lo envió el portal. */
async function captureEmail(
	browser: Browser,
	pairs: CapturedPair[],
	previous: ReadonlySet<string>,
	target: ScreenTarget
): Promise<void> {
	const deadline = Date.now() + 30_000;
	let file: string | undefined;
	while (!file) {
		if (Date.now() > deadline) throw new Error(`No llegó el correo de ${target.label}.`);
		await sleep(200);
		file = htmlEmails().find((candidate) => !previous.has(candidate));
	}
	const copy = path.join(OUT_DIR, `${target.id}.html`);
	copyFileSync(file, copy);
	const page = await browser.newPage();
	await page.goto(pathToFileURL(copy).href, { waitUntil: 'load' });
	await capture(browser, pairs, target, page);
	await page.close();
}

async function captureAll(): Promise<void> {
	await loadDemoData();
	mkdirSync(OUT_DIR, { recursive: true });

	const pairs: CapturedPair[] = [];
	const browser = await chromium.launch();
	const newPage = async (): Promise<Page> =>
		(await browser.newContext({ baseURL: DEMO_URL })).newPage();
	try {
		// Sin sesión: entrada en sus dos pasos (con el correo del código) y la página de error.
		const anonymous = await newPage();
		await anonymous.goto('/login', { waitUntil: 'networkidle' });
		// Se captura después de hidratar: si el portal en inglés volviera al español al cargar su JavaScript,
		// `assertLanguage` (dentro de `capture`) lo detecta aquí y no en producción.
		await sleep(1000);
		await capture(
			browser,
			pairs,
			{ id: 'entrada', label: 'Entrada', mockup: 'entrada.html' },
			anonymous
		);
		clearLocalRateLimit();
		await anonymous.getByLabel(label('login_email_label')).fill('cliente@example.com');
		let previous = new Set(htmlEmails());
		await anonymous.getByRole('button', { name: label('login_email_submit') }).click();
		await anonymous.locator('#code').waitFor();
		await capture(
			browser,
			pairs,
			{ id: 'entrada-codigo', label: 'Entrada · código', mockup: 'entrada-codigo.html' },
			anonymous
		);
		await captureEmail(browser, pairs, previous, {
			id: 'correo-codigo',
			label: 'Correo del código',
			mockup: 'correo-codigo.html'
		});
		await captureRoute(
			browser,
			pairs,
			anonymous,
			{ id: 'error', label: 'Error 404', route: '/no-existe', mockup: 'error.html' },
			404
		);

		clearLocalRateLimit();
		const client = await newPage();
		await loginAsMultiClient(client, '/p/demo');
		for (const target of TARGETS) await captureRoute(browser, pairs, client, target);

		clearLocalRateLimit();
		const admin = await newPage();
		await loginAsAdmin(admin, '/admin');
		for (const target of ADMIN_TARGETS) await captureRoute(browser, pairs, admin, target);

		// Estado de error en paso 1 del alta frente a `admin-nuevo-1-error.html`
		await admin.goto('/admin/nuevo', { waitUntil: 'load' });
		await admin.getByLabel(label('admin_onboarding_client_new')).check();
		await admin.getByLabel(label('admin_onboarding_client_new_label')).fill('Cafe tres rios');
		await admin.getByLabel(label('admin_settings_name_label')).fill('日本語');
		await admin.getByRole('button', { name: label('admin_onboarding_create_submit') }).click();
		await admin.getByRole('alert').waitFor();
		await capture(
			browser,
			pairs,
			{
				id: 'admin-nuevo-1-error',
				label: 'Admin · Alta paso 1 con errores',
				mockup: 'admin-nuevo-1-error.html',
				mockupDir: MOCKUPS_012
			},
			admin
		);

		// Llave recién generada (mostrada una sola vez) frente a `admin-repositorio-llave.html`
		await admin.goto('/admin/proyectos/demo/repositorio', { waitUntil: 'load' });
		await admin.getByRole('button', { name: label('admin_keys_generate_another') }).click();
		await admin.getByText(label('admin_token_reveal_copy_warning')).waitFor();
		await capture(
			browser,
			pairs,
			{
				id: 'admin-repositorio-llave',
				label: 'Admin · Repositorio (llave nueva)',
				mockup: 'admin-repositorio-llave.html',
				mockupDir: MOCKUPS_012
			},
			admin
		);

		// Confirmación en dos pasos frente a `admin-confirmar.html`
		await admin.goto('/admin/proyectos/aviso-no-entra/personas', { waitUntil: 'load' });
		await admin
			.getByRole('button', { name: new RegExp(`^${escapeRegExp(label('admin_member_remove'))} `) })
			.click();
		await admin
			.getByRole('button', { name: label('admin_member_remove_confirm_submit') })
			.waitFor();
		await capture(
			browser,
			pairs,
			{
				id: 'admin-confirmar',
				label: 'Admin · Confirmación',
				mockup: 'admin-confirmar.html',
				mockupDir: MOCKUPS_012
			},
			admin
		);

		// Estados que los datos de muestra no tienen: sin repos libres y sin proyectos.
		await withTemporaryData('UPDATE github_repositories SET available = 0', async () => {
			await admin.goto('/admin/nuevo/aviso-sin-fuente', { waitUntil: 'load' });
			await admin.getByText(label('admin_repo_empty_body')).waitFor();
			await capture(
				browser,
				pairs,
				{
					id: 'admin-nuevo-2-sin-repos',
					label: 'Admin · Alta paso 2 sin repos',
					mockup: 'admin-nuevo-2-sin-repos.html',
					mockupDir: MOCKUPS_012
				},
				admin
			);
		});
		await withTemporaryData('DELETE FROM projects', async () => {
			await admin.goto('/admin', { waitUntil: 'load' });
			await admin.getByRole('heading', { name: label('admin_home_empty_heading') }).waitFor();
			await capture(
				browser,
				pairs,
				{
					id: 'admin-inicio-vacio',
					label: 'Admin · Inicio vacío',
					mockup: 'admin-inicio-vacio.html',
					mockupDir: MOCKUPS_012
				},
				admin
			);
		});

		// El correo de invitación, con una cuenta de usar y tirar que se borra al terminar.
		removeLocalUser(INVITED_EMAIL);
		await admin.goto('/admin/proyectos/demo/personas', { waitUntil: 'load' });
		await admin.getByLabel(label('admin_invite_email_label')).fill(INVITED_EMAIL);
		previous = new Set(htmlEmails());
		await admin.getByRole('button', { name: label('admin_people_invite_submit') }).click();
		await captureEmail(browser, pairs, previous, {
			id: 'correo-invitacion',
			label: 'Correo de invitación',
			mockup: 'correo-invitacion.html'
		});
		removeLocalUser(INVITED_EMAIL);

		// --- Spec 013 · Notificaciones por correo (T025) ---
		const nowMs = Date.now();
		const todayIso = calendarDay(new Date(nowMs));
		const optoutMs = nowMs - 6 * 86_400_000;
		const { userId: demoClientId, projectId: demoProjectId } = queryDemoIds(
			'cliente@example.com',
			'demo'
		);
		const unsubscribeToken = await signUnsubscribeToken(
			readE2eSecret(),
			demoClientId,
			demoProjectId
		);

		// 1. `/baja/[token]` en sus tres variantes (pregunta, lista e inválida), sin sesión.
		await withTemporaryData(
			`DELETE FROM notification_optouts WHERE user_id = '${demoClientId}';
			 DELETE FROM notification_global_optouts WHERE user_id = '${demoClientId}';`,
			async () => {
				await captureRoute(browser, pairs, anonymous, {
					id: 'baja-pregunta',
					label: '013 · Baja (pregunta)',
					route: `/baja/${unsubscribeToken}`,
					mockup: 'baja.html',
					mockupDir: MOCKUPS_013
				});
				await assertNoHorizontalOverflow(anonymous, '/baja/[token] (360)');

				await Promise.all([
					anonymous.waitForLoadState('load'),
					anonymous
						.getByRole('button', { name: label('unsubscribe_submit_project'), exact: true })
						.click()
				]);
				await anonymous.getByRole('heading', { name: label('unsubscribe_done_title') }).waitFor();
				await capture(
					browser,
					pairs,
					{
						id: 'baja-lista',
						label: '013 · Baja (lista)',
						mockup: 'baja-lista.html',
						mockupDir: MOCKUPS_013
					},
					anonymous
				);
				await assertNoHorizontalOverflow(anonymous, '/baja/[token] lista (360)');
			}
		);
		await captureRoute(
			browser,
			pairs,
			anonymous,
			{
				id: 'baja-invalida',
				label: '013 · Baja (enlace inválido)',
				route: '/baja/enlace-invalido-capturas',
				mockup: 'baja-invalida.html',
				mockupDir: MOCKUPS_013
			},
			404
		);
		await assertNoHorizontalOverflow(anonymous, '/baja/invalido (360)');

		// 2. `/correos` en sus dos variantes (por proyecto y baja de todos).
		await withTemporaryData(
			`INSERT OR IGNORE INTO project_members (project_id, user_id, created_at)
			   SELECT p.id, u.id, ${nowMs} FROM projects p, user u WHERE p.slug = 'al-corriente' AND u.email = 'varios@example.com';
			 INSERT OR REPLACE INTO project_notifications (project_id, enabled, changed_at)
			   SELECT id, 1, ${nowMs} FROM projects WHERE slug IN ('demo', 'demo-largo');
			 DELETE FROM project_notifications WHERE project_id IN (SELECT id FROM projects WHERE slug = 'al-corriente');
			 DELETE FROM notification_optouts WHERE user_id IN (SELECT id FROM user WHERE email = 'varios@example.com');
			 DELETE FROM notification_global_optouts WHERE user_id IN (SELECT id FROM user WHERE email = 'varios@example.com');
			 INSERT INTO notification_optouts (user_id, project_id, source, created_at)
			   SELECT u.id, p.id, 'link', ${optoutMs} FROM user u, projects p WHERE u.email = 'varios@example.com' AND p.slug = 'demo-largo';`,
			async () => {
				await captureRoute(browser, pairs, client, {
					id: 'correos',
					label: '013 · /correos (por proyecto)',
					route: '/correos',
					mockup: 'correos.html',
					mockupDir: MOCKUPS_013
				});
				await assertNoHorizontalOverflow(client, '/correos (360)');
			}
		);
		await withTemporaryData(
			`INSERT OR IGNORE INTO project_members (project_id, user_id, created_at)
			   SELECT p.id, u.id, ${nowMs} FROM projects p, user u WHERE p.slug = 'al-corriente' AND u.email = 'varios@example.com';
			 INSERT OR REPLACE INTO project_notifications (project_id, enabled, changed_at)
			   SELECT id, 1, ${nowMs} FROM projects WHERE slug IN ('demo', 'demo-largo');
			 DELETE FROM project_notifications WHERE project_id IN (SELECT id FROM projects WHERE slug = 'al-corriente');
			 INSERT OR REPLACE INTO notification_global_optouts (user_id, source, created_at)
			   SELECT id, 'link', ${optoutMs} FROM user WHERE email = 'varios@example.com';`,
			async () => {
				await captureRoute(browser, pairs, client, {
					id: 'correos-todos',
					label: '013 · /correos (baja de todos)',
					route: '/correos',
					mockup: 'correos-todos.html',
					mockupDir: MOCKUPS_013
				});
				await assertNoHorizontalOverflow(client, '/correos todos (360)');
			}
		);

		// 3. Admin Ajustes (encendido y apagado), Personas (con estados + último envío + fallo) y Paso 3 del alta.
		await withTemporaryData(
			`INSERT OR REPLACE INTO project_notifications (project_id, enabled, changed_at)
			   SELECT id, 1, ${nowMs} FROM projects WHERE slug IN ('demo', 'aviso-no-entra', 'aviso-sin-personas');
			 INSERT OR IGNORE INTO project_members (project_id, user_id, created_at)
			   SELECT p.id, u.id, ${nowMs - 15 * 86_400_000} FROM projects p, user u
			   WHERE p.slug = 'aviso-no-entra' AND u.email IN ('equipo-cliente@example.com', 'admin@example.com');
			 INSERT OR REPLACE INTO notification_optouts (user_id, project_id, source, created_at)
			   SELECT u.id, p.id, 'link', ${optoutMs} FROM user u, projects p
			   WHERE u.email = 'equipo-cliente@example.com' AND p.slug = 'aviso-no-entra';
			 INSERT OR REPLACE INTO notification_runs (project_id, day, run_id, compared_day, digest_json, created_at)
			   SELECT id, '${todayIso}', 'run-capturas', '${todayIso}', '{}', ${nowMs} FROM projects WHERE slug = 'aviso-no-entra';
			 INSERT OR REPLACE INTO notification_deliveries (project_id, day, user_id, status, attempts, updated_at, sent_at)
			   SELECT p.id, '${todayIso}', u.id, 'sent', 1, ${nowMs}, ${nowMs} FROM projects p, user u
			   WHERE p.slug = 'aviso-no-entra' AND u.email = 'admin@example.com';
			 INSERT OR REPLACE INTO notification_deliveries (project_id, day, user_id, status, attempts, last_error_code, updated_at)
			   SELECT p.id, '${todayIso}', u.id, 'failed', 3, 'send_failed', ${nowMs} FROM projects p, user u
			   WHERE p.slug = 'aviso-no-entra' AND u.email = 'compras-cafe@example.com';`,
			async () => {
				await captureRoute(browser, pairs, admin, {
					id: 'admin-ajustes-encendidos',
					label: '013 · Admin Ajustes (encendidos)',
					route: '/admin/proyectos/demo/ajustes',
					mockup: 'admin-ajustes.html',
					mockupDir: MOCKUPS_013
				});
				await assertNoHorizontalOverflow(admin, 'Ajustes encendidos (360)');

				await Promise.all([
					admin.waitForLoadState('load'),
					admin.getByRole('button', { name: label('admin_notify_turn_off') }).click()
				]);
				await admin.getByRole('status').waitFor();
				await capture(
					browser,
					pairs,
					{
						id: 'admin-ajustes-apagados',
						label: '013 · Admin Ajustes (apagados)',
						mockup: 'admin-ajustes-apagados.html',
						mockupDir: MOCKUPS_013
					},
					admin
				);
				await assertNoHorizontalOverflow(admin, 'Ajustes apagados (360)');

				await captureRoute(browser, pairs, admin, {
					id: 'admin-personas-correos',
					label: '013 · Admin Personas (correos)',
					route: '/admin/proyectos/aviso-no-entra/personas',
					mockup: 'admin-personas.html',
					mockupDir: MOCKUPS_013
				});
				await assertNoHorizontalOverflow(admin, 'Personas correos (360)');

				await captureRoute(browser, pairs, admin, {
					id: 'admin-nuevo-3-correos',
					label: '013 · Admin Alta paso 3 (casilla correos)',
					route: '/admin/nuevo/aviso-sin-personas?paso=cliente',
					mockup: 'admin-nuevo-3.html',
					mockupDir: MOCKUPS_013
				});
				await assertNoHorizontalOverflow(admin, 'Alta paso 3 correos (360)');
			}
		);

		// 4. Los tres correos de muestra frente a sus maquetas (`correo-avance`, `correo-bajada`, `correo-terminado`).
		writeSampleEmails(SAMPLE_EMAILS_DIR);
		for (const sample of [
			{ id: 'correo-avance', label: '013 · Correo de avance' },
			{ id: 'correo-bajada', label: '013 · Correo de bajada' },
			{ id: 'correo-terminado', label: '013 · Correo de proyecto terminado' }
		]) {
			const emailPage = await browser.newPage();
			await emailPage.goto(pathToFileURL(path.join(SAMPLE_EMAILS_DIR, `${sample.id}.html`)).href, {
				waitUntil: 'load'
			});
			await capture(
				browser,
				pairs,
				{
					id: sample.id,
					label: sample.label,
					mockup: `${sample.id}.html`,
					mockupDir: MOCKUPS_013
				},
				emailPage
			);
			await emailPage.close();
		}
	} finally {
		await browser.close();
	}

	writeFileSync(path.join(OUT_DIR, 'index.html'), buildIndexHtml(pairs));
	console.log(`Capturas listas en ${OUT_DIR}`);
}

await captureAll();
