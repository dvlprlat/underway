// Dirección de un proyecto a partir de su nombre (spec 012, contracts/direccion.md, T172). Todo
// resultado cumple `projectSlugSchema`, que no cambia.
import { PROJECT_SLUG_PATTERN } from './config.ts';

/** Largo máximo de una dirección que sale de un nombre: deja sitio para `-2` … `-20`. */
const BASE_MAX = 60;
/** Máximo de `projectSlugSchema`. */
const SLUG_MAX = 64;
/** Último número que se prueba cuando la dirección está ocupada. */
const LAST_NUMBER = 20;

/** Letras que `NFKD` no separa en letra y marca. */
const LETTERS: Record<string, string> = {
	ß: 'ss',
	ẞ: 'ss',
	æ: 'ae',
	Æ: 'ae',
	œ: 'oe',
	Œ: 'oe',
	ø: 'o',
	Ø: 'o',
	đ: 'd',
	Đ: 'd',
	ð: 'd',
	Ð: 'd',
	þ: 'th',
	Þ: 'th',
	ł: 'l',
	Ł: 'l',
	ı: 'i'
};

/** Corta en el último guion que quepa, para no partir una palabra; si no hay, a lo que quepa. */
function cut(slug: string, max: number): string {
	if (slug.length <= max) return slug;
	const hyphen = slug.lastIndexOf('-', max);
	return slug.slice(0, hyphen > 0 ? hyphen : max);
}

/** La dirección que sale de un nombre, o `null` si no queda nada utilizable (no se inventa). */
export function slugFromName(name: string): string | null {
	const slug = name
		.replaceAll('&', ' y ')
		.replaceAll(/[ßẞæÆœŒøØđĐðÐþÞłŁı]/g, (letter) => LETTERS[letter] ?? letter)
		.normalize('NFKD')
		.replaceAll(/\p{M}/gu, '')
		.toLowerCase()
		.replaceAll(/['’`]/g, '')
		.replaceAll(/[^a-z0-9]+/g, '-')
		.replaceAll(/^-|-$/g, '');
	return slug ? cut(slug, BASE_MAX) : null;
}

/**
 * Direcciones a probar, en orden, a partir de una ya válida: ella misma, con `suffix` (el
 * identificador del cliente) si cabe, y de `-2` a `-20`.
 */
export function slugCandidates(base: string, suffix?: string): string[] {
	const candidates = [base];
	if (suffix) candidates.push(`${base}-${suffix}`);
	for (let n = 2; n <= LAST_NUMBER; n += 1) {
		const ending = `-${n}`;
		candidates.push(`${cut(base, SLUG_MAX - ending.length)}${ending}`);
	}
	return [...new Set(candidates)].filter(
		(slug) => slug.length <= SLUG_MAX && PROJECT_SLUG_PATTERN.test(slug)
	);
}
