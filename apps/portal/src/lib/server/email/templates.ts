// Plantillas de los correos del portal (§8, FR-010, FR-021, spec 011 research R11).
// Funciones puras: devuelven asunto, texto plano y HTML con tablas (compatible con Outlook Windows
// y Gmail), colores de marca y letra del sistema. Sin imágenes, salvo el logo opcional de la marca
// (T184). Todo valor externo se escapa.
import type { PartRef, ProgressDigest } from '@avances/core';
import { BRAND_COLORS } from '#lib/brand/colors.js';
import {
	formatCount,
	formatShortCalendarDate,
	formatShortDate,
	formatWeekdayCalendarDate
} from '#lib/format.js';
import { m } from '#lib/paraglide/messages.js';
import { getLocale } from '#lib/paraglide/runtime.js';
import { OTP_EXPIRES_IN_SECONDS } from '../auth/options.js';
import { DEFAULT_BRAND_NAME, EMAIL_LOGO_WIDTH, type EmailLogo } from '../brand-defaults.js';

export interface EmailContent {
	subject: string;
	text: string;
	html: string;
}

export interface ProgressEmailInput {
	project: string;
	client: string;
	reportUrl: string;
	unsubscribeUrl: string;
	oneClickUnsubscribeUrl: string;
	preferencesUrl: string;
	digest: ProgressDigest;
	comparedDay: string;
	baselineDay: string | null;
	brandName?: string;
	logo?: EmailLogo;
}

export interface ProgressEmailContent extends EmailContent {
	headers: Record<string, string>;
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

/**
 * Escapa la URL y añade puntos de corte (`<wbr>`) solo tras `/` (sin partir `//`) o `-`,
 * para que a 360 px no se corte a media palabra (`http / s://`).
 * `escapeHtml` corre antes; ninguna entidad HTML contiene `/` ni `-`.
 */
function formatBreakableUrlHtml(url: string): string {
	return escapeHtml(url).replace(/(\/+|-)/g, '$1<wbr>');
}

function formatLinkHelpHtml(helpText: string, rawUrl: string): string {
	const escapedHelp = escapeHtml(helpText);
	if (!rawUrl) return escapedHelp;
	const escapedUrl = escapeHtml(rawUrl);
	return escapedHelp.replace(escapedUrl, () => formatBreakableUrlHtml(rawUrl));
}

const SANS_FONT = "'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const MONO_FONT = 'Menlo, Consolas, monospace';

/**
 * Documento HTML con tablas y `bgcolor` (research R11, maquetas/correo-*.html).
 * `body` ya viene con todo valor externo escapado.
 */
function layout(
	title: string,
	body: string,
	brandName: string,
	logo?: EmailLogo,
	footerHtml?: string
): string {
	const portal = escapeHtml(brandName);
	const headerStyle = 'font-size: 15px; font-weight: 600;';
	// Con logo, el nombre pasa al `alt` con la misma letra, para que con imágenes bloqueadas se lea igual.
	const header = logo
		? `<img src="${escapeHtml(logo.url)}" alt="${portal}" width="${EMAIL_LOGO_WIDTH}" height="${logo.height}" border="0" style="display: block; border: 0; outline: none; text-decoration: none; ${headerStyle} line-height: 20px; font-family: ${SANS_FONT}; color: ${BRAND_COLORS.ink};">`
		: portal;
	const footer = footerHtml ?? escapeHtml(m.email_footer({ portal: brandName }));
	return [
		'<!doctype html>',
		// El idioma del correo es el que está en vigor al armarlo (withLocale, spec 014): lo dicen el HTML y sus textos.
		`<html lang="${getLocale()}">`,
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
		`<p style="margin: 16px 0 0; max-width: 480px; font-family: ${SANS_FONT}; font-size: 13px; line-height: 20px; color: ${BRAND_COLORS.muted};">${footer}</p>`,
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
			`<p style="margin: 20px 0 0; font-size: 14px; line-height: 21px; color: ${BRAND_COLORS.muted}; overflow-wrap: break-word; word-break: normal;">${formatLinkHelpHtml(help, loginUrl)}</p>`
		].join('\n'),
		brandName,
		logo
	);

	return { subject, text, html };
}

function progressSubjectAndHeading(
	project: string,
	digest: ProgressDigest
): { subject: string; heading: string } {
	switch (digest.headline) {
		case 'project_finished':
			return {
				subject: m.email_progress_subject_project_finished({ project }),
				heading: m.email_progress_heading_project_finished({ project })
			};
		case 'project_reopened':
			return {
				subject: m.email_progress_subject_project_reopened({ project }),
				heading: m.email_progress_heading_project_reopened({ project })
			};
		case 'stages_finished': {
			if (digest.finishedStages.length === 1) {
				const stage = digest.finishedStages[0]?.name ?? '';
				return {
					subject: m.email_progress_subject_stage_finished({ project, stage }),
					heading: m.email_progress_heading_stage_finished({ stage })
				};
			}
			const count = formatCount(digest.finishedStages.length);
			return {
				subject: m.email_progress_subject_stages_finished({ project, count }),
				heading: m.email_progress_heading_stages_finished({ count })
			};
		}
		case 'parts_finished': {
			if (digest.finishedParts.length === 1) {
				const part = digest.finishedParts[0]?.title ?? '';
				return {
					subject: m.email_progress_subject_part_finished({ project, part }),
					heading: m.email_progress_heading_part_finished({ part })
				};
			}
			const count = formatCount(digest.finishedParts.length);
			return {
				subject: m.email_progress_subject_parts_finished({ project, count }),
				heading: m.email_progress_heading_parts_finished({ count })
			};
		}
		case 'dates_moved': {
			if (digest.movedDates.length === 1) {
				const stage = digest.movedDates[0]?.stage ?? '';
				return {
					subject: m.email_progress_subject_date_moved({ project, stage }),
					heading: m.email_progress_heading_date_moved({ stage })
				};
			}
			const count = formatCount(digest.movedDates.length);
			return {
				subject: m.email_progress_subject_dates_moved({ project, count }),
				heading: m.email_progress_heading_dates_moved({ count })
			};
		}
		case 'percent_dropped': {
			const after = formatCount(digest.progress.after ?? 0);
			const before = digest.progress.before !== null ? formatCount(digest.progress.before) : null;
			return {
				subject: m.email_progress_subject_percent_dropped({ project, after }),
				heading:
					before !== null
						? m.email_progress_heading_percent_dropped({ before, after })
						: m.email_progress_heading_percent_dropped_no_before({ after })
			};
		}
	}
}

function renderPartHtml(part: PartRef): string {
	const title = escapeHtml(part.title);
	if (!part.technical) return title;
	return `${title} <span style="color: ${BRAND_COLORS.muted};">${escapeHtml(m.email_progress_technical_tag())}</span>`;
}

function renderPartText(part: PartRef): string {
	return part.technical ? `${part.title} ${m.email_progress_technical_tag()}` : part.title;
}

function renderProgressBarHtml(percent: number): string {
	const clamped = Math.max(0, Math.min(100, Math.floor(percent)));
	let cells: string;
	if (clamped <= 0) {
		cells = `<td width="100%" height="10" bgcolor="${BRAND_COLORS.paper}" style="font-size: 0; line-height: 0;">&nbsp;</td>`;
	} else if (clamped >= 100) {
		cells = `<td width="100%" height="10" bgcolor="${BRAND_COLORS.progress}" style="font-size: 0; line-height: 0;">&nbsp;</td>`;
	} else {
		cells = `<td width="${clamped}%" height="10" bgcolor="${BRAND_COLORS.progress}" style="font-size: 0; line-height: 0;">&nbsp;</td><td height="10" bgcolor="${BRAND_COLORS.paper}" style="font-size: 0; line-height: 0;">&nbsp;</td>`;
	}
	return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border: 1.5px solid ${BRAND_COLORS.ink}; border-radius: 99px;"><tr>${cells}</tr></table>`;
}

/**
 * Correo diario de avance (spec 013, contracts/correo.md, maquetas/correo-*.html).
 * HTML con tablas y texto plano con el mismo contenido; incluye cabeceras RFC 8058.
 */
export function progressEmail({
	project,
	client,
	reportUrl,
	unsubscribeUrl,
	oneClickUnsubscribeUrl,
	preferencesUrl,
	digest,
	comparedDay,
	baselineDay,
	brandName = DEFAULT_BRAND_NAME,
	logo
}: ProgressEmailInput): ProgressEmailContent {
	const refDate = new Date(`${comparedDay}T12:00:00Z`);
	const { subject, heading } = progressSubjectAndHeading(project, digest);
	const kicker = m.email_progress_kicker({ project, client });
	const dayLine = m.email_progress_day({ day: formatWeekdayCalendarDate(comparedDay, refDate) });

	const htmlParts: string[] = [
		`<p style="margin: 0 0 6px; font-size: 14px; color: ${BRAND_COLORS.muted};">${escapeHtml(kicker)}</p>`,
		`<h1 style="margin: 0 0 6px; font-size: 22px; line-height: 30px;">${escapeHtml(heading)}</h1>`,
		`<p style="margin: 0 0 20px; font-size: 15px; color: ${BRAND_COLORS.muted};">${escapeHtml(dayLine)}</p>`
	];
	const textParts: string[] = [brandName, '', kicker, heading, dayLine, ''];

	// 4. Avance (porcentaje + barra + conteo, o "Sin tareas planeadas todavía").
	const { before, after, done, total } = digest.progress;
	const tasksCountLabel = m.email_progress_tasks_count({
		done: formatCount(done),
		total: formatCount(total),
		totalCount: total
	});
	if (after !== null) {
		const percentLabel = m.email_progress_percent({ percent: formatCount(after) });
		const showBefore = before !== null && before !== after;
		const beforeLabel = showBefore
			? m.email_progress_before({ before: formatCount(before) })
			: null;
		htmlParts.push(
			`<p style="margin: 0 0 6px; font-size: 36px; line-height: 44px; font-weight: 700;">${escapeHtml(percentLabel)}${
				beforeLabel
					? ` <span style="color: ${BRAND_COLORS.muted}; font-size: 15px; font-weight: 400;">${escapeHtml(beforeLabel)}</span>`
					: ''
			}</p>`,
			renderProgressBarHtml(after),
			`<p style="margin: 8px 0 24px; font-size: 15px; color: ${BRAND_COLORS.muted};">${escapeHtml(tasksCountLabel)}</p>`
		);
		textParts.push(
			beforeLabel ? `${percentLabel} (${beforeLabel})` : percentLabel,
			tasksCountLabel,
			''
		);
	} else {
		const noTasks = m.email_progress_no_tasks();
		htmlParts.push(
			`<p style="margin: 0 0 24px; font-size: 15px; color: ${BRAND_COLORS.muted};">${escapeHtml(noTasks)}</p>`
		);
		textParts.push(noTasks, '');
	}

	// 5. Qué terminó (si hay).
	const hasFinishedSection =
		digest.headline === 'project_finished' ||
		digest.finishedStages.length > 0 ||
		digest.finishedParts.length > 0;
	if (hasFinishedSection) {
		const finishedHeading = m.email_progress_finished_heading();
		htmlParts.push(
			`<h2 style="margin: 0 0 8px; font-size: 16px; line-height: 24px; font-weight: 700;">${escapeHtml(finishedHeading)}</h2>`
		);
		textParts.push(finishedHeading);

		if (digest.headline === 'project_finished') {
			const closedDate = digest.closedAt
				? formatShortDate(new Date(digest.closedAt), refDate)
				: null;
			const closedLine = closedDate
				? m.email_progress_closed_with_date({ date: closedDate, tasks: tasksCountLabel })
				: m.email_progress_closed_no_date({ tasks: tasksCountLabel });
			htmlParts.push(`<p style="margin: 0 0 8px;">${escapeHtml(closedLine)}</p>`);
			textParts.push(closedLine);
		}

		for (const stage of digest.finishedStages) {
			const stageLabel = m.email_progress_stage_label({ stage: stage.name });
			const partsHtml = stage.parts.map(renderPartHtml).join('<br>');
			htmlParts.push(
				`<p style="margin: 0 0 8px;"><b>${escapeHtml(stageLabel)}</b>${partsHtml ? `<br>${partsHtml}` : ''}</p>`
			);
			textParts.push(stageLabel);
			for (const part of stage.parts) {
				textParts.push(`- ${renderPartText(part)}`);
			}
		}

		for (const part of digest.finishedParts) {
			htmlParts.push(`<p style="margin: 0 0 8px;">${renderPartHtml(part)}</p>`);
			textParts.push(`- ${renderPartText(part)}`);
		}
		textParts.push('');
	}

	// 6. Qué cambió (si hay), al mismo tamaño de letra (16px, FR-006).
	const dropped = before !== null && after !== null && after < before;
	const roseWithRemovals =
		before !== null &&
		after !== null &&
		after > before &&
		(digest.tasksRemoved > 0 || digest.removedParts.length > 0);
	const changeLines: string[] = [];

	if (dropped) {
		const dropLine = m.email_progress_drop({
			before: formatCount(before),
			after: formatCount(after)
		});
		const addedLine =
			digest.tasksAdded > 0
				? m.email_progress_tasks_added({
						count: digest.tasksAdded,
						countText: formatCount(digest.tasksAdded)
					})
				: null;

		if (digest.headline === 'percent_dropped') {
			changeLines.push(addedLine ?? dropLine);
		} else {
			changeLines.push(addedLine ? `${dropLine} ${addedLine}` : dropLine);
		}

		// T2-1 y contracts/correo.md: solo afirmar que no se deshizo trabajo si hubo tareas
		// nuevas, hubo tareas hechas, ninguna parte se reabrió y ninguna perdió hechas.
		if (
			digest.tasksAdded > 0 &&
			digest.tasksDone > 0 &&
			digest.reopenedParts.length === 0 &&
			digest.tasksUndone === 0
		) {
			changeLines.push(m.email_progress_drop_reason());
		}
	} else if (roseWithRemovals) {
		changeLines.push(m.email_progress_rise_removed());
	}

	if (digest.tasksUndone > 0) {
		changeLines.push(
			m.email_progress_tasks_undone({
				count: digest.tasksUndone,
				countText: formatCount(digest.tasksUndone)
			})
		);
	}

	for (const moved of digest.movedDates) {
		const fromDate = formatShortCalendarDate(moved.from, refDate);
		if (moved.to !== null) {
			const toDate = formatShortCalendarDate(moved.to, refDate);
			changeLines.push(
				m.email_progress_date_moved({ stage: moved.stage, from: fromDate, to: toDate })
			);
		} else {
			changeLines.push(m.email_progress_date_removed({ stage: moved.stage, from: fromDate }));
		}
	}

	for (const reopened of digest.reopenedParts) {
		if (reopened.added > 0) {
			changeLines.push(
				m.email_progress_reopened_added({
					part: reopened.title,
					count: reopened.added,
					countText: formatCount(reopened.added)
				})
			);
		} else {
			changeLines.push(m.email_progress_reopened({ part: reopened.title }));
		}
	}

	for (const removed of digest.removedParts) {
		if (removed.total > 0) {
			changeLines.push(
				m.email_progress_removed_part({
					part: removed.title,
					count: removed.total,
					countText: formatCount(removed.total)
				})
			);
		} else {
			changeLines.push(m.email_progress_removed_part_no_tasks({ part: removed.title }));
		}
	}

	if (digest.headline === 'project_reopened') {
		changeLines.push(m.email_progress_project_reopened());
	}

	if (changeLines.length > 0) {
		if (hasFinishedSection) {
			htmlParts.push('<div style="height: 12px;"></div>');
		}
		const changedHeading = m.email_progress_changed_heading();
		htmlParts.push(
			`<h2 style="margin: 0 0 8px; font-size: 16px; line-height: 24px; font-weight: 700;">${escapeHtml(changedHeading)}</h2>`
		);
		textParts.push(changedHeading);
		for (const line of changeLines) {
			htmlParts.push(`<p style="margin: 0 0 8px;">${escapeHtml(line)}</p>`);
			textParts.push(line);
		}
		textParts.push('');
	}

	// 7. Tareas terminadas desde la línea base.
	if (digest.tasksDone > 0) {
		const doneLine = baselineDay
			? m.email_progress_tasks_done_since({
					count: digest.tasksDone,
					countText: formatCount(digest.tasksDone),
					date: formatShortCalendarDate(baselineDay, refDate)
				})
			: m.email_progress_tasks_done({
					count: digest.tasksDone,
					countText: formatCount(digest.tasksDone)
				});
		htmlParts.push(`<p style="margin: 12px 0 24px;">${escapeHtml(doneLine)}</p>`);
		textParts.push(doneLine, '');
	}

	// 8. Botón "Ver el reporte" y enlace en texto (nunca inicia sesión).
	const buttonLabel = m.email_progress_button();
	const linkHelp = m.email_progress_link_help({ url: reportUrl });
	htmlParts.push(
		'<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top: 8px;"><tr>',
		`<td bgcolor="${BRAND_COLORS.accent}" style="border-radius: 99px; padding: 12px 24px;">`,
		`<a href="${escapeHtml(reportUrl)}" style="color: #ffffff; font-weight: 600; text-decoration: none;">${escapeHtml(buttonLabel)}</a>`,
		'</td>',
		'</tr></table>',
		`<p style="margin: 20px 0 0; font-size: 14px; line-height: 21px; color: ${BRAND_COLORS.muted}; overflow-wrap: break-word; word-break: normal;">${formatLinkHelpHtml(linkHelp, reportUrl)}</p>`
	);
	textParts.push(`${buttonLabel}: ${reportUrl}`, '');

	// 9. Pie propio del correo de avance.
	const footerNote = m.email_progress_footer({ project, portal: brandName });
	const unsubLabel = m.email_progress_unsubscribe();
	const prefsLabel = m.email_progress_preferences();
	const footerHtml = `${escapeHtml(footerNote)}<br><a href="${escapeHtml(unsubscribeUrl)}" style="color: ${BRAND_COLORS.muted};">${escapeHtml(unsubLabel)}</a> · <a href="${escapeHtml(preferencesUrl)}" style="color: ${BRAND_COLORS.muted};">${escapeHtml(prefsLabel)}</a>`;
	textParts.push(
		footerNote,
		`${unsubLabel}: ${unsubscribeUrl}`,
		`${prefsLabel}: ${preferencesUrl}`
	);

	const html = layout(subject, htmlParts.join('\n'), brandName, logo, footerHtml);
	const text = textParts.join('\n');
	const headers: Record<string, string> = {
		'List-Unsubscribe': `<${oneClickUnsubscribeUrl}>`,
		'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
	};

	return { subject, text, html, headers };
}
