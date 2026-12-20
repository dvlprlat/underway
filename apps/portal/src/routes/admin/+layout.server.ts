// Guardia de la sección /admin (contracts/admin-pages.md, research R2, R3, R4, R11).
//
// NO existe `+layout.svelte` ni `+error.svelte` en `/admin` a propósito (research R3):
// cuando una action o un `load` lanza `error(404, 'Not found')` para un viewer, SvelteKit pinta
// `+error.svelte` dentro de los layouts superiores. Sin layout visual aquí, el 404 sale solo
// dentro del layout raíz y no se distingue de `/p/no-existe`. Cada página pinta `AdminPage`.
import { requireAdmin } from '#lib/server/auth/guards.js';
import type { LayoutServerLoad } from './$types';

// Sin JavaScript de cliente en toda la sección (R4): formularios nativos, sin duplicar el token
// recién generado en un `<script>` de hidratación y sin el aviso de CSP del anunciador de rutas.
export const csr = false;

export const load: LayoutServerLoad = (event) => {
	const admin = requireAdmin(event);
	event.setHeaders({ 'cache-control': 'private, no-store' });
	return { adminEmail: admin.email };
};
