// Spec 014, T012 (contracts/catalogo.md): `en.json` sigue a `es.json`. Sin esta prueba, Paraglide compila
// aunque falte una clave y pone el texto en español sin avisar (research R9): el hueco llegaría al cliente.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkCatalogs, describeViolations, type Catalog } from './catalog-rules.js';

const read = <T>(file: string) =>
	JSON.parse(readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8')) as T;

/** Regla 1 completa (T022): toda clave de `es.json` está en `en.json` y al revés. */
const REQUIRE_EVERY_KEY = true;

describe('catálogos reales (es.json y en.json)', () => {
	const es = read<Catalog>('./es.json');
	const en = read<Catalog>('./en.json');
	const identicos = read<Record<string, string>>('./identicos.json');
	const acentuados = read<Record<string, string>>('./acentuados.json');

	it('cumplen las reglas 1 a 5; cada falla nombra la clave y la regla', () => {
		const violations = checkCatalogs(
			es,
			en,
			identicos,
			{ requireEveryKey: REQUIRE_EVERY_KEY },
			acentuados
		);
		expect(describeViolations(violations)).toEqual([]);
	});

	it('es.json trae mensajes (la prueba no pasa en vacío)', () => {
		expect(Object.keys(es).length).toBeGreaterThan(500);
	});
});

describe('las reglas, con catálogos de juguete', () => {
	const none = {};
	const strict = { requireEveryKey: true };
	const plural = (one: string, other: string, extra: Record<string, string> = {}) => [
		{
			declarations: ['input count', 'input countText', 'local countPlural = count: plural'],
			selectors: ['countPlural'],
			match: { 'countPlural=one': one, 'countPlural=other': other, ...extra }
		}
	];

	it('catálogos completos y bien traducidos no dan fallas', () => {
		const es: Catalog = {
			hola: 'Hola {name}',
			n: plural('{countText} tarea', '{countText} tareas')
		};
		const en: Catalog = {
			hola: 'Hello {name}',
			n: plural('{countText} task', '{countText} tasks')
		};
		expect(checkCatalogs(es, en, none, strict)).toEqual([]);
	});

	it('regla 1: una clave solo en en.json falla siempre; una que falta en en.json, solo si se exige completo', () => {
		const es: Catalog = { a: 'Uno', b: 'Dos' };
		const en: Catalog = { a: 'One', c: 'Three' };
		expect(checkCatalogs(es, en, none, { requireEveryKey: false })).toEqual([
			expect.objectContaining({ key: 'c', rule: 1 })
		]);
		expect(checkCatalogs(es, en, none, strict).map((v) => [v.key, v.rule])).toEqual([
			['c', 1],
			['b', 1]
		]);
	});

	it('el $schema no cuenta como clave', () => {
		const es: Catalog = { $schema: 'x', a: 'Uno' };
		const en: Catalog = { $schema: 'x', a: 'One' };
		expect(checkCatalogs(es, en, none, strict)).toEqual([]);
	});

	it('regla 2: la variable que sobra o falta, en texto simple y en plurales', () => {
		const es: Catalog = { a: 'Hola {name}', n: plural('{countText} tarea', '{countText} tareas') };
		const en: Catalog = {
			a: 'Hello {nombre}',
			n: [
				{
					declarations: ['input count', 'local countPlural = count: plural'],
					selectors: ['countPlural'],
					match: { 'countPlural=one': 'a task', 'countPlural=other': 'tasks' }
				}
			]
		};
		const violations = checkCatalogs(es, en, none, strict);
		expect(violations.map((v) => [v.key, v.rule])).toEqual([
			['a', 2],
			['n', 2]
		]);
		expect(describeViolations(violations)[0]).toContain('a · regla 2');
	});

	it('regla 3: en inglés faltan las ramas one y other', () => {
		const es: Catalog = { n: plural('{countText} tarea', '{countText} tareas') };
		const en: Catalog = {
			n: [
				{
					declarations: ['input count', 'input countText', 'local countPlural = count: plural'],
					selectors: ['countPlural'],
					match: { 'countPlural=other': '{countText} tasks' }
				}
			]
		};
		const violations = checkCatalogs(es, en, none, strict);
		expect(violations).toEqual([expect.objectContaining({ key: 'n', rule: 3 })]);
		expect(violations[0]?.detail).toContain('«one»');
	});

	it('regla 3: con dos selectores plurales mira cada uno por su posición', () => {
		const two = (match: Record<string, string>): Catalog => ({
			m: [
				{
					declarations: [
						'input a',
						'input b',
						'local aPlural = a: plural',
						'local bPlural = b: plural'
					],
					selectors: ['aPlural', 'bPlural'],
					match
				}
			]
		});
		const full = {
			'one, bPlural=one': '1 1',
			'one, bPlural=other': '1 n',
			'other, bPlural=one': 'n 1',
			'other, bPlural=other': 'n n'
		};
		expect(checkCatalogs(two(full), two(full), { m: 'igual' }, strict)).toEqual([]);
		const missing = checkCatalogs(
			two(full),
			two({ 'one, bPlural=one': 'x', 'one, bPlural=other': 'y' }),
			none,
			strict
		);
		expect(missing.map((v) => [v.rule, v.detail])).toEqual([
			[3, expect.stringContaining('aPlural')]
		]);
	});

	it('regla 4: un texto idéntico al español falla, salvo que esté en identicos con su razón', () => {
		const es: Catalog = { titulo: '{page} · {portal}', cmd: 'underway push' };
		const en: Catalog = { titulo: '{page} · {portal}', cmd: 'underway push' };
		expect(checkCatalogs(es, en, none, strict).map((v) => [v.key, v.rule])).toEqual([
			['titulo', 4],
			['cmd', 4]
		]);
		expect(checkCatalogs(es, en, { titulo: 'Solo variables', cmd: 'Comando' }, strict)).toEqual([]);
	});

	it('regla 4: las excepciones deben tener razón, existir y seguir siendo idénticas', () => {
		const es: Catalog = { a: 'Uno', b: 'Dos' };
		const en: Catalog = { a: 'One', b: 'Dos' };
		const violations = checkCatalogs(
			es,
			en,
			{ a: 'ya no es igual', b: ' ', zzz: 'no existe' },
			strict
		);
		expect(violations.map((v) => [v.key, v.rule])).toEqual([
			['a', 4],
			['b', 4],
			['zzz', 4]
		]);
	});

	it('regla 5: en inglés, ningún texto vacío ni con letras del español (mayúsculas incluidas)', () => {
		const es: Catalog = {
			vacio: 'Uno',
			solo_espacios: 'Dos',
			tilde: 'Correo electrónico',
			mayuscula: 'Último',
			signo: '¿Listo?',
			enie: 'Año',
			dieresis: 'Pingüino',
			ok: 'Cuatro',
			rama: plural('{countText} tarea', '{countText} tareas')
		};
		const en: Catalog = {
			vacio: '',
			solo_espacios: '   ',
			tilde: 'Correo electrónico.',
			mayuscula: 'Último',
			signo: '¡Ready!',
			enie: 'Año.',
			dieresis: 'Pingüino.',
			ok: 'Four',
			rama: plural('{countText} task', '{countText} tareas más')
		};
		const violations = checkCatalogs(es, en, none, strict);
		expect(violations.filter((v) => v.rule === 5).map((v) => v.key)).toEqual([
			'vacio',
			'solo_espacios',
			'tilde',
			'mayuscula',
			'signo',
			'enie',
			'dieresis',
			'rama'
		]);
		expect(describeViolations(violations).join('\n')).toContain('tilde · regla 5');
	});

	it('regla 5: una excepción con razón la deja pasar; sin razón o sobre una clave que no existe, falla', () => {
		const es: Catalog = { a: 'Uno', b: 'Dos' };
		const en: Catalog = { a: 'Café', b: 'Two' };
		expect(checkCatalogs(es, en, none, strict, { a: 'Nombre propio de un restaurante' })).toEqual(
			[]
		);
		const violations = checkCatalogs(es, en, none, strict, { a: ' ', zzz: 'no existe' });
		expect(violations.map((v) => [v.key, v.rule])).toEqual([
			['a', 5],
			['zzz', 5]
		]);
	});
});
