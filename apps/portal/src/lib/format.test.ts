// Números y fechas como se leen en México (decisiones T52 y T55, contracts/project-view.md).
import { afterEach, describe, expect, it } from 'vitest';
import {
	calendarDay,
	calendarDaysSince,
	formatAxisDate,
	formatCalendarDate,
	formatCount,
	formatDate,
	formatMonthYear,
	formatShortCalendarDate,
	formatShortDate,
	formatTime,
	formatWeekdayCalendarDate,
	formatWhen
} from './format.js';
import { withLocale } from '#lib/i18n/locale.js';

describe('formatCount', () => {
	it('separa los miles con coma', () => {
		expect(formatCount(10000)).toBe('10,000');
		expect(formatCount(1234567)).toBe('1,234,567');
	});

	it('no toca los números menores que mil', () => {
		expect(formatCount(999)).toBe('999');
		expect(formatCount(0)).toBe('0');
	});
});

describe('formatCalendarDate', () => {
	const originalTz = process.env.TZ;
	afterEach(() => {
		if (originalTz === undefined) delete process.env.TZ;
		else process.env.TZ = originalTz;
	});

	it('escribe la fecha en español', () => {
		expect(formatCalendarDate('2026-12-20')).toBe('20 de diciembre de 2026');
	});

	it.each([
		['America/Los_Angeles', 19],
		['Asia/Tokyo', 20]
	])('no se corre de día con la máquina en %s', (zone, localDay) => {
		process.env.TZ = zone;
		// La zona sí cambió: sin esto la prueba no demostraría nada.
		expect(new Date('2026-12-20T00:00:00Z').getDate()).toBe(localDay);
		expect(formatCalendarDate('2026-12-20')).toBe('20 de diciembre de 2026');
		expect(formatCalendarDate('2027-01-01')).toBe('1 de enero de 2027');
	});
});

describe('calendarDaysSince (T73, FR-002)', () => {
	const originalTz = process.env.TZ;
	afterEach(() => {
		if (originalTz === undefined) delete process.env.TZ;
		else process.env.TZ = originalTz;
	});

	// Las horas llevan el desfase de México (UTC−6).
	it.each([
		['hace doce días', '2026-11-28', '2026-12-10T10:00:00-06:00', 12],
		['ayer, visto poco después de medianoche', '2026-12-09', '2026-12-10T00:30:00-06:00', 1],
		['hoy, casi a medianoche', '2026-12-10', '2026-12-10T23:59:00-06:00', 0],
		['una fecha futura', '2026-12-12', '2026-12-10T12:00:00-06:00', 0],
		['en UTC ya es mañana, en México no', '2026-12-09', '2026-12-10T05:00:00Z', 0],
		['de un año a otro', '2025-12-31', '2026-01-01T12:00:00-06:00', 1],
		['muchos días', '1999-07-26', '2026-12-11T12:00:00-06:00', 10000]
	])('%s', (_caso, since, now, days) => {
		expect(calendarDaysSince(since, new Date(now))).toBe(days);
	});

	it.each(['America/Los_Angeles', 'Asia/Tokyo'])(
		'no depende de la zona de la máquina (%s)',
		(zone) => {
			process.env.TZ = zone;
			expect(calendarDaysSince('2026-11-28', new Date('2026-12-10T10:00:00-06:00'))).toBe(12);
		}
	);
});

describe('formatDate y formatTime (hora del centro de México)', () => {
	const at = new Date('2026-12-09T20:05:00Z');

	it('da la fecha y la hora de 24 horas', () => {
		expect(formatDate(at)).toBe('9 de diciembre de 2026');
		expect(formatTime(at)).toBe('14:05');
	});

	it('un instante pasada la medianoche UTC sigue siendo el día anterior en México', () => {
		const late = new Date('2026-12-10T03:30:00Z');
		expect(formatDate(late)).toBe('9 de diciembre de 2026');
		expect(formatTime(late)).toBe('21:30');
	});

	it('la medianoche de México se escribe 00:00, no 24:00', () => {
		const midnight = new Date('2026-12-10T06:00:00Z');
		expect(formatDate(midnight)).toBe('10 de diciembre de 2026');
		expect(formatTime(midnight)).toBe('00:00');
	});
});

describe('calendarDay (hora del centro de México)', () => {
	it('devuelve AAAA-MM-DD respetando la medianoche de México', () => {
		expect(calendarDay(new Date('2026-12-10T05:59:59Z'))).toBe('2026-12-09');
		expect(calendarDay(new Date('2026-12-10T06:00:00Z'))).toBe('2026-12-10');
		expect(calendarDay(new Date('2027-01-01T03:00:00Z'))).toBe('2026-12-31');
	});
});

describe('formatShortCalendarDate, formatShortDate, formatMonthYear y formatAxisDate', () => {
	const now = new Date('2026-12-19T18:00:00Z');

	it('omite el año si está a 6 meses o menos (incluso en el año siguiente)', () => {
		expect(formatShortCalendarDate('2026-12-20', now)).toBe('20 de diciembre');
		expect(formatShortCalendarDate('2027-01-15', now)).toBe('15 de enero');
		expect(formatShortCalendarDate('2026-11-28', now)).toBe('28 de noviembre');
		expect(formatShortCalendarDate('2027-06-19', now)).toBe('19 de junio');
		expect(formatShortDate(new Date('2026-12-19T22:20:00Z'), now)).toBe('19 de diciembre');
	});

	it('incluye el año cuando pasa de 6 meses antes o después', () => {
		expect(formatShortCalendarDate('2026-05-01', now)).toBe('1 de mayo de 2026');
		expect(formatShortCalendarDate('2027-08-15', now)).toBe('15 de agosto de 2027');
	});

	it('formatea mes con año en zona de México', () => {
		expect(formatMonthYear(new Date('2026-06-24T18:00:00Z'))).toBe('junio de 2026');
		expect(formatMonthYear(new Date('2026-07-01T03:00:00Z'))).toBe('junio de 2026');
		expect(formatMonthYear(new Date('2026-09-29T18:00:00Z'))).toBe('septiembre de 2026');
	});

	it('formatea etiquetas cortas del eje de la gráfica', () => {
		expect(formatAxisDate('2026-09-21')).toBe('21 sep');
		expect(formatAxisDate('2026-10-05')).toBe('5 oct');
		expect(formatAxisDate('2026-12-14')).toBe('14 dic');
	});
});

describe('formatWhen (spec 012, contracts/avisos.md)', () => {
	// Mediodía del 19 de diciembre en México (UTC−6).
	const now = new Date('2026-12-19T12:00:00-06:00');

	it.each([
		['hoy', '2026-12-19T09:05:00-06:00', 'Hoy, 09:05'],
		['hoy, justo a la medianoche de México', '2026-12-19T00:00:00-06:00', 'Hoy, 00:00'],
		['un minuto antes de la medianoche de México', '2026-12-18T23:59:00-06:00', 'Ayer, 23:59'],
		['hace 1 día', '2026-12-18T18:40:00-06:00', 'Ayer, 18:40'],
		['hace 2 días', '2026-12-17T18:40:00-06:00', 'Hace 2 días'],
		['hace 6 días', '2026-12-13T00:01:00-06:00', 'Hace 6 días'],
		['hace 7 días, la fecha corta', '2026-12-12T23:59:00-06:00', '12 de diciembre'],
		['de hace más de seis meses, con año', '2026-05-01T12:00:00-06:00', '1 de mayo de 2026'],
		['una fecha futura', '2026-12-20T08:00:00-06:00', 'Hoy, 08:00']
	])('%s', (_case, at, text) => {
		expect(formatWhen(new Date(at), now)).toBe(text);
	});

	it('los días son de México aunque en UTC ya sea otro', () => {
		// 19 de diciembre a las 22:00 en México; en UTC ya es 20.
		const at = new Date('2026-12-20T04:00:00Z');
		expect(formatWhen(at, new Date('2026-12-20T05:30:00Z'))).toBe('Hoy, 22:00');
		expect(formatWhen(at, new Date('2026-12-20T06:00:00Z'))).toBe('Ayer, 22:00');
	});

	it('sin fecha dice "Nunca"', () => {
		expect(formatWhen(null, now)).toBe('Nunca');
	});
});

// Spec 014, contracts/formatos.md: cada fila de la tabla, en los dos idiomas. Las del español repiten lo
// de arriba con `withLocale('es')` para que la tabla quede completa en un solo lugar.
describe.each([
	{
		locale: 'es' as const,
		count: '10,000',
		calendarDate: '20 de diciembre de 2026',
		date: '9 de diciembre de 2026',
		time: '14:05',
		eveningTime: '16:20',
		shortNear: '20 de diciembre',
		shortFar: '15 de agosto de 2027',
		weekdayNear: 'martes 15 de diciembre',
		weekdayFar: 'domingo 15 de agosto de 2027',
		monthYear: 'junio de 2026',
		axis: '21 sep'
	},
	{
		locale: 'en' as const,
		count: '10,000',
		calendarDate: 'December 20, 2026',
		date: 'December 9, 2026',
		time: '2:05 PM',
		eveningTime: '4:20 PM',
		shortNear: 'December 20',
		shortFar: 'August 15, 2027',
		weekdayNear: 'Tuesday, December 15',
		weekdayFar: 'Sunday, August 15, 2027',
		monthYear: 'June 2026',
		axis: 'Sep 21'
	}
])('formatos en $locale (contracts/formatos.md)', (row) => {
	const now = new Date('2026-12-19T18:00:00Z');
	const at = new Date('2026-12-09T20:05:00Z');

	it('formatCount, formatCalendarDate y formatDate', () => {
		withLocale(row.locale, () => {
			expect(formatCount(10000)).toBe(row.count);
			expect(formatCalendarDate('2026-12-20')).toBe(row.calendarDate);
			expect(formatDate(at)).toBe(row.date);
		});
	});

	it('formatTime: 24 horas en español, 12 horas con AM/PM en inglés', () => {
		withLocale(row.locale, () => {
			expect(formatTime(at)).toBe(row.time);
			expect(formatTime(new Date('2026-12-09T22:20:00Z'))).toBe(row.eveningTime);
		});
	});

	it('formatShortCalendarDate: sin año a 6 meses o menos y con año si está más lejos', () => {
		withLocale(row.locale, () => {
			expect(formatShortCalendarDate('2026-12-20', now)).toBe(row.shortNear);
			expect(formatShortCalendarDate('2027-08-15', now)).toBe(row.shortFar);
		});
	});

	it('formatWeekdayCalendarDate: sin coma en español y con coma en inglés', () => {
		withLocale(row.locale, () => {
			expect(formatWeekdayCalendarDate('2026-12-15')).toBe(row.weekdayNear);
			expect(formatWeekdayCalendarDate('2026-12-15', now)).toBe(row.weekdayNear);
			expect(formatWeekdayCalendarDate('2027-08-15', now)).toBe(row.weekdayFar);
		});
	});

	it('formatMonthYear y formatAxisDate', () => {
		withLocale(row.locale, () => {
			expect(formatMonthYear(new Date('2026-06-24T18:00:00Z'))).toBe(row.monthYear);
			expect(formatAxisDate('2026-09-21')).toBe(row.axis);
		});
	});

	it('ninguna fecha se escribe solo con números', () => {
		withLocale(row.locale, () => {
			for (const text of [
				formatCalendarDate('2026-12-20'),
				formatDate(at),
				formatShortCalendarDate('2027-08-15', now),
				formatWeekdayCalendarDate('2026-12-15', now),
				formatMonthYear(at)
			]) {
				expect(text).toMatch(/\p{L}{3,}/u);
			}
		});
	});
});

describe('formatWhen en inglés (contracts/formatos.md)', () => {
	const now = new Date('2026-12-19T12:00:00-06:00');

	it.each([
		['hoy', '2026-12-19T16:20:00-06:00', 'Today, 4:20 PM'],
		['ayer', '2026-12-18T18:40:00-06:00', 'Yesterday, 6:40 PM'],
		['hace 3 días', '2026-12-16T09:00:00-06:00', '3 days ago'],
		['medianoche', '2026-12-19T00:00:00-06:00', 'Today, 12:00 AM']
	])('%s', (_case, at, text) => {
		expect(withLocale('en', () => formatWhen(new Date(at), now))).toBe(text);
	});

	it('sin fecha dice "Never"', () => {
		expect(withLocale('en', () => formatWhen(null, now))).toBe('Never');
	});

	it('la hora que lleva "hoy" y "ayer" es de 12 horas', () => {
		withLocale('en', () => {
			expect(formatTime(new Date('2026-12-19T16:20:00-06:00'))).toBe('4:20 PM');
			expect(formatTime(new Date('2026-12-18T18:40:00-06:00'))).toBe('6:40 PM');
			expect(formatTime(new Date('2026-12-19T00:00:00-06:00'))).toBe('12:00 AM');
		});
	});

	it('de 7 días en adelante, la fecha corta en inglés', () => {
		withLocale('en', () => {
			expect(formatWhen(new Date('2026-12-12T23:59:00-06:00'), now)).toBe('December 12');
			expect(formatWhen(new Date('2026-05-01T12:00:00-06:00'), now)).toBe('May 1, 2026');
		});
	});
});
