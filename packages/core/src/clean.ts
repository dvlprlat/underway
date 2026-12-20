// Limpieza del texto de una tarea (§3.2) y de su fase (§3.1), lo que verá el cliente.
// Las dos son idempotentes (research R10): el portal vuelve a limpiar lo que ya llega limpio.

export const MAX_TASK_TEXT = 500;
export const MAX_PHASE = 300;
export const EMPTY_TASK_TEXT = 'Tarea técnica';

const ELLIPSIS = '…';
// Paso 1: id inicial de Spec Kit.
const LEADING_ID = /^T\d{3,}\s+/;
// Paso 2: [P], [US1], [Story] en cualquier lugar; cualquier [ABC1] al inicio.
const KNOWN_MARKS = /\[(?:P|US\d+|Story)\]/g;
const LEADING_MARK = /^\[[A-Z]{1,4}\d*\]\s*/;
// Paso 3: spans de código.
const CODE_SPAN = /`([^`]*)`/g;
const EXTENSION = /\.\w{1,5}$/;
// Paso 4: una URL se conserva aunque tenga `/`.
const URL_TOKEN = /^[a-z][a-z0-9+.-]*:\/\//i;
// Paso 5: preposiciones colgantes al final.
const DANGLING = /(?:^|\s)(?:in|en|at|on|para)$/i;

const looksLikePath = (s: string) => {
	const t = s.trim();
	return t.includes('/') || t.includes('\\') || EXTENSION.test(t);
};

/**
 * Corta a `max` caracteres (contados con `string.length`, como el esquema del payload): toma
 * `max - 1`, quita espacios al final y un medio par sustituto suelto, y agrega `…` (paso 7, T44).
 */
function truncate(text: string, max: number): string {
	if (text.length <= max) return text;
	let cut = text.slice(0, max - 1).trimEnd();
	const last = cut.charCodeAt(cut.length - 1);
	if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1).trimEnd();
	return cut + ELLIPSIS;
}

function cleanOnce(raw: string): string {
	let text = raw.trim();

	// Pasos 1 y 2 se repiten juntos: "[P] T001 ..." y "T001 T002 ..." quedan limpios en una pasada.
	for (;;) {
		const next = text
			.replace(LEADING_ID, '')
			.replace(KNOWN_MARKS, ' ')
			.trim()
			.replace(LEADING_MARK, '');
		if (next === text) break;
		text = next;
	}

	// Paso 3.
	text = text.replace(CODE_SPAN, (span, content: string) => (looksLikePath(content) ? ' ' : span));

	// Paso 4 (y la mitad del 5: los espacios dobles desaparecen al unir los tokens).
	text = text
		.split(/\s+/)
		.filter((token) => token !== '' && !(token.includes('/') && !URL_TOKEN.test(token)))
		.join(' ');

	// Paso 5, en bucle.
	while (DANGLING.test(text)) text = text.replace(DANGLING, '').trim();

	// Pasos 6 y 7.
	if (text === '') return EMPTY_TASK_TEXT;
	return truncate(text, MAX_TASK_TEXT);
}

/**
 * §3.2, pasos 1 a 7. Se aplica hasta un punto fijo (a lo más unas pocas pasadas) para que sea
 * idempotente aun en casos raros, como un recorte que deja media URL.
 */
export function cleanTaskText(raw: string): string {
	let text = cleanOnce(raw);
	for (let i = 0; i < 8; i++) {
		const next = cleanOnce(text);
		if (next === text) return text;
		text = next;
	}
	return text;
}

/** Fase (§3.1): sin espacios al borde y recortada a 300 con `…` (T44). */
export function cleanPhase(raw: string): string {
	return truncate(raw.trim(), MAX_PHASE);
}
