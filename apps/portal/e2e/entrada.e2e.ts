// Prueba de navegador de entrada, portada y error (spec 011, T042, US5):
// recorrido completo con `varios@example.com` a 1280 px y 360 px.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { clearLocalRateLimit } from './demo-data.js';

const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 360, height: 780 };
const EMAIL_DIR = fileURLToPath(new URL('../.wrangler/tmp/email/', import.meta.url));

function textEmails(): string[] {
	try {
		return readdirSync(EMAIL_DIR, { recursive: true, encoding: 'utf8' })
			.filter((file) => /(^|\/)email-text\/[^/]+$/.test(file))
			.map((file) => `${EMAIL_DIR}${file}`);
	} catch {
		return [];
	}
}

async function waitForCode(previous: ReadonlySet<string>): Promise<string> {
	const deadline = Date.now() + 30_000;
	while (Date.now() < deadline) {
		for (const file of textEmails()) {
			if (previous.has(file)) continue;
			const code = /^\d{6}$/m.exec(readFileSync(file, 'utf8'))?.[0];
			if (code) return code;
		}
		await sleep(200);
	}
	throw new Error(`No llegó el correo con el código a ${EMAIL_DIR}`);
}

async function expectNoHorizontalScroll(page: Page): Promise<void> {
	const { scrollWidth, clientWidth } = await page.evaluate(() => ({
		scrollWidth: document.documentElement.scrollWidth,
		clientWidth: document.documentElement.clientWidth
	}));
	expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
	clearLocalRateLimit();
	context = await browser.newContext({ viewport: DESKTOP });
	page = await context.newPage();
});

test.afterAll(async () => {
	await context.close();
});

test('entrada (paso 1 y paso 2) con varios@example.com a 1280 px y 360 px', async () => {
	await page.setViewportSize(DESKTOP);
	await page.goto('/login', { waitUntil: 'networkidle' });
	await expect(page).toHaveTitle('Entrar · Underway');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Entrar');
	// Sin sesión: solo el logo, sin navegación en la barra superior.
	await expect(page.locator('header nav')).toHaveCount(0);
	await expectNoHorizontalScroll(page);

	await page.setViewportSize(PHONE);
	await expectNoHorizontalScroll(page);

	// Paso 2: pedir código y verificar pantalla de código a 360 y 1280 px.
	await page.getByLabel('Correo electrónico').fill('varios@example.com');
	const previous = new Set(textEmails());
	await page.getByRole('button', { name: 'Enviar código' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Escribe tu código');
	await expect(
		page.getByText('Te enviamos un código de 6 dígitos a varios@example.com.')
	).toBeVisible();
	await expectNoHorizontalScroll(page);

	await page.setViewportSize(DESKTOP);
	await expectNoHorizontalScroll(page);

	const code = await waitForCode(previous);
	await page.getByLabel('Código de 6 dígitos').fill(code);
	await page.getByRole('button', { name: 'Entrar', exact: true }).click();
	await page.waitForURL((url) => url.pathname === '/');
});

test('portada (/) muestra los dos proyectos con su avance y lleva al reporte a 1280 y 360 px', async () => {
	await page.setViewportSize(DESKTOP);
	await expect(page).toHaveTitle('Tus proyectos · Underway');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tus proyectos');
	await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Administración' })).toHaveCount(0);

	const main = page.getByRole('main');
	await expect(main.getByText('Plataforma de citas y expedientes')).toBeVisible();
	await expect(main.getByText('Clínica Norte')).toBeVisible();
	await expect(main.getByText('226 de 267 tareas')).toBeVisible();
	await expect(main.getByText('11 partes por empezar')).toBeVisible();
	await expect(main.getByText('84%', { exact: true })).toBeVisible();

	await expect(main.getByText('Proyecto demo')).toBeVisible();
	await expect(main.getByText('Cliente de ejemplo')).toBeVisible();
	await expect(main.getByText('16 de 29 tareas')).toBeVisible();
	await expect(main.getByText('3 partes por empezar')).toBeVisible();
	await expect(main.getByText('55%', { exact: true })).toBeVisible();

	await expectNoHorizontalScroll(page);
	await page.setViewportSize(PHONE);
	await expectNoHorizontalScroll(page);

	// Abrir un proyecto desde la portada y comprobar coincidencia de porcentaje.
	await main.getByRole('link', { name: /Plataforma de citas y expedientes/ }).click();
	await page.waitForURL('**/p/demo-largo');
	await expect(
		page.locator('.report-header-sticky').getByText('84%', { exact: true })
	).toBeVisible();
});

test('página de error 404 a 1280 px y 360 px sin filtrar la ruta', async () => {
	await page.setViewportSize(DESKTOP);
	const res = await page.goto('/p/no-existe-e2e');
	expect(res?.status()).toBe(404);
	await expect(page).toHaveTitle('No encontramos esta página · Underway');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('No encontramos esta página');
	await expect(page.getByRole('link', { name: 'Ir al inicio' })).toBeVisible();
	await expect(page.locator('header nav')).toHaveCount(0);
	expect(await page.locator('main').innerText()).not.toContain('no-existe-e2e');
	await expectNoHorizontalScroll(page);

	await page.setViewportSize(PHONE);
	await expectNoHorizontalScroll(page);
});
