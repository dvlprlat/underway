import { describe, expect, it } from 'vitest';
import { createMailbox } from '../testing/mailbox.js';
import { createSendEmail } from './send.js';

describe('createSendEmail', () => {
	it('envía con la forma de objeto, desde MAIL_FROM y con el nombre visible del portal', async () => {
		const mailbox = createMailbox();
		const send = createSendEmail(mailbox, 'avances@astel.mx');
		await send({ to: 'ana@example.com', subject: 'Asunto', text: 'Texto', html: '<p>HTML</p>' });
		expect(mailbox.messages).toEqual([
			{
				from: { name: 'Underway', email: 'avances@astel.mx' },
				to: 'ana@example.com',
				subject: 'Asunto',
				text: 'Texto',
				html: '<p>HTML</p>'
			}
		]);
	});

	it('usa el nombre visible configurado por la marca', async () => {
		const mailbox = createMailbox();
		const send = createSendEmail(mailbox, 'avances@astel.mx', 'Mi Estudio');
		await send({ to: 'ana@example.com', subject: 'Asunto', text: 'Texto', html: '<p>HTML</p>' });
		expect(mailbox.messages[0]?.from).toEqual({ name: 'Mi Estudio', email: 'avances@astel.mx' });
	});

	it('propaga el error del servicio de correo', async () => {
		const mailbox = createMailbox();
		mailbox.failing = true;
		const send = createSendEmail(mailbox, 'avances@astel.mx');
		await expect(
			send({ to: 'a@example.com', subject: 's', text: 't', html: 'h' })
		).rejects.toThrow();
	});
});
