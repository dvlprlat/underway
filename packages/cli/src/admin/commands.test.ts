import { describe, expect, it, vi } from 'vitest';
import { defaultDeps, run } from '../index.ts';
import { formatAdminErrorResult, runAdmin } from './commands.ts';

const inputUrl = (input: RequestInfo | URL): string =>
	typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

describe('runAdmin (manejo común)', () => {
	it('sin AVANCES_ADMIN_TOKEN devuelve código 1 y no llama a fetch', async () => {
		const fakeFetch = vi.fn<typeof fetch>();
		const res = await runAdmin({ ...defaultDeps(), env: {}, fetch: fakeFetch }, { kind: 'noop' });
		expect(res.code).toBe(1);
		expect(res.stderr).toContain('Falta AVANCES_ADMIN_TOKEN');
		expect(fakeFetch).not.toHaveBeenCalled();
	});

	it('formatea errores del portal con detail en líneas separadas', () => {
		const res = formatAdminErrorResult(
			{
				kind: 'http-error',
				ok: false,
				status: 400,
				body: {
					error: 'invalid_body',
					message: 'Los datos enviados no son válidos.',
					detail: [
						{ path: 'slug', message: 'solo minúsculas' },
						{ path: 'name', message: 'no puede estar vacío' }
					]
				}
			},
			'https://avances.astel.mx'
		);
		expect(res.code).toBe(1);
		expect(res.stderr).toContain('Error (invalid_body): Los datos enviados no son válidos.');
		expect(res.stderr).toContain('slug: solo minúsculas');
		expect(res.stderr).toContain('name: no puede estar vacío');
	});

	it('en 404 not_found agrega la línea de ayuda con la URL usada', () => {
		const res = formatAdminErrorResult(
			{
				kind: 'http-error',
				ok: false,
				status: 404,
				body: {
					error: 'not_found',
					message: 'No encontrado. Revisa AVANCES_ADMIN_TOKEN y AVANCES_URL.'
				}
			},
			'http://localhost:5173'
		);
		expect(res.code).toBe(1);
		expect(res.stderr).toContain('Error (not_found):');
		expect(res.stderr).toContain(
			'Revisa AVANCES_ADMIN_TOKEN y AVANCES_URL (http://localhost:5173)'
		);
	});

	it('formatea errores de red y respuestas inesperadas', () => {
		const net = formatAdminErrorResult(
			{ kind: 'network', cause: 'sin respuesta en 30 s' },
			'https://avances.astel.mx',
			{ tokenCreateHint: true }
		);
		expect(net.code).toBe(1);
		expect(net.stderr).toContain('No se pudo contactar al portal en https://avances.astel.mx');
		expect(net.stderr).toContain('admin token listar');

		const unexpected = formatAdminErrorResult(
			{ kind: 'unexpected', status: 502 },
			'https://avances.astel.mx'
		);
		expect(unexpected.code).toBe(1);
		expect(unexpected.stderr).toContain('Respuesta inesperada del portal (HTTP 502)');
	});
});

describe('admin usuario admin (US1)', () => {
	it('envía PUT con el correo codificado e imprime la guía para entrar', async () => {
		const calls: Array<{ url: string; method: string | undefined }> = [];
		const fakeFetch: typeof fetch = (input, init) => {
			calls.push({ url: inputUrl(input), method: init?.method });
			return Promise.resolve(
				new Response(
					JSON.stringify({
						user: { email: 'ana+1@example.com', isAdmin: true },
						userCreated: true,
						changed: true
					}),
					{ status: 200 }
				)
			);
		};
		const res = await run(['admin', 'usuario', 'admin', '--email', 'Ana+1@Example.com'], {
			env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
			fetch: fakeFetch
		});
		expect(res.code).toBe(0);
		expect(calls).toEqual([
			{ url: 'https://avances.astel.mx/api/admin/admins/ana%2B1%40example.com', method: 'PUT' }
		]);
		expect(res.stdout).toContain('ana+1@example.com');
		expect(res.stdout).toContain('cuenta creada');
		expect(res.stdout).toContain(
			'Para entrar: abre https://avances.astel.mx/login y pide tu código.'
		);
	});

	it('con --quitar envía DELETE y "ya era administrador" sale con código 0', async () => {
		const methods: string[] = [];
		const fakeFetch: typeof fetch = (_input, init) => {
			methods.push(init?.method ?? '');
			if (init?.method === 'DELETE') {
				return Promise.resolve(
					new Response(
						JSON.stringify({ user: { email: 'ana@example.com', isAdmin: false }, changed: true }),
						{ status: 200 }
					)
				);
			}
			return Promise.resolve(
				new Response(
					JSON.stringify({
						user: { email: 'ana@example.com', isAdmin: true },
						userCreated: false,
						changed: false
					}),
					{ status: 200 }
				)
			);
		};

		const existing = await run(['admin', 'usuario', 'admin', '--email', 'ana@example.com'], {
			env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
			fetch: fakeFetch
		});
		expect(existing.code).toBe(0);
		expect(existing.stdout).toContain('ya era administrador');

		const revoked = await run(
			['admin', 'usuario', 'admin', '--email', 'ana@example.com', '--quitar'],
			{
				env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
				fetch: fakeFetch
			}
		);
		expect(revoked.code).toBe(0);
		expect(revoked.stdout).toContain('ya no es administrador');
		expect(methods).toEqual(['PUT', 'DELETE']);
	});

	it('correo inválido falla por uso sin llamar a fetch', async () => {
		const fakeFetch = vi.fn<typeof fetch>();
		const res = await run(['admin', 'usuario', 'admin', '--email', 'no-valido'], {
			env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
			fetch: fakeFetch
		});
		expect(res.code).toBe(1);
		expect(res.stderr).toContain('Uso de administración');
		expect(fakeFetch).not.toHaveBeenCalled();
	});
});

describe('admin cliente y proyecto crear/renombrar (US2)', () => {
	it('cliente crear y cliente renombrar envían POST/PATCH y muestran el resumen', async () => {
		const calls: Array<{ url: string; method: string; body: unknown }> = [];
		const fakeFetch: typeof fetch = (input, init) => {
			const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
			calls.push({ url: inputUrl(input), method: init?.method ?? 'GET', body });
			if (init?.method === 'POST') {
				return Promise.resolve(
					new Response(JSON.stringify({ client: { slug: 'ejemplo', name: 'Ejemplo SA' } }), {
						status: 201
					})
				);
			}
			return Promise.resolve(
				new Response(
					JSON.stringify({
						client: { slug: 'ejemplo', name: 'Ejemplo S.A.' },
						previousName: 'Ejemplo SA',
						changed: true
					}),
					{ status: 200 }
				)
			);
		};

		const created = await run(
			['admin', 'cliente', 'crear', '--slug', 'ejemplo', '--nombre', 'Ejemplo SA'],
			{
				env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
				fetch: fakeFetch
			}
		);
		expect(created.code).toBe(0);
		expect(created.stdout).toContain('ejemplo · Ejemplo SA');

		const renamed = await run(
			['admin', 'cliente', 'renombrar', '--cliente', 'ejemplo', '--nombre', 'Ejemplo S.A.'],
			{
				env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
				fetch: fakeFetch
			}
		);
		expect(renamed.code).toBe(0);
		expect(renamed.stdout).toContain('«Ejemplo SA» → «Ejemplo S.A.»');
		expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
			'POST https://avances.astel.mx/api/admin/clients',
			'PATCH https://avances.astel.mx/api/admin/clients/ejemplo'
		]);
	});

	it('proyecto crear y proyecto renombrar envían POST/PATCH y sugieren el siguiente paso', async () => {
		const fakeFetch: typeof fetch = (_input, init) => {
			if (init?.method === 'POST') {
				return Promise.resolve(
					new Response(
						JSON.stringify({
							project: { slug: 'tienda', name: 'Tienda', clientSlug: 'ejemplo', status: 'active' }
						}),
						{ status: 201 }
					)
				);
			}
			return Promise.resolve(
				new Response(
					JSON.stringify({
						project: { slug: 'tienda', name: 'Tienda en línea', clientSlug: 'ejemplo' },
						previousName: 'Tienda',
						changed: { status: false, name: true }
					}),
					{ status: 200 }
				)
			);
		};

		const created = await run(
			[
				'admin',
				'proyecto',
				'crear',
				'--cliente',
				'ejemplo',
				'--slug',
				'tienda',
				'--nombre',
				'Tienda'
			],
			{
				env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
				fetch: fakeFetch
			}
		);
		expect(created.code).toBe(0);
		expect(created.stdout).toContain('tienda · Tienda');
		expect(created.stdout).toContain('admin invitar');
		expect(created.stdout).toContain('admin token crear');

		const renamed = await run(
			['admin', 'proyecto', 'renombrar', '--proyecto', 'tienda', '--nombre', 'Tienda en línea'],
			{
				env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
				fetch: fakeFetch
			}
		);
		expect(renamed.code).toBe(0);
		expect(renamed.stdout).toContain('«Tienda» → «Tienda en línea»');
	});

	it('valida slug y nombre antes de contactar al portal', async () => {
		const fakeFetch = vi.fn<typeof fetch>();
		const badSlug = await run(['admin', 'cliente', 'crear', '--slug', 'MAL', '--nombre', 'Ok'], {
			env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
			fetch: fakeFetch
		});
		expect(badSlug.code).toBe(1);
		expect(badSlug.stderr).toContain('--slug');

		const badName = await run(
			['admin', 'proyecto', 'renombrar', '--proyecto', 'tienda', '--nombre', '   '],
			{
				env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
				fetch: fakeFetch
			}
		);
		expect(badName.code).toBe(1);
		expect(badName.stderr).toContain('--nombre');
		expect(fakeFetch).not.toHaveBeenCalled();
	});
});

describe('admin invitar y quitar (US3)', () => {
	it('muestra cuenta creada, membresía nueva, aviso enviado y advertencia si notified es false', async () => {
		let call = 0;
		const fakeFetch: typeof fetch = () => {
			call += 1;
			if (call === 1) {
				return Promise.resolve(
					new Response(
						JSON.stringify({
							email: 'cli@example.com',
							userCreated: true,
							membershipCreated: true,
							notified: true
						}),
						{ status: 201 }
					)
				);
			}
			if (call === 2) {
				return Promise.resolve(
					new Response(
						JSON.stringify({
							email: 'sinaviso@example.com',
							userCreated: true,
							membershipCreated: true,
							notified: false
						}),
						{ status: 201 }
					)
				);
			}
			return Promise.resolve(
				new Response(
					JSON.stringify({
						email: 'cli@example.com',
						userCreated: false,
						membershipCreated: false,
						notified: false
					}),
					{ status: 200 }
				)
			);
		};

		const ok = await run(
			['admin', 'invitar', '--proyecto', 'tienda', '--email', 'cli@example.com'],
			{
				env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
				fetch: fakeFetch
			}
		);
		expect(ok.code).toBe(0);
		expect(ok.stdout).toContain('Cuenta creada');
		expect(ok.stdout).toContain('Aviso enviado');

		const warn = await run(
			['admin', 'invitar', '--proyecto', 'tienda', '--email', 'sinaviso@example.com'],
			{
				env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
				fetch: fakeFetch
			}
		);
		expect(warn.code).toBe(0);
		expect(warn.stdout).toContain('no se pudo enviar');
		expect(warn.stdout).toContain('https://avances.astel.mx/login');

		const dup = await run(
			['admin', 'invitar', '--proyecto', 'tienda', '--email', 'cli@example.com'],
			{
				env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
				fetch: fakeFetch
			}
		);
		expect(dup.code).toBe(0);
		expect(dup.stdout).toContain('Ya era miembro');
	});

	it('quitar envía DELETE con el correo codificado y confirma la baja', async () => {
		let capturedUrl = '';
		let capturedMethod = '';
		const fakeFetch: typeof fetch = (input, init) => {
			capturedUrl = inputUrl(input);
			capturedMethod = init?.method ?? '';
			return Promise.resolve(new Response(null, { status: 204 }));
		};
		const res = await run(
			['admin', 'quitar', '--proyecto', 'tienda', '--email', 'cli+1@example.com'],
			{
				env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
				fetch: fakeFetch
			}
		);
		expect(res.code).toBe(0);
		expect(capturedMethod).toBe('DELETE');
		expect(capturedUrl).toBe(
			'https://avances.astel.mx/api/admin/projects/tienda/members/cli%2B1%40example.com'
		);
		expect(res.stdout).toContain('ya no es miembro de tienda');
	});
});

describe('admin token crear y revocar (US4)', () => {
	it('token crear imprime el token en su propia línea, el aviso de otherActive y nota en error de red', async () => {
		const fakeFetch: typeof fetch = () =>
			Promise.resolve(
				new Response(
					JSON.stringify({
						id: 'tok-123',
						token: 'avn_secreto_unico',
						prefix: 'avn_se',
						createdAt: '2026-12-10T18:00:00Z',
						otherActive: 2
					}),
					{ status: 201 }
				)
			);
		const res = await run(['admin', 'token', 'crear', '--proyecto', 'tienda'], {
			env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
			fetch: fakeFetch
		});
		expect(res.code).toBe(0);
		expect(res.stdout.split('\n')[0]).toBe('avn_secreto_unico');
		expect(res.stdout).toContain('tok-123');
		expect(res.stdout).toContain('AVANCES_TOKEN');
		expect(res.stdout).toContain('push --all');
		expect(res.stdout).toContain('2 tokens vigentes');

		const netFail = await run(['admin', 'token', 'crear', '--proyecto', 'tienda'], {
			env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
			fetch: () => Promise.reject(new Error('ECONNRESET'))
		});
		expect(netFail.code).toBe(1);
		expect(netFail.stderr).toContain('admin token listar');
	});

	it('token revocar distingue recién revocado y ya revocado con código 0 en ambos', async () => {
		let n = 0;
		const fakeFetch: typeof fetch = () => {
			n += 1;
			return Promise.resolve(
				new Response(
					JSON.stringify({
						token: { id: 'tok-123', revokedAt: '2026-12-10T18:05:00Z' },
						changed: n === 1
					}),
					{ status: 200 }
				)
			);
		};
		const first = await run(['admin', 'token', 'revocar', '--id', 'tok-123'], {
			env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
			fetch: fakeFetch
		});
		expect(first.code).toBe(0);
		expect(first.stdout).toContain('Token revocado');

		const second = await run(['admin', 'token', 'revocar', '--id', 'tok-123'], {
			env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
			fetch: fakeFetch
		});
		expect(second.code).toBe(0);
		expect(second.stdout).toContain('Ya estaba revocado desde 2026-12-10 12:05');
	});
});

describe('admin proyecto estado (US5)', () => {
	it('traduce activo/terminado a active/finished y rechaza otros valores sin red', async () => {
		const bodies: unknown[] = [];
		const fakeFetch: typeof fetch = (_input, init) => {
			const parsed: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
			bodies.push(parsed);
			const status = (parsed as { status?: string }).status === 'finished' ? 'finished' : 'active';
			return Promise.resolve(
				new Response(
					JSON.stringify({
						project: {
							slug: 'tienda',
							status,
							closedAt: status === 'finished' ? '2026-12-10T18:05:00Z' : null
						},
						changed: { status: true, name: false }
					}),
					{ status: 200 }
				)
			);
		};

		const fin = await run(
			['admin', 'proyecto', 'estado', '--proyecto', 'tienda', '--estado', 'terminado'],
			{
				env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
				fetch: fakeFetch
			}
		);
		expect(fin.code).toBe(0);
		expect(fin.stdout).toContain('terminado (cierre 2026-12-10 12:05)');

		const act = await run(
			['admin', 'proyecto', 'estado', '--proyecto', 'tienda', '--estado', 'activo'],
			{
				env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
				fetch: fakeFetch
			}
		);
		expect(act.code).toBe(0);
		expect(act.stdout).toContain('activo');
		expect(bodies).toEqual([{ status: 'finished' }, { status: 'active' }]);

		const spy = vi.fn<typeof fetch>();
		const bad = await run(
			['admin', 'proyecto', 'estado', '--proyecto', 'tienda', '--estado', 'pausado'],
			{ env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' }, fetch: spy }
		);
		expect(bad.code).toBe(1);
		expect(bad.stderr).toContain('activo');
		expect(bad.stderr).toContain('terminado');
		expect(spy).not.toHaveBeenCalled();
	});
});

describe('consultas proyecto listar, miembros y token listar (US8)', () => {
	it('proyecto listar muestra clientes y proyectos o mensaje vacío', async () => {
		const emptyRes = await run(['admin', 'proyecto', 'listar'], {
			env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
			fetch: () => Promise.resolve(new Response(JSON.stringify({ clients: [] }), { status: 200 }))
		});
		expect(emptyRes.code).toBe(0);
		expect(emptyRes.stdout).toContain('No hay clientes todavía');

		const filledRes = await run(['admin', 'proyecto', 'listar'], {
			env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
			fetch: () =>
				Promise.resolve(
					new Response(
						JSON.stringify({
							clients: [
								{
									slug: 'ejemplo',
									name: 'Ejemplo S.A.',
									createdAt: '2026-12-10T18:00:00Z',
									projects: [
										{
											slug: 'tienda',
											name: 'Tienda',
											status: 'finished',
											closedAt: '2026-12-10T19:00:00Z',
											memberCount: 2,
											createdAt: '2026-12-10T18:00:00Z'
										}
									]
								}
							]
						}),
						{ status: 200 }
					)
				)
		});
		expect(filledRes.code).toBe(0);
		expect(filledRes.stdout).toContain('ejemplo · Ejemplo S.A.');
		expect(filledRes.stdout).toContain('tienda · Tienda · terminado 2026-12-10 13:00 · 2 miembros');
	});

	it('miembros formatea cada persona o avisa que no hay miembros', async () => {
		const emptyRes = await run(['admin', 'miembros', '--proyecto', 'tienda'], {
			env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
			fetch: () => Promise.resolve(new Response(JSON.stringify({ members: [] }), { status: 200 }))
		});
		expect(emptyRes.code).toBe(0);
		expect(emptyRes.stdout).toContain('El proyecto no tiene miembros');

		const res = await run(['admin', 'miembros', '--proyecto', 'tienda'], {
			env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
			fetch: () =>
				Promise.resolve(
					new Response(
						JSON.stringify({
							members: [
								{
									email: 'ana@example.com',
									isAdmin: true,
									verified: true,
									addedAt: '2026-12-10T18:00:00Z'
								}
							]
						}),
						{ status: 200 }
					)
				)
		});
		expect(res.code).toBe(0);
		expect(res.stdout).toContain('ana@example.com · desde 2026-12-10 12:00 · admin · ya entró');
	});

	it('token listar formatea vigente/revocado y último uso', async () => {
		const res = await run(['admin', 'token', 'listar', '--proyecto', 'tienda'], {
			env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
			fetch: () =>
				Promise.resolve(
					new Response(
						JSON.stringify({
							tokens: [
								{
									id: 'tok-2',
									prefix: 'avn_ab',
									createdAt: '2026-12-10T18:00:00Z',
									lastUsedAt: null,
									revokedAt: null
								},
								{
									id: 'tok-1',
									prefix: 'avn_cd',
									createdAt: '2026-12-09T18:00:00Z',
									lastUsedAt: '2026-12-10T18:05:00Z',
									revokedAt: '2026-12-10T19:00:00Z'
								}
							]
						}),
						{ status: 200 }
					)
				)
		});
		expect(res.code).toBe(0);
		expect(res.stdout).toContain(
			'tok-2 · avn_ab… · creado 2026-12-10 12:00 · último uso nunca · vigente'
		);
		expect(res.stdout).toContain(
			'tok-1 · avn_cd… · creado 2026-12-09 12:00 · último uso 2026-12-10 12:05 · revocado 2026-12-10 13:00'
		);
	});
});

describe('admin spec reiniciar (US6)', () => {
	it('envía POST a /projects/:slug/specs/:id/reset y confirma el reinicio', async () => {
		let captured = '';
		const res = await run(
			['admin', 'spec', 'reiniciar', '--proyecto', 'tienda', '--spec', '001-setup'],
			{
				env: { AVANCES_ADMIN_TOKEN: 'llave', AVANCES_URL: 'https://avances.astel.mx' },
				fetch: (input, init) => {
					captured = `${init?.method ?? 'GET'} ${inputUrl(input)}`;
					return Promise.resolve(new Response(null, { status: 204 }));
				}
			}
		);
		expect(res.code).toBe(0);
		expect(captured).toBe(
			'POST https://avances.astel.mx/api/admin/projects/tienda/specs/001-setup/reset'
		);
		expect(res.stdout).toContain('Avance de 001-setup borrado');
		expect(ADMIN_COMMAND_CASES).toHaveLength(14);
	});
});

// Tabla de todos los comandos admin implementados (T059, T060; crece hasta los 14 comandos).
const ADMIN_COMMAND_CASES: ReadonlyArray<readonly string[]> = [
	['admin', 'usuario', 'admin', '--email', 'ana@example.com'],
	['admin', 'cliente', 'crear', '--slug', 'ejemplo', '--nombre', 'Ejemplo'],
	['admin', 'cliente', 'renombrar', '--cliente', 'ejemplo', '--nombre', 'Ejemplo 2'],
	['admin', 'proyecto', 'crear', '--cliente', 'ejemplo', '--slug', 'tienda', '--nombre', 'Tienda'],
	['admin', 'proyecto', 'renombrar', '--proyecto', 'tienda', '--nombre', 'Tienda 2'],
	['admin', 'proyecto', 'estado', '--proyecto', 'tienda', '--estado', 'terminado'],
	['admin', 'proyecto', 'listar'],
	['admin', 'invitar', '--proyecto', 'tienda', '--email', 'cli@example.com'],
	['admin', 'quitar', '--proyecto', 'tienda', '--email', 'cli@example.com'],
	['admin', 'miembros', '--proyecto', 'tienda'],
	['admin', 'token', 'crear', '--proyecto', 'tienda'],
	['admin', 'token', 'listar', '--proyecto', 'tienda'],
	['admin', 'token', 'revocar', '--id', 'tok-123'],
	['admin', 'spec', 'reiniciar', '--proyecto', 'tienda', '--spec', '001-setup']
];

describe('seguridad de la llave en todos los comandos admin (US7)', () => {
	it('ningún comando llama a fetch si falta AVANCES_ADMIN_TOKEN (T059)', async () => {
		const fakeFetch = vi.fn<typeof fetch>();
		for (const args of ADMIN_COMMAND_CASES) {
			const res = await run(args, { env: {}, fetch: fakeFetch });
			expect(res.code, args.join(' ')).toBe(1);
			expect(res.stderr, args.join(' ')).toContain('Falta AVANCES_ADMIN_TOKEN');
		}
		expect(fakeFetch).not.toHaveBeenCalled();
	});

	it('ni stdout ni stderr contienen la llave ante error de red o 404 (T060)', async () => {
		const secret = 'llave-secreta-super-sensible-xyz-987';
		for (const args of ADMIN_COMMAND_CASES) {
			const netRes = await run(args, {
				env: { AVANCES_ADMIN_TOKEN: secret, AVANCES_URL: 'https://avances.astel.mx' },
				fetch: () => Promise.reject(new Error(`fallo con ${secret}`))
			});
			expect(netRes.code, args.join(' ')).toBe(1);
			expect(netRes.stdout).not.toContain(secret);
			expect(netRes.stderr).not.toContain(secret);

			const notFoundRes = await run(args, {
				env: { AVANCES_ADMIN_TOKEN: secret, AVANCES_URL: 'https://avances.astel.mx' },
				fetch: () =>
					Promise.resolve(
						new Response(
							JSON.stringify({
								error: 'not_found',
								message: 'No encontrado. Revisa AVANCES_ADMIN_TOKEN y AVANCES_URL.'
							}),
							{ status: 404 }
						)
					)
			});
			expect(notFoundRes.code, args.join(' ')).toBe(1);
			expect(notFoundRes.stdout).not.toContain(secret);
			expect(notFoundRes.stderr).not.toContain(secret);
		}
	});
});

describe('AVANCES_URL obligatoria en `underway admin` (T182)', () => {
	const secret = 'llave-secreta-super-sensible-xyz-987';
	const PROJECT_LIST = ['admin', 'proyecto', 'listar'];
	const runWith = async (url: string | undefined, args: readonly string[] = PROJECT_LIST) => {
		const fetchSpy = vi.fn<typeof fetch>(() =>
			Promise.resolve(new Response(JSON.stringify({ clients: [] }), { status: 200 }))
		);
		const res = await run(args, {
			env: { AVANCES_ADMIN_TOKEN: secret, AVANCES_URL: url },
			fetch: fetchSpy
		});
		return { res, fetchSpy };
	};

	it.each([undefined, '', '   '])(
		'sin valor (%j) ningún comando hace peticiones y el error lo dice',
		async (url) => {
			for (const args of ADMIN_COMMAND_CASES) {
				const { res, fetchSpy } = await runWith(url, args);
				expect(res.code, args.join(' ')).toBe(1);
				expect(res.stdout).toBe('');
				expect(res.stderr, args.join(' ')).toContain('Falta AVANCES_URL');
				expect(res.stderr).not.toContain(secret);
				expect(fetchSpy).not.toHaveBeenCalled();
			}
		}
	);

	it.each([
		'http://portal.example.com',
		'http://avances.astel.mx',
		'http://localhost.evil.com',
		'http://localhost@evil.com',
		'http://127.0.0.1.evil.com',
		'http://127.0.0.1@evil.com',
		'http://evil.com/localhost',
		'http://localhost.',
		'http://127.0.0.2',
		'http://0.0.0.0',
		'http://192.168.1.10',
		'http://[::2]',
		'ftp://localhost',
		'ws://localhost',
		'file:///etc/hosts',
		'localhost:5173',
		'portal.example.com',
		'//portal.example.com',
		'https://',
		'no es una dirección',
		'https://portal.example.com?x=1',
		'https://portal.example.com?',
		'https://portal.example.com#a',
		'https://portal.example.com/#',
		'http://localhost:5173?x=1',
		'https://ana@portal.example.com',
		'https://ana:clave-oculta@portal.example.com',
		'https://:clave-oculta@portal.example.com',
		'http://ana:clave-oculta@localhost:5173',
		'https://ana:clave-oculta@[mal'
	])('rechaza %s sin hacer peticiones', async (url) => {
		const { res, fetchSpy } = await runWith(url);
		expect(res.code).toBe(1);
		expect(res.stdout).toBe('');
		expect(res.stderr).toContain('AVANCES_URL');
		expect(res.stderr).not.toContain(secret);
		expect(res.stderr).not.toContain('clave-oculta');
		if (url.includes('@')) expect(res.stderr).not.toContain(url);
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it.each([
		['https://portal.example.com', 'https://portal.example.com'],
		['  https://portal.example.com/  ', 'https://portal.example.com'],
		['HTTPS://Portal.Example.com', 'https://portal.example.com'],
		['https://example.com/portal//', 'https://example.com/portal'],
		['http://localhost:5173', 'http://localhost:5173'],
		['http://127.0.0.1:8787/', 'http://127.0.0.1:8787'],
		['http://[::1]:5173', 'http://[::1]:5173']
	])('acepta %s', async (url, base) => {
		const { res, fetchSpy } = await runWith(url);
		expect(res.code, res.stderr).toBe(0);
		expect(fetchSpy).toHaveBeenCalledTimes(1);
		expect(inputUrl(fetchSpy.mock.calls[0]![0])).toBe(`${base}/api/admin/clients`);
	});

	it('la ayuda sigue funcionando sin llave ni dirección y dice que las dos hacen falta', async () => {
		const res = await run(['admin'], { env: {} });
		expect(res.code).toBe(1);
		expect(res.stderr).toContain('underway admin usuario admin');
		expect(res.stderr).toContain('requiere AVANCES_ADMIN_TOKEN y AVANCES_URL');
	});
});
