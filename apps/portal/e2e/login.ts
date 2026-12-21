// Entrar como el cliente del proyecto demo, con el código del correo simulado. Lo usan la prueba de
// navegador y la medición de Lighthouse.
import { readdirSync, readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { label } from './labels.js';

/** En local, miniflare guarda cada correo en `.wrangler/tmp/email/<id>/email-text/`. */
const EMAIL_DIR = fileURLToPath(new URL('../.wrangler/tmp/email/', import.meta.url));

/** Archivos de texto de los correos enviados en local (`.wrangler/tmp/email/`). */
export function textEmails(): string[] {
	try {
		return readdirSync(EMAIL_DIR, { recursive: true, encoding: 'utf8' })
			.filter((file) => /(^|\/)email-text\/[^/]+$/.test(file))
			.map((file) => `${EMAIL_DIR}${file}`);
	} catch {
		return []; // Todavía no se ha enviado ningún correo.
	}
}

/** Espera un correo que no estaba antes y devuelve su código de 6 dígitos. */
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

/** Inicia sesión con `email` y termina en `redirectTo`. */
export async function loginAsUser(page: Page, email: string, redirectTo: string): Promise<void> {
	// `networkidle`: en desarrollo, hidratar la página después de escribir borraría el campo.
	await page.goto(`/login?redirectTo=${encodeURIComponent(redirectTo)}`, {
		waitUntil: 'networkidle'
	});
	await page.getByLabel(label('login_email_label')).fill(email);
	const previous = new Set(textEmails());
	await page.getByRole('button', { name: label('login_email_submit') }).click();
	const code = await waitForCode(previous);
	await page.getByLabel(label('login_code_label')).fill(code);
	await page.getByRole('button', { name: label('login_code_submit'), exact: true }).click();
	await page.waitForURL(`**${redirectTo}`);
}

/** Termina en `/p/demo` con la sesión iniciada. Necesita los datos de `demo-data.ts`. */
export async function loginAsDemoClient(page: Page): Promise<void> {
	await loginAsUser(page, 'cliente@example.com', '/p/demo');
}

/** Termina en `redirectTo` (por defecto `/p/demo`) con `varios@example.com` (tiene `demo` y `demo-largo`). */
export async function loginAsMultiClient(page: Page, redirectTo = '/p/demo'): Promise<void> {
	await loginAsUser(page, 'varios@example.com', redirectTo);
}

/** Termina en `redirectTo` (por defecto `/admin`) con la sesión de `admin@example.com`. */
export async function loginAsAdmin(page: Page, redirectTo = '/admin'): Promise<void> {
	await loginAsUser(page, 'admin@example.com', redirectTo);
}
