// Página `/admin/administradores` (spec 012, T025; solo lectura, T82, maquetas/admin-administradores.html).
import { listAdmins } from '#lib/server/admin/admins.js';
import { adminDeps } from '#lib/server/admin/page.js';
import { requireAdmin } from '#lib/server/auth/guards.js';
import type { PageServerLoad } from './$types.js';

export const csr = false;

export const load: PageServerLoad = async (event) => {
	const admin = requireAdmin(event);
	const admins = await listAdmins(adminDeps());
	return {
		admins,
		currentEmail: admin.email,
		// Para el comando de la terminal: `underway admin` exige `AVANCES_URL` (T182).
		portalOrigin: event.url.origin
	};
};
