/**
 * `true` si el error es un choque con una restricción `UNIQUE` de D1. Drizzle envuelve el error de la
 * base, así que se mira el mensaje y el de su causa. Con `column` (`tabla.columna`), solo ese choque.
 */
export function isUniqueViolation(error: unknown, column?: string): boolean {
	if (!(error instanceof Error)) return false;
	const cause = error.cause instanceof Error ? error.cause.message : '';
	const text = `${error.message} ${cause}`;
	return /UNIQUE constraint failed/i.test(text) && (!column || text.includes(column));
}
