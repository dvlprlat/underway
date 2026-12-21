// Reglas de los catálogos de mensajes (spec 014, contracts/catalogo.md). Funciones puras: las usa
// `catalog.test.ts` con los archivos reales y con catálogos de juguete. Cada falla nombra la clave y la regla.

/** Un mensaje: texto simple, o una lista con una variante (`declarations`, `selectors`, `match`). */
export type Message = string | readonly VariantMessage[];

export interface VariantMessage {
	declarations: readonly string[];
	selectors: readonly string[];
	match: Readonly<Record<string, string>>;
}

export type Catalog = Readonly<Record<string, Message | string>>;

export interface Violation {
	key: string;
	rule: 1 | 2 | 3 | 4 | 5;
	detail: string;
}

export interface CheckOptions {
	/** Regla 1, mitad completa: toda clave de `es` está en `en` (se activa en T022). */
	requireEveryKey: boolean;
}

const SCHEMA_KEY = '$schema';

const keysOf = (catalog: Catalog) => Object.keys(catalog).filter((key) => key !== SCHEMA_KEY);

function placeholders(text: string): string[] {
	return [...text.matchAll(/\{([^{}\s]+)\}/g)].map((found) => found[1] ?? '');
}

/** Variables que el mensaje pide a quien lo llama: `{nombre}` en un texto simple, o las `input` declaradas. */
export function inputsOf(message: Message): string[] {
	if (typeof message === 'string') return [...new Set(placeholders(message))].sort();
	const names = new Set<string>();
	for (const variant of message) {
		for (const declaration of variant.declarations) {
			const input = /^input\s+(\S+)/.exec(declaration);
			if (input?.[1]) names.add(input[1]);
		}
	}
	return [...names].sort();
}

/** Para cada selector de tipo plural, las categorías (`one`, `other`…) que tiene alguna rama. */
export function pluralBranches(message: Message): Map<string, Set<string>> {
	const branches = new Map<string, Set<string>>();
	if (typeof message === 'string') return branches;
	for (const variant of message) {
		const pluralLocals = new Set(
			variant.declarations
				.map((declaration) => /^local\s+(\S+)\s*=\s*\S+\s*:\s*plural/.exec(declaration)?.[1])
				.filter((name): name is string => name !== undefined)
		);
		variant.selectors.forEach((selector, position) => {
			if (!pluralLocals.has(selector)) return;
			const seen = branches.get(selector) ?? new Set<string>();
			for (const pattern of Object.keys(variant.match)) {
				const part = pattern.split(',')[position]?.trim() ?? '';
				seen.add(part.includes('=') ? part.slice(part.indexOf('=') + 1).trim() : part);
			}
			branches.set(selector, seen);
		});
	}
	return branches;
}

/** Texto comparable de un mensaje (para saber si dos idiomas dicen lo mismo, letra por letra). */
function signature(message: Message): string {
	return typeof message === 'string' ? message : JSON.stringify(message);
}

/** Todos los textos de un mensaje (el simple, o el de cada rama de una variante). */
export function textsOf(message: Message): string[] {
	if (typeof message === 'string') return [message];
	return message.flatMap((variant) => Object.values(variant.match));
}

/** Letras que solo trae el español (con sus mayúsculas) y los signos de apertura de pregunta y exclamación. */
const SPANISH_ONLY = /[áéíóúüñÁÉÍÓÚÜÑ¿¡]/;

/**
 * Aplica las reglas 1 a 5. `identicos`: clave → razón por la que su texto puede ser igual en los dos idiomas.
 * `acentuados`: clave → razón por la que su texto en inglés puede llevar una letra del español (regla 5).
 */
export function checkCatalogs(
	es: Catalog,
	en: Catalog,
	identicos: Readonly<Record<string, string>>,
	{ requireEveryKey }: CheckOptions,
	acentuados: Readonly<Record<string, string>> = {}
): Violation[] {
	const violations: Violation[] = [];
	const esKeys = new Set(keysOf(es));
	const enKeys = keysOf(en);

	// Regla 1: mismas claves.
	for (const key of enKeys) {
		if (!esKeys.has(key)) {
			violations.push({
				key,
				rule: 1,
				detail: 'la clave está en en.json pero no en es.json (es.json es la base)'
			});
		}
	}
	if (requireEveryKey) {
		for (const key of esKeys) {
			if (!(key in en)) {
				violations.push({ key, rule: 1, detail: 'la clave está en es.json pero falta en en.json' });
			}
		}
	}

	for (const key of enKeys) {
		const spanish = es[key];
		const english = en[key];
		if (spanish === undefined || english === undefined) continue;

		// Regla 2: mismas variables.
		const esInputs = inputsOf(spanish).join(', ');
		const enInputs = inputsOf(english).join(', ');
		if (esInputs !== enInputs) {
			violations.push({
				key,
				rule: 2,
				detail: `variables distintas: es [${esInputs}] · en [${enInputs}]`
			});
		}

		// Regla 3: plurales completos (`one` y `other` en inglés).
		for (const [selector, seen] of pluralBranches(english)) {
			for (const needed of ['one', 'other']) {
				if (!seen.has(needed)) {
					violations.push({
						key,
						rule: 3,
						detail: `el plural «${selector}» no tiene la rama «${needed}» en inglés`
					});
				}
			}
		}

		// Regla 4: nada copiado sin traducir.
		if (signature(spanish) === signature(english) && !(key in identicos)) {
			violations.push({
				key,
				rule: 4,
				detail:
					'el texto en inglés es idéntico al español; tradúcelo o agrégalo a identicos.json con su razón'
			});
		}
	}

	// Regla 5: ningún valor de en.json vacío ni con letras del español, salvo excepción con razón.
	for (const key of enKeys) {
		const english = en[key];
		if (english === undefined) continue;
		const texts = textsOf(english);
		if (texts.some((text) => text.trim() === '')) {
			violations.push({ key, rule: 5, detail: 'el texto en inglés está vacío' });
			continue;
		}
		const found = texts.map((text) => SPANISH_ONLY.exec(text)?.[0]).find((letter) => letter);
		if (found && !(key in acentuados)) {
			violations.push({
				key,
				rule: 5,
				detail: `el texto en inglés lleva «${found}», una letra del español; corrígelo o agrégalo a acentuados.json con su razón`
			});
		}
	}
	for (const [key, reason] of Object.entries(acentuados)) {
		if (key === SCHEMA_KEY) continue;
		if (!(key in en)) {
			violations.push({
				key,
				rule: 5,
				detail: 'acentuados.json nombra una clave que no existe en en.json'
			});
		} else if (reason.trim() === '') {
			violations.push({ key, rule: 5, detail: 'acentuados.json no da la razón de la excepción' });
		}
	}

	// Las excepciones de `identicos.json` se mantienen honestas: con razón, de una clave que existe y
	// que de verdad sigue idéntica.
	for (const [key, reason] of Object.entries(identicos)) {
		if (key === SCHEMA_KEY) continue;
		if (!esKeys.has(key)) {
			violations.push({
				key,
				rule: 4,
				detail: 'identicos.json nombra una clave que no existe en es.json'
			});
			continue;
		}
		if (reason.trim() === '') {
			violations.push({ key, rule: 4, detail: 'identicos.json no da la razón de la excepción' });
		}
		const english = en[key];
		const spanish = es[key];
		if (
			english !== undefined &&
			spanish !== undefined &&
			signature(spanish) !== signature(english)
		) {
			violations.push({
				key,
				rule: 4,
				detail: 'identicos.json lista una clave que ya no es idéntica: quítala de la lista'
			});
		}
	}

	return violations;
}

/** Una línea por falla, con la clave y la regla. */
export function describeViolations(violations: readonly Violation[]): string[] {
	return violations.map(({ key, rule, detail }) => `${key} · regla ${rule}: ${detail}`);
}
