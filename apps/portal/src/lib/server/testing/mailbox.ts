// Buzón en memoria con la forma del binding `EMAIL` (`SendEmail.send()` con objeto, research R7).
// Las pruebas lo usan como `env.EMAIL` o envuelto con `createSendEmail`; nunca envía nada.

export interface MailboxMessage {
	from: string | EmailAddress;
	to: string;
	subject: string;
	text: string;
	html: string;
	headers?: Record<string, string>;
}

export interface Mailbox extends SendEmail {
	/** Mensajes recibidos, en orden. */
	readonly messages: MailboxMessage[];
	/** Mensajes enviados a ese correo (comparación sin distinguir mayúsculas). */
	messagesTo(email: string): MailboxMessage[];
	/** Código de 6 dígitos del último correo de código enviado a ese correo, o `null`. */
	lastCodeFor(email: string): string | null;
	/** Si es `true`, cada envío lanza un error (para probar fallas del servicio de correo). */
	failing: boolean;
	clear(): void;
}

function firstRecipient(to: EmailMessageBuilder['to']): string {
	const first = Array.isArray(to) ? to[0] : to;
	if (first === undefined) throw new Error('mailbox: mensaje sin destinatario');
	return typeof first === 'string' ? first : first.email;
}

export function createMailbox(): Mailbox {
	const messages: MailboxMessage[] = [];
	let sequence = 0;

	const mailbox: Mailbox = {
		messages,
		failing: false,
		send(message: EmailMessage | EmailMessageBuilder): Promise<EmailSendResult> {
			if (mailbox.failing) return Promise.reject(new Error('mailbox: envío fallido a propósito'));
			if ('raw' in message) {
				return Promise.reject(new Error('mailbox: solo se admite la forma de objeto'));
			}
			messages.push({
				from: message.from,
				to: firstRecipient(message.to),
				subject: message.subject,
				text: message.text ?? '',
				html: message.html ?? '',
				...(message.headers ? { headers: { ...message.headers } } : {})
			});
			sequence += 1;
			return Promise.resolve({ messageId: `mailbox-${sequence}` });
		},
		messagesTo(email) {
			const wanted = email.trim().toLowerCase();
			return messages.filter((m) => m.to.toLowerCase() === wanted);
		},
		lastCodeFor(email) {
			const sent = mailbox.messagesTo(email);
			for (let i = sent.length - 1; i >= 0; i -= 1) {
				const match = /\b(\d{6})\b/.exec(sent[i]?.subject ?? '');
				if (match?.[1]) return match[1];
			}
			return null;
		},
		clear() {
			messages.length = 0;
		}
	};
	return mailbox;
}
