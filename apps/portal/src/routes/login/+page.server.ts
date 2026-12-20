// /login en dos pasos con form actions (FR-007, decisión T34). La lógica está en
// `lib/server/auth/login.ts`; aquí solo se traduce su resultado a `fail` o `redirect`.
import { fail, redirect } from '@sveltejs/kit';
import { applySetCookies } from '#lib/server/auth/cookies.js';
import { createAuth } from '#lib/server/auth/index.js';
import { requestCode, verifyCode } from '#lib/server/auth/login.js';
import { safeRedirect } from '#lib/server/auth/normalize.js';
import { getAuthDeps } from '#lib/server/platform.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	if (locals.user) redirect(303, '/');
	return { redirectTo: safeRedirect(url.searchParams.get('redirectTo')) };
};

const field = (form: FormData, name: string): string => {
	const value = form.get(name);
	return typeof value === 'string' ? value : '';
};

/** IP del cliente; si no se puede saber, cadena vacía (el limitador la cuenta como `unknown`). */
function clientAddress(event: Parameters<Actions[string]>[0]): string {
	try {
		return event.getClientAddress();
	} catch {
		return '';
	}
}

function loginDeps(event: Parameters<Actions[string]>[0]) {
	const deps = getAuthDeps();
	return {
		auth: createAuth(deps),
		db: deps.db,
		secret: deps.secret,
		waitUntil: deps.waitUntil,
		ip: clientAddress(event),
		headers: event.request.headers
	};
}

export const actions = {
	solicitar: async (event) => {
		const form = await event.request.formData();
		const email = field(form, 'email');
		const redirectTo = safeRedirect(field(form, 'redirectTo'));

		const result = await requestCode({ ...loginDeps(event), email });
		if (result.status === 'ok') {
			// Igual para correos invitados y no invitados (FR-003).
			return { step: 'code' as const, email: result.email, redirectTo };
		}
		if (result.status === 'rate_limited') {
			// Se muestra el paso 2: quien ya tiene un código vigente todavía puede escribirlo.
			return fail(429, {
				step: 'code' as const,
				email: result.email,
				redirectTo,
				error: 'rate_limited' as const
			});
		}
		return fail(400, {
			step: 'email' as const,
			email,
			redirectTo,
			error: 'invalid_email' as const
		});
	},

	verificar: async (event) => {
		const form = await event.request.formData();
		const email = field(form, 'email');
		const redirectTo = safeRedirect(field(form, 'redirectTo'));

		const result = await verifyCode({ ...loginDeps(event), email, code: field(form, 'code') });
		if (result.status === 'ok') {
			applySetCookies(result.headers, event.cookies);
			redirect(303, redirectTo);
		}
		if (result.status === 'rate_limited') {
			return fail(429, {
				step: 'code' as const,
				email,
				redirectTo,
				error: 'rate_limited' as const
			});
		}
		return fail(400, { step: 'code' as const, email, redirectTo, error: 'invalid_code' as const });
	}
} satisfies Actions;
