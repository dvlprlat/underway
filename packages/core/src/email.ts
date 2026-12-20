// Validación de correos compartida por el portal (`/login`, `inviteMember`) y el CLI (005).
// Acuerdo A3 entre 002 y 003 (decisión T36): el portal no tiene su propia validación de correo.
import { z } from 'zod';

/** Largo máximo de una dirección de correo (RFC 5321). */
export const EMAIL_MAX_LENGTH = 254;

/**
 * Correo con formato válido y como máximo 254 caracteres. No normaliza: se aplica después de
 * `normalizeEmail`.
 */
export const emailSchema: z.ZodType<string> = z.email().max(EMAIL_MAX_LENGTH);

/** Forma canónica de un correo: sin espacios alrededor y en minúsculas (FR-006). */
export function normalizeEmail(raw: string): string {
	return raw.trim().toLowerCase();
}
