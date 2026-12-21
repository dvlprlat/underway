// Spec 014, T008: cada correo se arma en el idioma de su destinatario (hoy, el de la instancia), también
// el que sale en segundo plano. El texto en inglés llega con las traducciones (fase 4 en adelante); aquí se
// prueba el mecanismo: el `lang` del HTML y el idioma en vigor al armarlo.
import type { ProgressDigest } from '@avances/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getLocale } from '#lib/paraglide/runtime.js';
import { getDb } from '../db/index.js';
import { createLoginHarness, formHeaders, nextIp } from '../testing/login-helpers.js';
import { requestCode } from '../auth/login.js';
import { createAuth } from '../auth/index.js';
import { inviteMember } from '../members/invite.js';
import { createProgressEmailRenderer } from '../notifications/run.js';
import {
	TEST_MAIL_FROM,
	TEST_ORIGIN,
	TEST_SECRET,
	insertClient,
	insertProject,
	insertUser
} from '../testing/access-fixtures.js';
import { env, flushWaitUntil, resetTestEnv } from '../testing/cloudflare-workers.js';
import { createTestD1, type TestD1 } from '../testing/d1.js';
import { createMailbox } from '../testing/mailbox.js';
import { createSendEmail } from './send.js';
import { localeForRecipient, withLocale } from '#lib/i18n/locale.js';

const digest: ProgressDigest = {
	headline: 'parts_finished',
	progress: { before: 50, after: 60, done: 60, total: 100 },
	finishedStages: [],
	finishedParts: [{ id: '001-base', title: 'Base del sitio', technical: false }],
	movedDates: [],
	reopenedParts: [],
	removedParts: [],
	tasksAdded: 0,
	tasksRemoved: 0,
	tasksDone: 10,
	tasksUndone: 0,
	closedAt: null
};

describe('T008 · el idioma de cada correo', () => {
	let d1: TestD1;
	const mailbox = createMailbox();
	const bag = env as unknown as Record<string, unknown>;

	beforeAll(async () => {
		d1 = await createTestD1();
		const client = await insertClient(d1.db, { slug: 'ejemplo', name: 'Cliente X' });
		await insertProject(d1.db, { clientId: client.id, slug: 'demo', name: 'Demo' });
	});
	afterAll(() => d1.dispose());
	beforeEach(async () => {
		await flushWaitUntil();
		resetTestEnv();
		mailbox.clear();
	});

	async function codeEmail(email: string) {
		await insertUser(d1.db, { email });
		const h = createLoginHarness(d1.db, mailbox);
		const ip = nextIp();
		await requestCode({
			...h,
			auth: createAuth(h.deps),
			email,
			ip,
			headers: formHeaders(ip)
		});
		await flushWaitUntil();
		return mailbox.messagesTo(email)[0];
	}

	async function inviteEmailFor(email: string) {
		await inviteMember(
			{
				db: getDb(d1.db),
				sendEmail: createSendEmail(mailbox, TEST_MAIL_FROM),
				origin: TEST_ORIGIN
			},
			'demo',
			email
		);
		return mailbox.messagesTo(email)[0];
	}

	function progressEmailFor(email: string) {
		const render = createProgressEmailRenderer({ origin: TEST_ORIGIN, secret: TEST_SECRET });
		return render({
			project: { id: 'p1', slug: 'demo', name: 'Demo', clientName: 'Cliente X' },
			recipient: { userId: 'u1', email },
			digest,
			comparedDay: '2026-12-15',
			baselineDay: '2026-12-07'
		});
	}

	it('con PORTAL_LANG=en, los tres correos llevan lang="en"', async () => {
		bag.PORTAL_LANG = 'en';
		const code = await codeEmail('code-en@example.com');
		const invite = await inviteEmailFor('invite-en@example.com');
		const progress = await progressEmailFor('progress-en@example.com');
		for (const html of [code?.html, invite?.html, progress.html]) {
			expect(html).toContain('<html lang="en">');
			expect(html).not.toContain('<html lang="es">');
		}
	});

	it('sin valor, los tres llevan lang="es", como hoy', async () => {
		const code = await codeEmail('code-es@example.com');
		const invite = await inviteEmailFor('invite-es@example.com');
		const progress = await progressEmailFor('progress-es@example.com');
		for (const html of [code?.html, invite?.html, progress.html]) {
			expect(html).toContain('<html lang="es">');
		}
	});

	it('un valor inválido da español', async () => {
		bag.PORTAL_LANG = 'english';
		const code = await codeEmail('code-bad@example.com');
		expect(code?.html).toContain('<html lang="es">');
	});

	it('el idioma del correo no se filtra al resto del trabajo: afuera sigue el base', async () => {
		bag.PORTAL_LANG = 'en';
		await progressEmailFor('uno@example.com');
		await codeEmail('dos@example.com');
		expect(getLocale()).toBe('es');
		expect(withLocale(localeForRecipient({ email: 'a@b.mx' }), () => getLocale())).toBe('en');
	});
});
