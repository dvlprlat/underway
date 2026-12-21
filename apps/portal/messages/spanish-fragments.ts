// Textos en español del catálogo que, en inglés, no pueden aparecer (spec 014, contracts/catalogo.md "Pruebas").
// Los usan `src/lib/i18n/sin-espanol.test.ts` (correos y pantallas con prueba de render) y `e2e/capturas.ts`
// (las pantallas reales en inglés). Puro: lee los dos catálogos y compara; no depende del servidor.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface SpanishFragment {
	key: string;
	fragment: string;
}

const read = (file: string): Record<string, unknown> =>
	JSON.parse(readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8')) as Record<
		string,
		unknown
	>;

/** Los textos de una clave, uno por rama (las ramas de plural se emparejan por su selección). */
function variants(message: unknown): Map<string, string> {
	const out = new Map<string, string>();
	if (typeof message === 'string') {
		out.set('', message);
	} else if (Array.isArray(message)) {
		for (const entry of message as Array<{ match: Record<string, string> }>) {
			for (const [selection, text] of Object.entries(entry.match)) out.set(selection, text);
		}
	}
	return out;
}

/** Fragmentos de español (sin variables) de más de 12 caracteres cuyo inglés es otro texto. */
export function spanishFragments(): SpanishFragment[] {
	const es = read('./es.json');
	const en = read('./en.json');
	const found: SpanishFragment[] = [];
	for (const [key, message] of Object.entries(es)) {
		if (key.startsWith('$')) continue;
		const english = variants(en[key]);
		for (const [selection, text] of variants(message)) {
			if (english.get(selection) === text) continue;
			for (const piece of text.split(/\{[^}]*\}/)) {
				if (piece.trim().length > 12) found.push({ key, fragment: piece.trim() });
			}
		}
	}
	return found;
}

/** Las claves cuyo texto en español aparece en `output` (vacío si no hay español del catálogo). */
export function spanishLeaks(output: string, fragments: readonly SpanishFragment[]): string[] {
	const leaked = new Set<string>();
	for (const { key, fragment } of fragments) {
		if (output.includes(fragment)) leaked.add(`${key}: «${fragment}»`);
	}
	return [...leaked];
}
