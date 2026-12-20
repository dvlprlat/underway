// Pruebas de integración del despachador y rutas de `/api/admin/*`.
import { emptyBodySchema, renameBodySchema } from '@avances/core';
import { requestCode, verifyCode } from '#lib/server/auth/login.js';
import { flushWaitUntil } from '#lib/server/testing/cloudflare-workers.js';
import { createTestD1, type TestD1 } from '#lib/server/testing/d1.js';
import {
	cookieHeaderFrom,
	createLoginHarness,
	formHeaders,
	nextIp
} from '#lib/server/testing/login-helpers.js';
import { createMailbox, type Mailbox } from '#lib/server/testing/mailbox.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_ROUTES, handleAdminRequest, MAX_ADMIN_BODY_BYTES, type AdminRoute } from './api.js';
import {
	ADMIN_TEST_TOKEN,
	adminDeps,
	adminRequest,
	countAllRows,
	resetAdminTables
} from './test-fixtures.js';

let d1: TestD1;
let mailbox: Mailbox;

beforeAll(async () => {
	d1 = await createTestD1();
	mailbox = createMailbox();
}, 30_000);

afterAll(async () => {
	await d1.dispose();
});

beforeEach(async () => {
	await flushWaitUntil();
	await resetAdminTables(d1.db);
	mailbox.clear();
	mailbox.failing = false;
});

function withTempRoute<T>(route: AdminRoute, fn: () => Promise<T>): Promise<T> {
	ADMIN_ROUTES.push(route);
	return fn().finally(() => {
		const idx = ADMIN_ROUTES.indexOf(route);
		if (idx !== -1) ADMIN_ROUTES.splice(idx, 1);
	});
}

describe('handleAdminRequest (despachador)', () => {
	it('sin llave, llave incorrecta y ruta inexistente devuelven el mismo 404 byte a byte', async () => {
		const deps = adminDeps(d1, mailbox);
		const noAuth = await handleAdminRequest(deps, adminRequest('GET', '/clients', { token: null }));
		const wrongAuth = await handleAdminRequest(
			deps,
			adminRequest('GET', '/clients', { token: 'incorrecta' })
		);
		const unknownRoute = await handleAdminRequest(deps, adminRequest('GET', '/no-existe'));
		const badEncoding = await handleAdminRequest(deps, adminRequest('GET', '/%E0%A4%A'));

		expect(noAuth.status).toBe(404);
		expect(wrongAuth.status).toBe(404);
		expect(unknownRoute.status).toBe(404);
		expect(badEncoding.status).toBe(404);

		const textNoAuth = await noAuth.text();
		expect(await wrongAuth.text()).toBe(textNoAuth);
		expect(await unknownRoute.text()).toBe(textNoAuth);
		expect(await badEncoding.text()).toBe(textNoAuth);
		expect(noAuth.headers.get('content-type')).toBe('application/json; charset=utf-8');
		expect(JSON.parse(textNoAuth)).toMatchObject({ error: 'not_found' });
	});

	it('responde 405 con cabecera Allow cuando el método no coincide en una ruta existente', async () => {
		const deps = adminDeps(d1, mailbox);
		const route: AdminRoute = {
			method: 'POST',
			pattern: ['_tmp-method'],
			bodySchema: emptyBodySchema,
			handler: () => Promise.resolve({ status: 204 })
		};
		await withTempRoute(route, async () => {
			const res = await handleAdminRequest(deps, adminRequest('GET', '/_tmp-method'));
			expect(res.status).toBe(405);
			expect(res.headers.get('allow')).toBe('POST');
			expect(await res.json()).toMatchObject({ error: 'method_not_allowed' });
		});
	});

	it('responde 413 cuando el cuerpo supera 16 KiB sin ejecutar el manejador', async () => {
		const deps = adminDeps(d1, mailbox);
		const spy = vi.fn(() => Promise.resolve({ status: 204 }));
		const route: AdminRoute = {
			method: 'POST',
			pattern: ['_tmp-large'],
			bodySchema: renameBodySchema,
			handler: spy
		};
		await withTempRoute(route, async () => {
			const big = JSON.stringify({ name: 'a'.repeat(MAX_ADMIN_BODY_BYTES + 1024) });
			const res = await handleAdminRequest(
				deps,
				adminRequest('POST', '/_tmp-large', { rawBody: big })
			);
			expect(res.status).toBe(413);
			expect(await res.json()).toMatchObject({ error: 'payload_too_large' });
			expect(spy).not.toHaveBeenCalled();
		});
	});

	it('responde 400 invalid_body con detail en español para JSON inválido o fuera del esquema', async () => {
		const deps = adminDeps(d1, mailbox);
		const route: AdminRoute = {
			method: 'POST',
			pattern: ['_tmp-body'],
			bodySchema: renameBodySchema,
			handler: () => Promise.resolve({ status: 204 })
		};
		await withTempRoute(route, async () => {
			const badJson = await handleAdminRequest(
				deps,
				adminRequest('POST', '/_tmp-body', { rawBody: '{no-es-json' })
			);
			expect(badJson.status).toBe(400);
			expect(await badJson.json()).toMatchObject({
				error: 'invalid_body',
				detail: [{ path: '', message: 'el cuerpo no es JSON válido' }]
			});

			const badSchema = await handleAdminRequest(
				deps,
				adminRequest('POST', '/_tmp-body', { body: { name: '' } })
			);
			expect(badSchema.status).toBe(400);
			const parsed = await badSchema.json<{ error: string; detail: Array<{ path: string }> }>();
			expect(parsed.error).toBe('invalid_body');
			expect(parsed.detail[0]?.path).toBe('name');
		});
	});

	it('acepta cuerpo vacío o {} en rutas sin datos', async () => {
		const deps = adminDeps(d1, mailbox);
		const route: AdminRoute = {
			method: 'POST',
			pattern: ['_tmp-empty'],
			bodySchema: emptyBodySchema,
			handler: () => Promise.resolve({ status: 204 })
		};
		await withTempRoute(route, async () => {
			const resEmpty = await handleAdminRequest(
				deps,
				adminRequest('POST', '/_tmp-empty', { rawBody: '' })
			);
			expect(resEmpty.status).toBe(204);

			const resObj = await handleAdminRequest(
				deps,
				adminRequest('POST', '/_tmp-empty', { body: {} })
			);
			expect(resObj.status).toBe(204);
		});
	});

	it('ante una excepción inesperada responde 500 y console.error nunca contiene la llave', async () => {
		const deps = adminDeps(d1, mailbox);
		const route: AdminRoute = {
			method: 'POST',
			pattern: ['_tmp-boom'],
			bodySchema: emptyBodySchema,
			handler: () => Promise.reject(new Error('fallo de prueba con correo ana@example.com'))
		};
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			await withTempRoute(route, async () => {
				const res = await handleAdminRequest(deps, adminRequest('POST', '/_tmp-boom'));
				expect(res.status).toBe(500);
				expect(await res.json()).toMatchObject({ error: 'internal_error' });
			});
			expect(errorSpy).toHaveBeenCalledTimes(1);
			const logged = errorSpy.mock.calls.flat().map(String).join(' ');
			expect(logged).not.toContain(ADMIN_TEST_TOKEN);
			expect(logged).not.toContain('ana@example.com');
		} finally {
			errorSpy.mockRestore();
		}
	});
});

describe('/api/admin/admins/:email (US1)', () => {
	it('acepta correo con + codificado en la ruta y permite dar y quitar admin', async () => {
		const deps = adminDeps(d1, mailbox);
		const email = 'ana+admin@example.com';
		const encoded = encodeURIComponent(email);

		const putRes = await handleAdminRequest(deps, adminRequest('PUT', `/admins/${encoded}`));
		expect(putRes.status).toBe(200);
		expect(await putRes.json()).toEqual({
			user: { email, isAdmin: true },
			userCreated: true,
			changed: true
		});

		const delRes = await handleAdminRequest(deps, adminRequest('DELETE', `/admins/${encoded}`));
		expect(delRes.status).toBe(200);
		expect(await delRes.json()).toEqual({
			user: { email, isAdmin: false },
			changed: true
		});
	});

	it('correo inválido da 400 invalid_email y DELETE de inexistente da 404 user_not_found', async () => {
		const deps = adminDeps(d1, mailbox);
		const bad = await handleAdminRequest(deps, adminRequest('PUT', '/admins/no-es-correo'));
		expect(bad.status).toBe(400);
		expect(await bad.json()).toMatchObject({ error: 'invalid_email' });

		const missing = await handleAdminRequest(
			deps,
			adminRequest('DELETE', `/admins/${encodeURIComponent('nadie@example.com')}`)
		);
		expect(missing.status).toBe(404);
		expect(await missing.json()).toMatchObject({ error: 'user_not_found' });
	});
});

describe('/api/admin/clients y /projects (US2)', () => {
	it('crea y renombra clientes y proyectos, y devuelve 409 y 400 con detail en español', async () => {
		const deps = adminDeps(d1, mailbox);

		const c1 = await handleAdminRequest(
			deps,
			adminRequest('POST', '/clients', { body: { slug: 'ejemplo', name: 'Ejemplo SA' } })
		);
		expect(c1.status).toBe(201);
		expect(await c1.json()).toMatchObject({
			client: { slug: 'ejemplo', name: 'Ejemplo SA' }
		});

		const dup = await handleAdminRequest(
			deps,
			adminRequest('POST', '/clients', { body: { slug: 'ejemplo', name: 'Otro' } })
		);
		expect(dup.status).toBe(409);
		expect(await dup.json()).toMatchObject({ error: 'client_exists' });

		const cRename = await handleAdminRequest(
			deps,
			adminRequest('PATCH', '/clients/ejemplo', { body: { name: 'Ejemplo S.A.' } })
		);
		expect(cRename.status).toBe(200);
		expect(await cRename.json()).toMatchObject({
			client: { slug: 'ejemplo', name: 'Ejemplo S.A.' },
			previousName: 'Ejemplo SA',
			changed: true
		});

		const p1 = await handleAdminRequest(
			deps,
			adminRequest('POST', '/projects', {
				body: { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' }
			})
		);
		expect(p1.status).toBe(201);
		expect(await p1.json()).toMatchObject({
			project: { slug: 'tienda', clientSlug: 'ejemplo', status: 'active' }
		});

		const pRename = await handleAdminRequest(
			deps,
			adminRequest('PATCH', '/projects/tienda', { body: { name: 'Tienda en línea' } })
		);
		expect(pRename.status).toBe(200);
		expect(await pRename.json()).toMatchObject({
			project: { slug: 'tienda', name: 'Tienda en línea' },
			previousName: 'Tienda',
			changed: { status: false, name: true }
		});

		const pFinish = await handleAdminRequest(
			deps,
			adminRequest('PATCH', '/projects/tienda', { body: { status: 'finished' } })
		);
		expect(pFinish.status).toBe(200);
		expect(await pFinish.json()).toMatchObject({
			project: { slug: 'tienda', status: 'finished' },
			changed: { status: true, name: false }
		});

		const bad = await handleAdminRequest(
			deps,
			adminRequest('POST', '/clients', { body: { slug: 'MAL', name: '' } })
		);
		expect(bad.status).toBe(400);
		const badJson = await bad.json<{
			error: string;
			detail: Array<{ path: string; message: string }>;
		}>();
		expect(badJson.error).toBe('invalid_body');
		expect(badJson.detail.length).toBeGreaterThanOrEqual(2);
	});
});

describe('/api/admin/projects/:slug/members (US3)', () => {
	it('invita (201 nuevo, 200 repetido), quita (204) y traduce errores al español', async () => {
		const deps = adminDeps(d1, mailbox);
		await handleAdminRequest(
			deps,
			adminRequest('POST', '/clients', { body: { slug: 'ejemplo', name: 'Ejemplo' } })
		);
		await handleAdminRequest(
			deps,
			adminRequest('POST', '/projects', {
				body: { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' }
			})
		);

		const inv1 = await handleAdminRequest(
			deps,
			adminRequest('POST', '/projects/tienda/members', { body: { email: 'cli@example.com' } })
		);
		expect(inv1.status).toBe(201);
		expect(await inv1.json()).toEqual({
			email: 'cli@example.com',
			userCreated: true,
			membershipCreated: true,
			notified: true
		});

		const inv2 = await handleAdminRequest(
			deps,
			adminRequest('POST', '/projects/tienda/members', { body: { email: 'cli@example.com' } })
		);
		expect(inv2.status).toBe(200);
		expect(await inv2.json()).toMatchObject({ membershipCreated: false, notified: false });

		const badEmail = await handleAdminRequest(
			deps,
			adminRequest('POST', '/projects/tienda/members', { body: { email: 'mal' } })
		);
		expect(badEmail.status).toBe(400);
		expect(await badEmail.json()).toMatchObject({
			error: 'invalid_email',
			message: 'El correo no tiene un formato válido.'
		});

		const noProj = await handleAdminRequest(
			deps,
			adminRequest('POST', '/projects/otro/members', { body: { email: 'cli@example.com' } })
		);
		expect(noProj.status).toBe(404);
		expect(await noProj.json()).toMatchObject({
			error: 'project_not_found',
			message: 'El proyecto no existe.'
		});

		const del = await handleAdminRequest(
			deps,
			adminRequest('DELETE', `/projects/tienda/members/${encodeURIComponent('cli@example.com')}`)
		);
		expect(del.status).toBe(204);

		const delAgain = await handleAdminRequest(
			deps,
			adminRequest('DELETE', `/projects/tienda/members/${encodeURIComponent('cli@example.com')}`)
		);
		expect(delAgain.status).toBe(404);
		expect(await delAgain.json()).toMatchObject({ error: 'member_not_found' });
	});
});

describe('/api/admin/projects/:slug/tokens y /tokens/:id (US4)', () => {
	it('crea token (201) y lo revoca (200 con changed true y luego false)', async () => {
		const deps = adminDeps(d1, mailbox);
		await handleAdminRequest(
			deps,
			adminRequest('POST', '/clients', { body: { slug: 'ejemplo', name: 'Ejemplo' } })
		);
		await handleAdminRequest(
			deps,
			adminRequest('POST', '/projects', {
				body: { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' }
			})
		);

		const createdRes = await handleAdminRequest(
			deps,
			adminRequest('POST', '/projects/tienda/tokens')
		);
		expect(createdRes.status).toBe(201);
		const created = await createdRes.json<{ id: string; token: string; otherActive: number }>();
		expect(created.token).toMatch(/^avn_/);
		expect(created.otherActive).toBe(0);

		const rev1 = await handleAdminRequest(deps, adminRequest('DELETE', `/tokens/${created.id}`));
		expect(rev1.status).toBe(200);
		expect(await rev1.json()).toMatchObject({ changed: true, token: { id: created.id } });

		const rev2 = await handleAdminRequest(deps, adminRequest('DELETE', `/tokens/${created.id}`));
		expect(rev2.status).toBe(200);
		expect(await rev2.json()).toMatchObject({ changed: false });
	});
});

describe('consultas GET /clients, /members, /tokens (US8)', () => {
	it('devuelve clientes, miembros y tokens en JSON sin exponer el token completo', async () => {
		const deps = adminDeps(d1, mailbox);
		await handleAdminRequest(
			deps,
			adminRequest('POST', '/clients', { body: { slug: 'ejemplo', name: 'Ejemplo' } })
		);
		await handleAdminRequest(
			deps,
			adminRequest('POST', '/projects', {
				body: { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' }
			})
		);
		await handleAdminRequest(
			deps,
			adminRequest('POST', '/projects/tienda/members', { body: { email: 'cli@example.com' } })
		);
		const tokRes = await handleAdminRequest(deps, adminRequest('POST', '/projects/tienda/tokens'));
		const { token } = await tokRes.json<{ token: string }>();

		const clientsRes = await handleAdminRequest(deps, adminRequest('GET', '/clients'));
		expect(clientsRes.status).toBe(200);
		expect(await clientsRes.json()).toMatchObject({
			clients: [{ slug: 'ejemplo', projects: [{ slug: 'tienda', memberCount: 1 }] }]
		});

		const membersRes = await handleAdminRequest(
			deps,
			adminRequest('GET', '/projects/tienda/members')
		);
		expect(membersRes.status).toBe(200);
		expect(await membersRes.json()).toMatchObject({
			members: [{ email: 'cli@example.com', isAdmin: false, verified: false }]
		});

		const tokensRes = await handleAdminRequest(
			deps,
			adminRequest('GET', '/projects/tienda/tokens')
		);
		expect(tokensRes.status).toBe(200);
		const tokensText = await tokensRes.text();
		expect(tokensText).not.toContain(token);
		expect(JSON.parse(tokensText)).toMatchObject({
			tokens: [{ prefix: token.slice(0, 6), revokedAt: null }]
		});
	});
});

describe('POST /projects/:slug/specs/:specId/reset (US6)', () => {
	it('responde 404 spec_state_not_found cuando no hay estado guardado y 404 project_not_found si no existe el proyecto', async () => {
		const deps = adminDeps(d1, mailbox);
		await handleAdminRequest(
			deps,
			adminRequest('POST', '/clients', { body: { slug: 'ejemplo', name: 'Ejemplo' } })
		);
		await handleAdminRequest(
			deps,
			adminRequest('POST', '/projects', {
				body: { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' }
			})
		);

		const noState = await handleAdminRequest(
			deps,
			adminRequest('POST', '/projects/tienda/specs/001-setup/reset')
		);
		expect(noState.status).toBe(404);
		expect(await noState.json()).toMatchObject({ error: 'spec_state_not_found' });

		const noProj = await handleAdminRequest(
			deps,
			adminRequest('POST', '/projects/otro/specs/001-setup/reset')
		);
		expect(noProj.status).toBe(404);
		expect(await noProj.json()).toMatchObject({ error: 'project_not_found' });
	});
});

function samplePathFor(pattern: readonly string[]): string {
	const map: Record<string, string> = {
		':slug': 'tienda',
		':email': encodeURIComponent('cli@example.com'),
		':id': 'tok-1',
		':specId': '001-base'
	};
	return '/' + pattern.map((seg) => map[seg] ?? seg).join('/');
}

describe('frontera de la llave en todas las rutas (US7)', () => {
	it('toda ruta en ADMIN_ROUTES sin llave, con llave incorrecta o con ADMIN_TOKEN vacío da el mismo 404 y no cambia nada (T056)', async () => {
		const deps = adminDeps(d1, mailbox);
		const emptyTokenDeps = adminDeps(d1, mailbox, undefined, '');

		const reference = await handleAdminRequest(deps, adminRequest('GET', '/ruta-inexistente'));
		const expectedBody = await reference.text();
		expect(reference.status).toBe(404);

		const before = await countAllRows(d1.db);
		expect(ADMIN_ROUTES.length).toBeGreaterThanOrEqual(8);

		for (const route of ADMIN_ROUTES) {
			const path = samplePathFor(route.pattern);
			const noAuth = await handleAdminRequest(
				deps,
				adminRequest(route.method, path, { token: null })
			);
			const wrongAuth = await handleAdminRequest(
				deps,
				adminRequest(route.method, path, { token: 'incorrecta' })
			);
			const emptyCfg = await handleAdminRequest(
				emptyTokenDeps,
				adminRequest(route.method, path, { token: ADMIN_TEST_TOKEN })
			);

			expect(noAuth.status, `${route.method} ${path} sin llave`).toBe(404);
			expect(await noAuth.text()).toBe(expectedBody);
			expect(wrongAuth.status, `${route.method} ${path} llave mala`).toBe(404);
			expect(await wrongAuth.text()).toBe(expectedBody);
			expect(emptyCfg.status, `${route.method} ${path} config vacía`).toBe(404);
			expect(await emptyCfg.text()).toBe(expectedBody);
		}

		expect(await countAllRows(d1.db)).toEqual(before);
	});

	it('la sesión de un miembro no admin recibe el mismo 404 en todas las rutas sin cambiar la base (T057)', async () => {
		const deps = adminDeps(d1, mailbox);
		await handleAdminRequest(
			deps,
			adminRequest('POST', '/clients', { body: { slug: 'ejemplo', name: 'Ejemplo' } })
		);
		await handleAdminRequest(
			deps,
			adminRequest('POST', '/projects', {
				body: { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' }
			})
		);
		await handleAdminRequest(
			deps,
			adminRequest('POST', '/projects/tienda/members', { body: { email: 'viewer@example.com' } })
		);

		const h = createLoginHarness(d1.db, mailbox);
		const ip = nextIp();
		await requestCode({ ...h, email: 'viewer@example.com', ip, headers: formHeaders(ip) });
		await flushWaitUntil();
		const code = mailbox.lastCodeFor('viewer@example.com')!;
		const ver = await verifyCode({
			...h,
			email: 'viewer@example.com',
			code,
			ip,
			headers: formHeaders(ip)
		});
		if (ver.status !== 'ok') throw new Error('login fallido');
		const cookie = cookieHeaderFrom(ver.headers);

		const reference = await handleAdminRequest(deps, adminRequest('GET', '/ruta-inexistente'));
		const expectedBody = await reference.text();
		const before = await countAllRows(d1.db);

		for (const route of ADMIN_ROUTES) {
			const path = samplePathFor(route.pattern);
			const res = await handleAdminRequest(
				deps,
				adminRequest(route.method, path, { token: null, headers: { cookie } })
			);
			expect(res.status, `${route.method} ${path} con cookie viewer`).toBe(404);
			expect(await res.text()).toBe(expectedBody);
		}

		expect(await countAllRows(d1.db)).toEqual(before);
	});

	it('los registros nunca contienen la llave, el token en claro ni el correo completo (T058, FR-022)', async () => {
		const deps = adminDeps(d1, mailbox);
		await handleAdminRequest(
			deps,
			adminRequest('POST', '/clients', { body: { slug: 'ejemplo', name: 'Ejemplo' } })
		);
		await handleAdminRequest(
			deps,
			adminRequest('POST', '/projects', {
				body: { clientSlug: 'ejemplo', slug: 'tienda', name: 'Tienda' }
			})
		);

		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
		try {
			const tokRes = await handleAdminRequest(
				deps,
				adminRequest('POST', '/projects/tienda/tokens')
			);
			const { token } = await tokRes.json<{ token: string }>();

			mailbox.failing = true;
			await handleAdminRequest(
				deps,
				adminRequest('POST', '/projects/tienda/members', {
					body: { email: 'secreto-cliente@example.com' }
				})
			);

			const boomRoute: AdminRoute = {
				method: 'POST',
				pattern: ['_tmp-log-check'],
				bodySchema: emptyBodySchema,
				handler: () => Promise.reject(new Error('error con correo secreto-cliente@example.com'))
			};
			await withTempRoute(boomRoute, async () => {
				const res = await handleAdminRequest(deps, adminRequest('POST', '/_tmp-log-check'));
				expect(res.status).toBe(500);
			});

			const allLogs = [...errorSpy.mock.calls, ...logSpy.mock.calls].flat().map(String).join(' ');
			expect(allLogs).not.toContain(ADMIN_TEST_TOKEN);
			expect(allLogs).not.toContain(token);
			expect(allLogs).not.toContain('secreto-cliente@example.com');
		} finally {
			errorSpy.mockRestore();
			logSpy.mockRestore();
		}
	});
});
