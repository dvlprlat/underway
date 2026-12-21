import { describe, expect, it, vi } from 'vitest';
import { createMailbox } from '../testing/mailbox.js';
import { createSendEmail } from './send.js';
import { inviteEmail, otpEmail } from './templates.js';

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

	it('pasa headers al binding cuando se proporcionan (T008)', async () => {
		const sendSpy = vi.fn().mockResolvedValue({ messageId: 'm1' });
		const binding = { send: sendSpy } as unknown as SendEmail;
		const send = createSendEmail(binding, 'avances@astel.mx');
		const headers = {
			'List-Unsubscribe': '<https://avances.astel.mx/baja/tok/un-clic>',
			'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
		};

		await send({
			to: 'ana@example.com',
			subject: 'Avance',
			text: 'Texto',
			html: '<p>HTML</p>',
			headers
		});

		expect(sendSpy).toHaveBeenCalledWith({
			from: { name: 'Underway', email: 'avances@astel.mx' },
			to: 'ana@example.com',
			subject: 'Avance',
			text: 'Texto',
			html: '<p>HTML</p>',
			headers
		});
	});

	it('los correos de código e invitación no envían headers al binding (T008)', async () => {
		const mailbox = createMailbox();
		const send = createSendEmail(mailbox, 'avances@astel.mx');

		await send({ to: 'ana@example.com', ...otpEmail({ code: '123456' }) });
		await send({
			to: 'ana@example.com',
			...inviteEmail({
				project: 'Tienda',
				client: 'Cliente',
				loginUrl: 'https://avances.astel.mx/login'
			})
		});

		expect(mailbox.messages).toHaveLength(2);
		expect(mailbox.messages[0]?.headers).toBeUndefined();
		expect(mailbox.messages[1]?.headers).toBeUndefined();
		expect('headers' in (mailbox.messages[0] ?? {})).toBe(false);
		expect('headers' in (mailbox.messages[1] ?? {})).toBe(false);
	});
});
