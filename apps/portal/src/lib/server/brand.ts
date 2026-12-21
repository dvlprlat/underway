// Marca de la instancia (spec 011, T153, data-model.md "Config del Worker", contracts/marca.md).
//
// Cuatro valores opcionales del Worker: BRAND_NAME, BRAND_LOGO_SVG, BRAND_ICON_SVG y, para los correos,
// BRAND_EMAIL_LOGO_PNG (T184: Gmail y Outlook no muestran SVG).
// Sin configurar nada, el portal se presenta como "Underway" con su ícono neutro.
// Un valor que no cumple las reglas se ignora con un aviso en consola, sin imprimir el valor.
import defaultIconSvg from '../brand/icon.svg?raw';

export const DEFAULT_BRAND_NAME = 'Underway';
export const MAX_BRAND_NAME_LENGTH = 60;
export const MAX_BRAND_SVG_BYTES = 5 * 1024;
/** Tope del PNG del correo ya decodificado; en base64 son 4 KiB, dentro de los 5 KiB de un secreto. */
export const MAX_EMAIL_LOGO_BYTES = 3 * 1024;
/** Ancho con el que se muestra el logo en el correo; el alto sale de la proporción real del PNG. */
export const EMAIL_LOGO_WIDTH = 140;
const MAX_EMAIL_LOGO_HEIGHT = 80;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export interface BrandEnv {
	BRAND_NAME?: unknown;
	BRAND_LOGO_SVG?: unknown;
	BRAND_ICON_SVG?: unknown;
	BRAND_EMAIL_LOGO_PNG?: unknown;
}

/** Logo de los correos ya validado. */
export interface EmailLogoAsset {
	readonly png: Uint8Array;
	/** Huella corta de los bytes: va en la URL (`?v=`) y es el ETag. */
	readonly version: string;
	/** Alto en px con el que se muestra a `EMAIL_LOGO_WIDTH` de ancho. */
	readonly height: number;
}

/** Lo que necesitan las plantillas de correo para mostrar el logo. */
export interface EmailLogo {
	readonly url: string;
	readonly height: number;
}

export interface BrandConfig {
	readonly name: string;
	readonly logoSvg: string | null;
	readonly iconSvg: string;
	readonly emailLogo: EmailLogoAsset | null;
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

function readUint32(bytes: Uint8Array, offset: number): number {
	return (
		((bytes[offset] << 24) |
			(bytes[offset + 1] << 16) |
			(bytes[offset + 2] << 8) |
			bytes[offset + 3]) >>>
		0
	);
}

/** FNV-1a de 32 bits en hexadecimal: basta para distinguir versiones del logo, no es un control de seguridad. */
function fingerprint(bytes: Uint8Array): string {
	let hash = 0x811c9dc5;
	for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
	return hash.toString(16).padStart(8, '0');
}

function decodeBase64(value: string): Uint8Array | null {
	if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value) || value.length % 4 !== 0) return null;
	try {
		return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
	} catch {
		return null;
	}
}

function readEmailLogo(raw: unknown): EmailLogoAsset | null {
	if (isEmpty(raw)) return null;
	const invalid = (): null => {
		console.warn('brand: BRAND_EMAIL_LOGO_PNG inválido; los correos van sin logo.');
		return null;
	};
	if (typeof raw !== 'string') return invalid();
	const trimmed = raw.trim();
	// 4 caracteres de base64 por cada 3 bytes: se descarta lo grande antes de decodificar.
	if (trimmed.length > Math.ceil(MAX_EMAIL_LOGO_BYTES / 3) * 4) return invalid();
	const bytes = decodeBase64(trimmed);
	if (bytes === null || bytes.length > MAX_EMAIL_LOGO_BYTES || bytes.length < 33) return invalid();
	if (!PNG_SIGNATURE.every((byte, i) => bytes[i] === byte)) return invalid();
	// Tras la firma, el primer bloque debe ser IHDR (longitud 13) con el ancho y el alto.
	if (readUint32(bytes, 8) !== 13 || String.fromCharCode(...bytes.subarray(12, 16)) !== 'IHDR') {
		return invalid();
	}
	const width = readUint32(bytes, 16);
	const sourceHeight = readUint32(bytes, 20);
	if (width === 0 || sourceHeight === 0) return invalid();
	const height = Math.round((EMAIL_LOGO_WIDTH * sourceHeight) / width);
	if (height < 1 || height > MAX_EMAIL_LOGO_HEIGHT) return invalid();
	return { png: bytes, version: fingerprint(bytes), height };
}

export function readBrand(env: BrandEnv): BrandConfig {
	const name = readBrandName(env.BRAND_NAME);
	const logoSvg = readBrandSvg(env.BRAND_LOGO_SVG, 'BRAND_LOGO_SVG');
	const iconSvg = readBrandSvg(env.BRAND_ICON_SVG, 'BRAND_ICON_SVG') ?? DEFAULT_ICON_SVG;
	const emailLogo = readEmailLogo(env.BRAND_EMAIL_LOGO_PNG);
	return Object.freeze({ name, logoSvg, iconSvg, emailLogo });
}

/** URL absoluta del logo de correo (la base es el origen público del portal) o `undefined` si no hay. */
export function emailLogoFor(
	brand: Pick<BrandConfig, 'emailLogo'>,
	origin: string
): EmailLogo | undefined {
	if (brand.emailLogo === null) return undefined;
	return {
		url: `${origin.replace(/\/+$/, '')}/marca/logo-correo.png?v=${brand.emailLogo.version}`,
		height: brand.emailLogo.height
	};
}

export function toBrandView(brand: Pick<BrandConfig, 'name' | 'logoSvg'>): BrandView {
	return { name: brand.name, hasLogo: brand.logoSvg !== null };
}
