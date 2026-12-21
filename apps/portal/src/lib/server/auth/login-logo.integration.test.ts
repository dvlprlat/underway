// T184: el correo del código de acceso lleva el logo de la marca cuando el Worker lo tiene.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_ORIGIN, insertUser } from '../testing/access-fixtures.js';
import { flushWaitUntil, resetTestEnv } from '../testing/cloudflare-workers.js';
import { createLoginHarness, formHeaders, nextIp } from '../testing/login-helpers.js';
import { createMailbox } from '../testing/mailbox.js';
import { createTestD1, type TestD1 } from '../testing/d1.js';
import { requestCode } from './login.js';
import { createAuth } from './index.js';

describe('T184 · código de acceso con logo', () => {
	let d1: TestD1;
	const mailbox = createMailbox();

	beforeAll(async () => {
		d1 = await createTestD1();
	});
	afterAll(() => d1.dispose());
	beforeEach(async () => {
		await flushWaitUntil();
		resetTestEnv();
		mailbox.clear();
	});

	async function codeEmail(email: string, logo?: { url: string; height: number }) {
		await insertUser(d1.db, { email });
		const h = createLoginHarness(d1.db, mailbox);
		const ip = nextIp();
		await requestCode({
			...h,
			auth: createAuth({ ...h.deps, brandName: 'Taller Sol', logo }),
			email,
			ip,
			headers: formHeaders(ip)
		});
		await flushWaitUntil();
		return mailbox.messagesTo(email)[0];
	}

	it('con logo el HTML lo lleva arriba y el texto no cambia; sin logo no hay imagen', async () => {
		const logo = { url: `${TEST_ORIGIN}/marca/logo-correo.png?v=0a1b2c3d`, height: 40 };
		const withLogo = await codeEmail('conlogo@example.com', logo);
		const without = await codeEmail('sinlogo@example.com');
		expect(withLogo?.html).toContain(
			`<img src="${logo.url}" alt="Taller Sol" width="140" height="40"`
		);
		expect(without?.html).not.toContain('<img');
		expect(withLogo?.text.replace(/\b\d{6}\b/, 'CODIGO')).toBe(
			without?.text.replace(/\b\d{6}\b/, 'CODIGO')
		);
	});
});
