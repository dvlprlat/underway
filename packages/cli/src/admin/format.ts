// Formato de fechas y etiquetas en español para la salida de `underway admin` (contracts/cli-admin.md).
import type { ProjectStatusValue } from '@avances/core';

const MEXICO_TZ = 'America/Mexico_City';

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
	timeZone: MEXICO_TZ,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23'
});

/**
 * Formatea una fecha ISO 8601 a `YYYY-MM-DD HH:mm` en `America/Mexico_City`.
 * Si es `null`, devuelve `"nunca"`.
 */
export function formatDateTime(iso: string | null): string {
	if (iso === null) return 'nunca';
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return iso;
	const parts = dateFormatter.formatToParts(date);
	const get = (type: Intl.DateTimeFormatPartTypes) =>
		parts.find((p) => p.type === type)?.value ?? '';
	return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

export function formatProjectStatus(status: ProjectStatusValue): string {
	return status === 'finished' ? 'terminado' : 'activo';
}
