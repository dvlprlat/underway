import type { Handle } from '@sveltejs/kit/hooks';
import { sequence } from '@sveltejs/kit/hooks';
import { handleAuth } from '#lib/server/auth/hook.js';
import { handleParaglide } from '#lib/server/locale-hook.js';
import { handleSecurityHeaders } from '#lib/server/security-headers.js';

// handleSecurityHeaders va primero para envolver todo lo demás, incluidas las respuestas de error.
// handleAuth lee la sesión y llena locals; nunca lanza (research R6). El handler HTTP de Better Auth
// no se monta: /api/auth/* no existe en el portal (decisión T34).
export const handle: Handle = sequence(handleSecurityHeaders, handleParaglide, handleAuth);
