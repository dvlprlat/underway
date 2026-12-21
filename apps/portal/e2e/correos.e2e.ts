// Prueba de navegador de baja sin sesión y reactivación en `/correos` (spec 013, T019, US3):
// abrir enlace firmado, comprobar GET seguro, confirmar con teclado, ver "Listo", entrar y
// reactivar en `/correos`, a 1280 px y 360 px.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { signUnsubscribeToken } from '../src/lib/server/notifications/token.js';
import { clearLocalRateLimit } from './demo-data.js';
import { loginAsUser } from './login.js';

const PORTAL_DIR = fileURLToPath(new URL('..', import.meta.url));
const E2E_VARS_FILE = fileURLToPath(new URL('../.dev.vars.e2e', import.meta.url));
const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 360, height: 780 };
const RUN_ID = Date.now().toString(36);
const USER_ID = `u-e2e-correos-${RUN_ID}`;
const USER_EMAIL = `correos-${RUN_ID}@example.com`;
const CLIENT_ID = `c-e2e-correos-${RUN_ID}`;
const CLIENT_SLUG = `cli-correos-${RUN_ID}`;
const CLIENT_NAME = 'Café Tres Ríos';
const PROJ_ON_ID = `p-e2e-on-${RUN_ID}`;
const PROJ_ON_SLUG = `tienda-correos-${RUN_ID}`;
const PROJ_ON_NAME = `Tienda correos ${RUN_ID}`;
const PROJ_OFF_ID = `p-e2e-off-${RUN_ID}`;
const PROJ_OFF_SLUG = `apagado-correos-${RUN_ID}`;
const PROJ_OFF_NAME = `Proyecto apagado ${RUN_ID}`;

const q = (value: string) => `'${value.replaceAll("'", "''")}'`;

function executeLocal(sql: string): void {
	execFileSync('pnpm', ['exec', 'wrangler', 'd1', 'execute', 'DB', '--local', '--command', sql], {
		cwd: PORTAL_DIR,
		stdio: ['ignore', 'pipe', 'pipe']
	});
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

async function expectNoHorizontalScroll(page: Page): Promise<void> {
	const { scrollWidth, clientWidth } = await page.evaluate(() => ({
		scrollWidth: document.documentElement.scrollWidth,
		clientWidth: document.documentElement.clientWidth
	}));
	expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

test.describe.configure({ mode: 'serial' });

let context: BrowserContext | undefined;
let page: Page;
let unsubscribeUrl: string;

test.beforeAll(async ({ browser }) => {
	clearLocalRateLimit();
	const now = Date.now();
	executeLocal(
		[
			`INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (${q(USER_ID)}, ${q(USER_EMAIL)}, ${q(USER_EMAIL)}, 1, ${now}, ${now});`,
			`INSERT INTO clients (id, slug, name, created_at) VALUES (${q(CLIENT_ID)}, ${q(CLIENT_SLUG)}, ${q(CLIENT_NAME)}, ${now});`,
			`INSERT INTO projects (id, client_id, slug, name, status, created_at) VALUES (${q(PROJ_ON_ID)}, ${q(CLIENT_ID)}, ${q(PROJ_ON_SLUG)}, ${q(PROJ_ON_NAME)}, 'active', ${now});`,
			`INSERT INTO projects (id, client_id, slug, name, status, created_at) VALUES (${q(PROJ_OFF_ID)}, ${q(CLIENT_ID)}, ${q(PROJ_OFF_SLUG)}, ${q(PROJ_OFF_NAME)}, 'active', ${now});`,
			`INSERT INTO project_members (project_id, user_id, created_at) VALUES (${q(PROJ_ON_ID)}, ${q(USER_ID)}, ${now});`,
			`INSERT INTO project_members (project_id, user_id, created_at) VALUES (${q(PROJ_OFF_ID)}, ${q(USER_ID)}, ${now});`,
			`INSERT INTO project_notifications (project_id, enabled, changed_at) VALUES (${q(PROJ_ON_ID)}, 1, ${now});`
		].join(' ')
	);

	const token = await signUnsubscribeToken(readE2eSecret(), USER_ID, PROJ_ON_ID);
	unsubscribeUrl = `/baja/${token}`;

	context = await browser.newContext({ viewport: DESKTOP });
	page = await context.newPage();
});

test.afterAll(async () => {
	await context?.close();
	executeLocal(
		[
			`DELETE FROM projects WHERE id IN (${q(PROJ_ON_ID)}, ${q(PROJ_OFF_ID)});`,
			`DELETE FROM clients WHERE id = ${q(CLIENT_ID)};`,
			`DELETE FROM user WHERE id = ${q(USER_ID)};`
		].join(' ')
	);
});

test('baja sin sesión: abrir enlace, confirmar con teclado y ver Listo a 1280 y 360 px', async () => {
	await page.setViewportSize(PHONE);
	await page.goto(unsubscribeUrl);

	// Sin JavaScript de cliente (`csr = false`) y sin exponer el correo de la persona.
	expect(await page.locator('script').count()).toBe(0);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		`¿Dejar de recibir los correos de avance de ${PROJ_ON_NAME}?`
	);
	await expect(page.locator('header nav')).toHaveCount(0);
	expect(await page.locator('main').innerText()).not.toContain(USER_EMAIL);
	await expectNoHorizontalScroll(page);

	// Recargar (segundo GET) sigue mostrando la pregunta: abrir el enlace no da de baja.
	await page.reload();
	await expect(
		page.getByRole('button', { name: 'Dejar de recibirlos', exact: true })
	).toBeVisible();

	// Confirmar con teclado.
	const submitBtn = page.getByRole('button', { name: 'Dejar de recibirlos', exact: true });
	await submitBtn.focus();
	await Promise.all([page.waitForLoadState('load'), page.keyboard.press('Enter')]);

	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Listo');
	await expect(page.getByRole('status')).toContainText(
		`Ya no recibirás correos de avance de ${PROJ_ON_NAME}.`
	);
	await expectNoHorizontalScroll(page);

	await page.setViewportSize(DESKTOP);
	await expectNoHorizontalScroll(page);
});

test('entrar desde el enlace de Listo y reactivar con teclado en /correos a 360 y 1280 px', async () => {
	// Sin sesión, ir a `/correos` redirige a `/login?redirectTo=%2Fcorreos`.
	const prefsLink = page.getByRole('link', { name: 'Elegir qué correos recibo' });
	await prefsLink.focus();
	await Promise.all([
		page.waitForURL('**/login?redirectTo=%2Fcorreos'),
		page.keyboard.press('Enter')
	]);

	await loginAsUser(page, USER_EMAIL, '/correos');

	expect(await page.locator('script').count()).toBe(0);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Correos de avance');
	await expect(page.locator('header nav').getByRole('link', { name: 'Correos' })).toHaveAttribute(
		'aria-current',
		'page'
	);

	// Proyecto dado de baja y proyecto apagado sin botón.
	const onRow = page.locator('li', { hasText: PROJ_ON_NAME });
	const offRow = page.locator('li', { hasText: PROJ_OFF_NAME });
	await expect(onRow).toContainText('No los recibes desde el');
	await expect(offRow).toContainText('Este proyecto no manda correos de avance');
	await expect(offRow.getByRole('button')).toHaveCount(0);

	await page.setViewportSize(PHONE);
	await expectNoHorizontalScroll(page);

	// Reactivar con teclado.
	const resumeBtn = onRow.getByRole('button', { name: /Volver a recibirlos/ });
	await resumeBtn.focus();
	await Promise.all([page.waitForLoadState('load'), page.keyboard.press('Enter')]);

	await expect(page.getByRole('status')).toContainText(
		`Volverás a recibir los correos de avance de ${PROJ_ON_NAME}.`
	);
	await expect(onRow).toContainText('Los recibes');
	await expect(onRow.getByRole('button', { name: /Dejar de recibirlos/ })).toBeVisible();
	await expectNoHorizontalScroll(page);

	await page.setViewportSize(DESKTOP);
	await expectNoHorizontalScroll(page);
});

test('enlace de baja inválido responde 404 genérico sin desborde a 360 px', async () => {
	await page.setViewportSize(PHONE);
	const res = await page.goto('/baja/enlace-que-no-sirve');
	expect(res?.status()).toBe(404);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Este enlace ya no sirve');
	await expect(page.getByRole('link', { name: 'Entrar al portal' })).toBeVisible();
	await expectNoHorizontalScroll(page);
});
