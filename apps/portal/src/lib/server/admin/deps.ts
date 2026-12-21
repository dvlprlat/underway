// Dependencias inyectadas de los servicios de administración (contracts/services.md).
// No importa `cloudflare:workers`, `$app` ni `$env` para poder probarse y reusarse desde 007.
import type { EmailLogo } from '#lib/server/brand.js';
import type { Db } from '#lib/server/db/index.js';
import type { SendEmailFn } from '#lib/server/email/send.js';

export interface AdminDeps {
	db: Db;
	sendEmail: SendEmailFn;
	/** Origen público del portal (`PUBLIC_ORIGIN`), para el enlace del aviso de invitación. */
	origin: string;
	/** Nombre visible de la instancia (`BRAND_NAME`, por defecto "Underway"). */
	brandName?: string;
	/** Logo de la marca para el correo de invitación (T184). */
	logo?: EmailLogo;
	now: () => Date;
}
