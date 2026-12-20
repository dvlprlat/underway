// Une ids para `aria-describedby` en el orden recibido (ayuda y luego error, R4).
export function describedBy(...ids: (string | false | null | undefined)[]): string | undefined {
	const present = ids.filter((id): id is string => typeof id === 'string' && id.trim().length > 0);
	return present.length > 0 ? present.join(' ') : undefined;
}
