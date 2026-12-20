import { toBrandView } from '#lib/server/brand.js';
import { getBrand } from '#lib/server/platform.js';
import type { LayoutServerLoad } from './$types';

// Solo la marca pública (`{ name, hasLogo }`); nada de sesión aquí (contracts/marca.md).
export const load: LayoutServerLoad = () => {
	return { brand: toBrandView(getBrand()) };
};
