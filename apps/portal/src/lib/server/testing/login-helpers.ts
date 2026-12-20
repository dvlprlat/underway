// Ayudas para las pruebas de integración del login (002): una instancia real de Better Auth sobre la
// D1 del arnés, con el buzón simulado y el `waitUntil` falso de `cloudflare:workers`.
import { getDb, type Db } from '../db/index.js';
import { createSendEmail } from '../email/send.js';
import { createAuth, type Auth } from '../auth/index.js';
import type { AuthDeps } from '../platform.js';
import { waitUntil } from './cloudflare-workers.js';
import { TEST_MAIL_FROM, TEST_ORIGIN, TEST_SECRET } from './access-fixtures.js';
import type { Mailbox } from './mailbox.js';

/** Se pasa con `...h` a `requestCode` y `verifyCode`. */
export interface LoginHarness {
	db: Db;
	auth: Auth;
	secret: string;
	waitUntil: (promise: Promise<unknown>) => void;
	deps: AuthDeps;
}

export function createLoginHarness(d1: D1Database, mailbox: Mailbox): LoginHarness {
	const deps: AuthDeps = {
		db: getDb(d1),
		sendEmail: createSendEmail(mailbox, TEST_MAIL_FROM),
		waitUntil,
		secret: TEST_SECRET,
		baseURL: TEST_ORIGIN
	};
	return {
		db: deps.db,
		auth: createAuth(deps),
		secret: deps.secret,
		waitUntil: deps.waitUntil,
		deps
	};
}

let ipCounter = 0;
/** IP distinta en cada llamada, para que los límites por IP no se mezclen entre pruebas. */
export function nextIp(): string {
	ipCounter += 1;
	return `198.51.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
}

/** Cabeceras de un formulario enviado desde el propio portal (lo que recibe una action). */
export function formHeaders(ip: string, cookie?: string): Headers {
	const headers = new Headers({
		origin: TEST_ORIGIN,
		'content-type': 'application/x-www-form-urlencoded',
		'cf-connecting-ip': ip,
		'user-agent': 'vitest',
		'sec-fetch-site': 'same-origin',
		'sec-fetch-mode': 'navigate',
		'sec-fetch-dest': 'document'
	});
	if (cookie) headers.set('cookie', cookie);
	return headers;
}

/** `Cookie` que mandaría el navegador a partir de los `Set-Cookie` de una respuesta. */
export function cookieHeaderFrom(setCookieHeaders: Headers): string {
	return setCookieHeaders
		.getSetCookie()
		.map((line) => line.split(';')[0] ?? '')
		.filter((pair) => pair && !pair.endsWith('='))
		.join('; ');
}
