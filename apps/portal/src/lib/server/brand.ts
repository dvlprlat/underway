// Marca de la instancia (spec 011, T153, data-model.md "Config del Worker", contracts/marca.md).
//
// Tres valores opcionales del Worker: BRAND_NAME, BRAND_LOGO_SVG y BRAND_ICON_SVG.
// Sin configurar nada, el portal se presenta como "Underway" con su ícono neutro.
// Un valor que no cumple las reglas se ignora con un aviso en consola, sin imprimir el valor.
import defaultIconSvg from '../brand/icon.svg?raw';

export const DEFAULT_BRAND_NAME = 'Underway';
export const MAX_BRAND_NAME_LENGTH = 60;
export const MAX_BRAND_SVG_BYTES = 5 * 1024;

export interface BrandEnv {
	BRAND_NAME?: unknown;
	BRAND_LOGO_SVG?: unknown;
	BRAND_ICON_SVG?: unknown;
}

export interface BrandConfig {
	readonly name: string;
	readonly logoSvg: string | null;
	readonly iconSvg: string;
}

export interface BrandView {
	readonly name: string;
	readonly hasLogo: boolean;
}

const encoder = new TextEncoder();
const DEFAULT_ICON_SVG = defaultIconSvg.trim();

function isEmpty(value: unknown): boolean {
	return value === undefined || value === null || value === '';
}

function readBrandName(raw: unknown): string {
	if (isEmpty(raw)) return DEFAULT_BRAND_NAME;
	if (typeof raw !== 'string') {
		console.warn('brand: BRAND_NAME inválido; se usa el valor por defecto.');
		return DEFAULT_BRAND_NAME;
	}
	const trimmed = raw.trim();
	if (trimmed.length === 0 || trimmed.length > MAX_BRAND_NAME_LENGTH || /[\r\n]/.test(trimmed)) {
		console.warn('brand: BRAND_NAME inválido; se usa el valor por defecto.');
		return DEFAULT_BRAND_NAME;
	}
	return trimmed;
}

function readBrandSvg(raw: unknown, key: 'BRAND_LOGO_SVG' | 'BRAND_ICON_SVG'): string | null {
	if (isEmpty(raw)) return null;
	if (typeof raw !== 'string') {
		console.warn(`brand: ${key} inválido; se usa el valor por defecto.`);
		return null;
	}
	const trimmed = raw.trim();
	if (!/^<svg(?:\s|>)/.test(trimmed) || encoder.encode(trimmed).byteLength > MAX_BRAND_SVG_BYTES) {
		console.warn(`brand: ${key} inválido; se usa el valor por defecto.`);
		return null;
	}
	return trimmed;
}

export function readBrand(env: BrandEnv): BrandConfig {
	const name = readBrandName(env.BRAND_NAME);
	const logoSvg = readBrandSvg(env.BRAND_LOGO_SVG, 'BRAND_LOGO_SVG');
	const iconSvg = readBrandSvg(env.BRAND_ICON_SVG, 'BRAND_ICON_SVG') ?? DEFAULT_ICON_SVG;
	return Object.freeze({ name, logoSvg, iconSvg });
}

export function toBrandView(brand: Pick<BrandConfig, 'name' | 'logoSvg'>): BrandView {
	return { name: brand.name, hasLogo: brand.logoSvg !== null };
}
