// Textos y destinos de los avisos (spec 012, contracts/avisos.md). Compartido entre Inicio y Resumen.
import { calendarDay, calendarDaysSince, formatCount } from '#lib/format.js';
import { m } from '#lib/paraglide/messages.js';
import type { Notice, NoticeKind } from '#lib/server/admin/attention.js';

export type NoticeDestination = 'repo' | 'people';

export interface NoticeCopy {
	title: string;
	detail: string;
	actionLabel: string;
	destination: NoticeDestination;
}

/** Etiqueta corta de un aviso (título en Resumen y enlace en Inicio). */
export function noticeTitle(kind: NoticeKind): string {
	switch (kind) {
		case 'no_access':
			return m.admin_notice_no_access_title();
		case 'read_failed':
			return m.admin_notice_read_failed_title();
		case 'no_source':
			return m.admin_notice_no_source_title();
		case 'no_progress':
			return m.admin_notice_no_progress_title();
		case 'no_people':
			return m.admin_notice_no_people_title();
		case 'not_entered':
			return m.admin_notice_not_entered_title();
	}
}

/** A qué pestaña del proyecto lleva cada aviso (contracts/avisos.md). */
export function noticeDestination(kind: NoticeKind): NoticeDestination {
	return kind === 'no_people' || kind === 'not_entered' ? 'people' : 'repo';
}

/** Textos completos de un aviso para la pestaña Resumen. */
export function noticeCopy(
	notice: Notice,
	options: { hasProgress: boolean; unverifiedClients: number; now: Date }
): NoticeCopy {
	const title = noticeTitle(notice.kind);
	const destination = noticeDestination(notice.kind);
	switch (notice.kind) {
		case 'no_access':
			return {
				title,
				detail: m.admin_notice_no_access_detail(),
				actionLabel: m.admin_notice_no_access_action(),
				destination
			};
		case 'read_failed':
			return {
				title,
				detail: m.admin_notice_read_failed_detail(),
				actionLabel: m.admin_notice_read_failed_action(),
				destination
			};
		case 'no_source':
			return {
				title,
				detail: options.hasProgress
					? m.admin_notice_no_source_detail_with_progress()
					: m.admin_notice_no_source_detail(),
				actionLabel: m.admin_notice_no_source_action(),
				destination
			};
		case 'no_progress':
			return {
				title,
				detail: m.admin_notice_no_progress_detail(),
				actionLabel: m.admin_notice_no_progress_action(),
				destination
			};
		case 'no_people':
			return {
				title,
				detail: m.admin_notice_no_people_detail(),
				actionLabel: m.admin_notice_no_people_action(),
				destination
			};
		case 'not_entered': {
			const days = formatCount(calendarDaysSince(calendarDay(notice.since), options.now));
			const single = options.unverifiedClients === 1;
			return {
				title,
				detail: single
					? m.admin_notice_not_entered_detail_one({ days })
					: m.admin_notice_not_entered_detail_many({ days }),
				actionLabel: m.admin_notice_not_entered_action_many(),
				destination
			};
		}
	}
}

/** Ruta relativa de la pestaña destino dentro de `/admin/proyectos/{slug}`. */
export function noticeHref(projectBaseHref: string, kind: NoticeKind): string {
	return noticeDestination(kind) === 'people'
		? `${projectBaseHref}/personas`
		: `${projectBaseHref}/repositorio`;
}
