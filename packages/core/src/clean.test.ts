import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cleanPhase, cleanTaskText, EMPTY_TASK_TEXT, MAX_PHASE, MAX_TASK_TEXT } from './clean.ts';
import { parseTasks } from './tasks.ts';

const items = parseTasks(
	readFileSync(new URL('./fixtures/spec-kit-tasks.md', import.meta.url), 'utf8')
);

// Resultado esperado de las líneas reales del fixture, en orden (§3.2 al pie de la letra: los spans
// de código con rutas y los tokens con `/` desaparecen aunque dejen comas sueltas).
const REAL: string[] = [
	'Crear raíz (privado, `packageManager: "pnpm@12.26.0"`, `engines.node: ">=24"`), ( , , `allowBuilds` de `workerd` y `esbuild`) y `.node-version` con `24` en la raíz',
	'Ampliar `.gitignore` de la raíz con , , , , `.env*` (salvo ejemplos), y salidas de build',
	'Generar el portal en con `sv create` y los add-ons de plan.md (decisión 1), renombrar el paquete a y aplicar los ajustes de research R2 (quitar ejemplos de Vitest, y',
	'Mover ESLint y Prettier a la raíz ( , , `.prettierignore`) con reglas para Svelte y TypeScript, ignorando , , y ; quitar las copias de',
	'Fijar TypeScript en y versiones exactas de las dependencias de research R1 en los ; `pnpm install` genera',
	'Crear ( , ESM, estricto, script `check` con `tsc --noEmit` y `test` con Vitest) con',
	'Escribir prueba de `newId()` en : formato UUID v7, versión 7 en el nibble correspondiente y orden creciente entre ids generados en milisegundos distintos',
	'Implementar `newId()` (UUID v7, sin dependencias, research R8) en y exportarla desde',
	'Crear ( , o equivalente, estricto, scripts `check` y `test`) con que responde a `--version` con la versión de su , y su prueba',
	'Agregar (`workspace:*`) como dependencia de y de',
	'Definir los scripts de la raíz en según `dev`, `build`, `check`, `test`, `lint`, `format`, `db:generate`, `db:migrate:local`, `db:migrate:remote`, `db:seed:local`, `ci:deploy` (delegan con o `pnpm -r`)'
];
// T021 (entre T020 y T024, las largas) y las 10 líneas finales del fixture.
const REAL_T021 = 'Exponer `getDb(d1: D1Database)` con el esquema completo';
const REAL_TAIL: string[] = [
	'Contract test for [endpoint]',
	'Integration test for [user journey]',
	'Create [Entity1] model',
	'Implement [Service] in (depends on T012, T013)',
	'Implement',
	'T015a Subtarea con sangría de dos espacios',
	'T015b Subtarea con sangría de cuatro espacios',
	'TXXX Documentation updates',
	'TXXX Run quickstart.md validation',
	'TXXX Revisar la documentación en https://github.com/github/spec-kit/blob/main/README.md'
];

const t020 = items.find((i) => i.text.startsWith('T020 '))!.text;
const t024 = items.find((i) => i.text.startsWith('T024 '))!.text;
const LONG = 'palabra '.repeat(200).trim(); // 1599 caracteres

describe('cleanTaskText con líneas reales de Spec Kit', () => {
	it('limpia las primeras 11 líneas del fixture', () => {
		expect(items.slice(0, 11).map((i) => cleanTaskText(i.text))).toEqual(REAL);
	});

	it('limpia T021 y las 10 líneas finales del fixture (plantilla de Spec Kit incluida)', () => {
		expect(cleanTaskText(items[13]!.text)).toBe(REAL_T021);
		expect(items.slice(15).map((i) => cleanTaskText(i.text))).toEqual(REAL_TAIL);
	});

	it('recorta la línea real de 1050 caracteres a 500 exactos con …', () => {
		expect(`- [X] ${t020}`).toHaveLength(1050);
		const clean = cleanTaskText(t020);
		expect(clean).toHaveLength(MAX_TASK_TEXT);
		expect(clean.endsWith('…')).toBe(true);
		expect(clean.startsWith('Definir las tablas del dominio en y reexportar : `clients`')).toBe(
			true
		);
		expect(cleanTaskText(t024)).toHaveLength(MAX_TASK_TEXT);
	});
});

describe('cleanTaskText, pasos de §3.2', () => {
	it('el ejemplo de §3.2', () => {
		expect(
			cleanTaskText('T010 [P] [US1] Create endpoint in src/routes/api/ingest/+server.ts')
		).toBe('Create endpoint');
	});

	it('quita marcas al inicio y [P]/[US1]/[Story] donde estén', () => {
		expect(cleanTaskText('T001 [P] [US12] [Story] [ABC1] Hacer algo [P]')).toBe('Hacer algo');
		expect(cleanTaskText('[P] T001 Hacer algo')).toBe('Hacer algo');
		expect(cleanTaskText('T001 Revisar [endpoint] y [ABC]')).toBe('Revisar [endpoint] y [ABC]');
	});

	it('quita spans de código con rutas y extensiones, y conserva los demás', () => {
		expect(cleanTaskText('Editar `README.md` y `C:\\x` con `pnpm check`')).toBe(
			'Editar y con `pnpm check`'
		);
	});

	it('conserva URLs y quita rutas sueltas', () => {
		expect(cleanTaskText('Ver https://example.com/a/b y docs/guia en src/x.ts')).toBe(
			'Ver https://example.com/a/b y'
		);
	});

	it('quita preposiciones colgantes en bucle', () => {
		expect(cleanTaskText('Crear base en src/db.ts')).toBe('Crear base');
		expect(cleanTaskText('Configurar CI para en on at src/x')).toBe('Configurar CI');
		expect(cleanTaskText('Pensar  en   espacios')).toBe('Pensar en espacios');
	});

	it('vacío → "Tarea técnica"', () => {
		expect(cleanTaskText('T001 [P] src/a.ts')).toBe(EMPTY_TASK_TEXT);
		expect(cleanTaskText('   ')).toBe(EMPTY_TASK_TEXT);
		expect(cleanTaskText('T002 en')).toBe(EMPTY_TASK_TEXT);
	});

	it('un texto de 500 exactos no se recorta; uno de 501 sí', () => {
		const t500 = 'a'.repeat(500);
		expect(cleanTaskText(t500)).toBe(t500);
		const t501 = cleanTaskText('a'.repeat(501));
		expect(t501).toHaveLength(500);
		expect(t501).toBe(`${'a'.repeat(499)}…`);
	});

	it('el recorte quita espacios al final antes de …', () => {
		const text = `${'a'.repeat(498)} bbbbbb`;
		expect(cleanTaskText(text)).toBe(`${'a'.repeat(498)}…`);
	});

	it('no parte un emoji justo en el punto de corte', () => {
		// El emoji ocupa las posiciones 498 y 499: cortar en 499 dejaría medio par sustituto.
		const text = `${'a'.repeat(498)}😀${'b'.repeat(10)}`;
		const clean = cleanTaskText(text);
		expect(clean).toBe(`${'a'.repeat(498)}…`);
		expect(/[\uD800-\uDBFF]$/.test(clean.slice(0, -1))).toBe(false);
	});
});

describe('cleanPhase', () => {
	it('recorta espacios y deja igual una fase corta', () => {
		expect(cleanPhase('  Phase 1: Setup  ')).toBe('Phase 1: Setup');
	});

	it('recorta a 300 con …', () => {
		const phase = cleanPhase(`Phase 3: ${'x'.repeat(400)}`);
		expect(phase).toHaveLength(MAX_PHASE);
		expect(phase.endsWith('…')).toBe(true);
	});

	it('no parte un emoji en el corte', () => {
		const phase = cleanPhase(`${'a'.repeat(298)}🎯${'b'.repeat(5)}`);
		expect(phase).toBe(`${'a'.repeat(298)}…`);
	});
});

describe('idempotencia (research R10)', () => {
	const cases = [
		...items.map((i) => i.text),
		'T010 [P] [US1] Create endpoint in src/routes/api/ingest/+server.ts',
		'T001 T002 [P] Doble id',
		'[P] T001 Marca antes del id',
		'T001 [P] src/a.ts',
		'Pensar  en   espacios en',
		'a'.repeat(501),
		`${'a'.repeat(498)}😀${'b'.repeat(10)}`,
		LONG,
		// Recorte que deja media URL: la segunda pasada no debe cambiar nada.
		`${'a '.repeat(246)}https://example.com/una/ruta/larga`,
		`${'x'.repeat(495)} https://example.com/a`,
		EMPTY_TASK_TEXT
	];

	it.each(cases.map((c) => [c.slice(0, 40), c]))('cleanTaskText: %s', (_label, raw) => {
		const once = cleanTaskText(raw);
		expect(cleanTaskText(once)).toBe(once);
		expect(once.length).toBeLessThanOrEqual(MAX_TASK_TEXT);
		expect(once.length).toBeGreaterThan(0);
	});

	it.each([
		'Phase 1: Setup',
		`Phase 3: ${'x'.repeat(400)}`,
		`${'a'.repeat(298)}🎯${'b'.repeat(5)}`,
		'   espacios   '
	])('cleanPhase: %s', (raw) => {
		const once = cleanPhase(raw);
		expect(cleanPhase(once)).toBe(once);
	});
});
