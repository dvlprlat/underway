// Colores de la base visual para los correos y SVGs del servidor (spec 011, contracts/marca.md).
// Deben coincidir exactamente con las variables `--color-*` de `./brand.css` (verificado por prueba).

export const BRAND_COLORS = {
	ground: '#F3F1F5',
	paper: '#FFFEFB',
	ink: '#121015',
	ink2: '#3C3746',
	muted: '#5E5868',
	rule: '#D8D3DF',
	accent: '#5B2FD1',
	accentHover: '#4822B0',
	progress: '#9B6DFF',
	done: '#62D6C4',
	danger: '#B42318',
	notice: '#FFE2A8',
	band: '#ECE8F0',
	doneSoft: '#D6F3EE',
	dangerSoft: '#FFF5F3'
} as const;

export type BrandColorKey = keyof typeof BRAND_COLORS;
