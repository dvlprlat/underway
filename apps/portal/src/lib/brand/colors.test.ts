import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BRAND_COLORS, type BrandColorKey } from './colors.js';

const CSS = readFileSync(new URL('./brand.css', import.meta.url), 'utf8');

function kebabToCamel(name: string): string {
	return name.replace(/-([a-z0-9])/g, (_, ch: string) => ch.toUpperCase());
}

function parseThemeColors(css: string): Record<string, string> {
	const themeBlock = /@theme\s*\{([\s\S]*?)\}/.exec(css);
	if (!themeBlock) throw new Error('brand.css debe definir un bloque @theme');
	const colors: Record<string, string> = {};
	const matches = themeBlock[1].matchAll(/--color-([a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g);
	for (const [, name, value] of matches) {
		colors[kebabToCamel(name)] = value.toUpperCase();
	}
	return colors;
}

describe('brand colors', () => {
	it('coinciden exactamente con las variables --color-* de brand.css', () => {
		const cssColors = parseThemeColors(CSS);
		const tsColors = Object.fromEntries(
			Object.entries(BRAND_COLORS).map(([key, value]) => [key, value.toUpperCase()])
		);
		expect(cssColors).toEqual(tsColors);
	});

	it('no redefine colores estándar de Tailwind', () => {
		const themeBlock = /@theme\s*\{([\s\S]*?)\}/.exec(CSS)?.[1] ?? '';
		expect(themeBlock).not.toMatch(/--color-(zinc|slate|gray|neutral|blue|red|green|amber)-/);
	});

	it('declara @font-face para DM Sans apuntando a fonts/dm-sans-latin.woff2', () => {
		expect(CSS).toContain("font-family: 'DM Sans'");
		expect(CSS).toContain("url('./fonts/dm-sans-latin.woff2') format('woff2')");
	});
});

/** Luminancia relativa y contraste de WCAG 2.1. */
function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const c = parseInt(hex.slice(i, i + 2), 16) / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
	const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (light + 0.05) / (dark + 0.05);
}

type TextColor = BrandColorKey | 'white';

/** Cada par de texto y fondo que pinta el portal. */
const TEXT_PAIRS: [TextColor, BrandColorKey][] = [
	...(['paper', 'ground', 'band', 'notice', 'doneSoft', 'dangerSoft'] as const).flatMap(
		(background): [TextColor, BrandColorKey][] => [
			['ink', background],
			['ink2', background]
		]
	),
	...(['paper', 'ground', 'band', 'doneSoft', 'dangerSoft'] as const).flatMap(
		(background): [TextColor, BrandColorKey][] => [
			['muted', background],
			['accent', background]
		]
	),
	['danger', 'paper'],
	['danger', 'ground'],
	['danger', 'dangerSoft'],
	['white', 'accent'],
	['white', 'accentHover'],
	['white', 'danger']
];

describe('contraste AA (spec 012, SC-008)', () => {
	it('la fórmula da 21:1 entre negro y blanco', () => {
		expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
	});

	it.each(TEXT_PAIRS)('%s sobre %s llega a 4.5:1', (text, background) => {
		const color = text === 'white' ? '#FFFFFF' : BRAND_COLORS[text];
		expect(contrast(color, BRAND_COLORS[background])).toBeGreaterThanOrEqual(4.5);
	});
});
