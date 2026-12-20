// Día de calendario en México, sin mensajes ni Paraglide: lo importan también los scripts de `e2e/`,
// que corren con Node y no pueden cargar los módulos virtuales que genera Vite.

/** Zona de las fechas que dependen de un instante: ahí están Astel y sus clientes (T52). */
export const TIME_ZONE = 'America/Mexico_City';

/** Día de calendario `AAAA-MM-DD` de un instante en la hora del centro de México (T52, T154). */
export function calendarDay(at: Date): string {
	// `en-CA` escribe `AAAA-MM-DD`; solo sirve para calcular o guardar, no se muestra.
	return new Intl.DateTimeFormat('en-CA', {
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		timeZone: TIME_ZONE
	}).format(at);
}
