// Plantillas de los correos del portal (§8, FR-010, FR-021, spec 011 research R11).
// Funciones puras: devuelven asunto, texto plano y HTML con tablas (compatible con Outlook Windows
// y Gmail), colores de marca y letra del sistema. Sin imágenes, salvo el logo opcional de la marca
// (T184). Todo valor externo se escapa.
import { BRAND_COLORS } from '#lib/brand/colors.js';
import { m } from '#lib/paraglide/messages.js';
import { OTP_EXPIRES_IN_SECONDS } from '../auth/options.js';
import { DEFAULT_BRAND_NAME, EMAIL_LOGO_WIDTH, type EmailLogo } from '../brand.js';

export interface EmailContent {
	subject: string;
	text: string;
	html: string;
}

const HTML_ESCAPES: Record<string, string> = {
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
	"'": '&#39;'
};

export function escapeHtml(value: string): string {
	return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}

const SANS_FONT = "'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const MONO_FONT = 'Menlo, Consolas, monospace';

/**
 * Documento HTML con tablas y `bgcolor` (research R11, maquetas/correo-*.html).
 * `body` ya viene con todo valor externo escapado.
 */
function layout(title: string, body: string, brandName: string, logo?: EmailLogo): string {
	const portal = escapeHtml(brandName);
	const headerStyle = 'font-size: 15px; font-weight: 600;';
	// Con logo, el nombre pasa al `alt` con la misma letra, para que con imágenes bloqueadas se lea igual.
	const header = logo
		? `<img src="${escapeHtml(logo.url)}" alt="${portal}" width="${EMAIL_LOGO_WIDTH}" height="${logo.height}" border="0" style="display: block; border: 0; outline: none; text-decoration: none; ${headerStyle} line-height: 20px; font-family: ${SANS_FONT}; color: ${BRAND_COLORS.ink};">`
		: portal;
	const footer = escapeHtml(m.email_footer({ portal: brandName }));
	return [
		'<!doctype html>',
		'<html lang="es">',
		'<head>',
		'<meta charset="utf-8">',
		'<meta name="viewport" content="width=device-width, initial-scale=1">',
		'<meta name="color-scheme" content="light">',
		`<title>${escapeHtml(title)}</title>`,
		'</head>',
		`<body style="margin: 0; padding: 0; background: ${BRAND_COLORS.ground};">`,
		`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${BRAND_COLORS.ground}">`,
		'<tr>',
		'<td align="center" style="padding: 24px 12px;">',
		`<table role="presentation" width="480" cellpadding="0" cellspacing="0" bgcolor="${BRAND_COLORS.paper}" style="width: 100%; max-width: 480px; border: 1px solid ${BRAND_COLORS.rule}; font-family: ${SANS_FONT}; color: ${BRAND_COLORS.ink};">`,
		`<tr><td style="padding: 20px 28px; border-bottom: 2px solid ${BRAND_COLORS.ink}; ${headerStyle}">${header}</td></tr>`,
		'<tr><td style="padding: 28px; font-size: 16px; line-height: 24px;">',
		body,
		'</td></tr>',
		'</table>',
		`<p style="margin: 16px 0 0; font-family: ${SANS_FONT}; font-size: 13px; line-height: 20px; color: ${BRAND_COLORS.muted};">${footer}</p>`,
		'</td>',
		'</tr>',
		'</table>',
		'</body>',
		'</html>'
	].join('\n');
}

/** Correo del código de un solo uso (FR-010, maquetas/correo-codigo.html). */
export function otpEmail({
	code,
	brandName = DEFAULT_BRAND_NAME,
	logo
}: {
	code: string;
	brandName?: string;
	logo?: EmailLogo;
}): EmailContent {
	const minutes = OTP_EXPIRES_IN_SECONDS / 60;
	const subject = m.email_otp_subject({ code });
	const heading = m.email_otp_heading();
	const body = m.email_otp_body({ minutes });
	const ignore = m.email_otp_ignore();
	const footer = m.email_footer({ portal: brandName });

	const text = [brandName, '', heading, '', code, '', body, '', ignore, '', footer].join('\n');

	const html = layout(
		subject,
		[
			`<h1 style="margin: 0 0 16px; font-size: 20px; line-height: 28px;">${escapeHtml(heading)}</h1>`,
			// El código va en un solo elemento de texto sin espacios: se copia limpio (R11).
			`<p style="margin: 0 0 20px; font-size: 36px; line-height: 44px; font-weight: 700; letter-spacing: 6px; font-family: ${MONO_FONT};">${escapeHtml(code)}</p>`,
			`<p style="margin: 0 0 16px;">${escapeHtml(body)}</p>`,
			`<p style="margin: 0; font-size: 14px; line-height: 21px; color: ${BRAND_COLORS.muted};">${escapeHtml(ignore)}</p>`
		].join('\n'),
		brandName,
		logo
	);

	return { subject, text, html };
}

/**
 * Aviso de invitación (FR-021, decisión T31, maquetas/correo-invitacion.html).
 * Solo lleva el enlace a `/login`: nunca un código ni un enlace que inicie sesión por sí solo.
 */
export function inviteEmail({
	project,
	client,
	loginUrl,
	brandName = DEFAULT_BRAND_NAME,
	logo
}: {
	project: string;
	client: string;
	loginUrl: string;
	brandName?: string;
	logo?: EmailLogo;
}): EmailContent {
	const subject = m.email_invite_subject({ project });
	const heading = m.email_invite_heading({ project });
	const body = m.email_invite_body({ project, client });
	const how = m.email_invite_how();
	const button = m.email_invite_button();
	const help = m.email_invite_link_help({ url: loginUrl });
	const footer = m.email_footer({ portal: brandName });

	const text = [
		brandName,
		'',
		heading,
		'',
		body,
		'',
		how,
		'',
		`${button}: ${loginUrl}`,
		'',
		footer
	].join('\n');

	const url = escapeHtml(loginUrl);
	const html = layout(
		subject,
		[
			`<h1 style="margin: 0 0 16px; font-size: 20px; line-height: 28px;">${escapeHtml(heading)}</h1>`,
			`<p style="margin: 0 0 16px;">${escapeHtml(body)}</p>`,
			`<p style="margin: 0 0 20px;">${escapeHtml(how)}</p>`,
			'<table role="presentation" cellpadding="0" cellspacing="0"><tr>',
			`<td bgcolor="${BRAND_COLORS.accent}" style="border-radius: 99px; padding: 12px 24px;">`,
			`<a href="${url}" style="color: #ffffff; font-weight: 600; text-decoration: none;">${escapeHtml(button)}</a>`,
			'</td>',
			'</tr></table>',
			`<p style="margin: 20px 0 0; font-size: 14px; line-height: 21px; color: ${BRAND_COLORS.muted}; word-break: break-all;">${escapeHtml(help)}</p>`
		].join('\n'),
		brandName,
		logo
	);

	return { subject, text, html };
}
