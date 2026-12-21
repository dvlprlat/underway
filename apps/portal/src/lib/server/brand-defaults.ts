// Constantes y tipos de marca sin imports virtuales de Vite (`?raw`), para poder importar las
// plantillas de correo desde scripts de Node (`tsx e2e/correos-muestra.ts`).

export const DEFAULT_BRAND_NAME = 'Underway';
/** Ancho con el que se muestra el logo en el correo; el alto sale de la proporción real del PNG. */
export const EMAIL_LOGO_WIDTH = 140;

/** Lo que necesitan las plantillas de correo para mostrar el logo. */
export interface EmailLogo {
	readonly url: string;
	readonly height: number;
}
