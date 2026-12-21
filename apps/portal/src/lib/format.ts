// Números, fechas y horas como se leen en México (decisiones T52 y T55). Paraglide pone las frases
// y los plurales; los valores llegan a los mensajes ya formateados desde aquí, porque con el idioma
// `es` a secas saldría "10.000" y "… a las 14:05".
//
// La zona horaria es fija, así el servidor y el navegador escriben lo mismo. Eso importa en las
// páginas que se hidratan (sin saltos al hidratar); `/p/[slug]` ya no se hidrata (T76).
import { calendarDay, TIME_ZONE } from '#lib/calendar.js';
import { m } from '#lib/paraglide/messages.js';
import { getLocale } from '#lib/paraglide/runtime.js';

export { calendarDay };

/** Idioma de Paraglide → región de `Intl`. Al agregar un idioma, TypeScript pide su región. */
const INTL_REGION: Record<ReturnType<typeof getLocale>, string> = { es: 'es-MX' };

const region = () => INTL_REGION[getLocale()];

function longDate(at: Date, timeZone: string): string {
	return new Intl.DateTimeFormat(region(), { dateStyle: 'long', timeZone }).format(at);
}

/** `10000` → "10,000". */
export function formatCount(n: number): string {
	return new Intl.NumberFormat(region()).format(n);
}

/**
 * Fecha de calendario `AAAA-MM-DD` (la `fecha_estimada` de una etapa) → "20 de diciembre de 2026".
 * No es un instante: se lee y se escribe en UTC para que ninguna zona la corra de día.
 */
export function formatCalendarDate(isoDate: string): string {
	return longDate(new Date(`${isoDate}T00:00:00Z`), 'UTC');
}

/**
 * Días de calendario desde una fecha `AAAA-MM-DD` hasta el día que es en México en `now`: lo de ayer
 * en la noche ya tiene un día hoy temprano. Una fecha futura cuenta como 0.
 */
export function calendarDaysSince(isoDate: string, now: Date): number {
	const today = calendarDay(now);
	// Dos medianoches UTC: la resta siempre da días enteros.
	const elapsed = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${isoDate}T00:00:00Z`);
	return Math.max(0, elapsed / 86_400_000);
}

/** Día de un instante en la hora del centro de México → "9 de diciembre de 2026". */
export function formatDate(at: Date): string {
	return longDate(at, TIME_ZONE);
}

/** Hora de un instante en la hora del centro de México, de 24 horas → "14:05". */
export function formatTime(at: Date): string {
	return new Intl.DateTimeFormat(region(), {
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
		timeZone: TIME_ZONE
	}).format(at);
}

/** Seis meses en milisegundos (~183 días), umbral para omitir el año en fechas cortas (contracts/paginas.md). */
const SIX_MONTHS_MS = 183 * 86_400_000;

function withinSixMonths(isoDay: string, now: Date): boolean {
	const diff = Math.abs(
		Date.parse(`${isoDay}T00:00:00Z`) - Date.parse(`${calendarDay(now)}T00:00:00Z`)
	);
	return diff <= SIX_MONTHS_MS;
}

/**
 * Fecha de calendario `AAAA-MM-DD` corta: omite el año si está a 6 meses o menos de `now`
 * ("20 de diciembre", "15 de enero"); si está más lejos, incluye el año ("15 de agosto de 2027").
 */
export function formatShortCalendarDate(isoDate: string, now: Date): string {
	const at = new Date(`${isoDate}T00:00:00Z`);
	if (withinSixMonths(isoDate, now)) {
		return new Intl.DateTimeFormat(region(), {
			day: 'numeric',
			month: 'long',
			timeZone: 'UTC'
		}).format(at);
	}
	return longDate(at, 'UTC');
}

/** Día de un instante en hora de México, corto (sin año si está a 6 meses o menos de `now`). */
export function formatShortDate(at: Date, now: Date): string {
	return formatShortCalendarDate(calendarDay(at), now);
}

/**
 * Día de calendario `AAAA-MM-DD` con día de la semana en español de México, sin coma:
 * "martes 15 de diciembre" (o con año si está a más de 6 meses de `reference`).
 */
export function formatWeekdayCalendarDate(isoDate: string, reference?: Date): string {
	const at = new Date(`${isoDate}T00:00:00Z`);
	const weekday = new Intl.DateTimeFormat(region(), {
		weekday: 'long',
		timeZone: 'UTC'
	}).format(at);
	const dayMonth = reference
		? formatShortCalendarDate(isoDate, reference)
		: new Intl.DateTimeFormat(region(), {
				day: 'numeric',
				month: 'long',
				timeZone: 'UTC'
			}).format(at);
	return `${weekday} ${dayMonth}`;
}

/**
 * Cuándo pasó algo, en palabras (spec 012, contracts/avisos.md): "Hoy, 16:20", "Ayer, 18:40",
 * "Hace N días" (de 2 a 6), la fecha corta después y "Nunca" si no hay fecha. Los días son de
 * calendario en la hora del centro de México; una fecha futura cuenta como hoy.
 */
export function formatWhen(at: Date | null, now: Date): string {
	if (!at) return m.admin_when_never();
	const days = calendarDaysSince(calendarDay(at), now);
	if (days === 0) return m.admin_when_today({ time: formatTime(at) });
	if (days === 1) return m.admin_when_yesterday({ time: formatTime(at) });
	if (days <= 6) return m.admin_when_days({ days: formatCount(days) });
	return formatShortDate(at, now);
}

/** Mes con año de un instante en hora de México → "junio de 2026". */
export function formatMonthYear(at: Date): string {
	return new Intl.DateTimeFormat(region(), {
		month: 'long',
		year: 'numeric',
		timeZone: TIME_ZONE
	}).format(at);
}

/** Etiqueta compacta para el eje de la gráfica → "21 sep", "5 oct", "14 dic". */
export function formatAxisDate(isoDate: string): string {
	const at = new Date(`${isoDate}T00:00:00Z`);
	const day = new Intl.DateTimeFormat(region(), { day: 'numeric', timeZone: 'UTC' }).format(at);
	const month = new Intl.DateTimeFormat(region(), { month: 'short', timeZone: 'UTC' })
		.format(at)
		.replace(/\.$/, '');
	return `${day} ${month}`;
}
