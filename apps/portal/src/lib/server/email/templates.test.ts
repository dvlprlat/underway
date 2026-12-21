import type { ProgressDigest } from '@avances/core';
import { describe, expect, it } from 'vitest';
import { withLocale } from '#lib/i18n/locale.js';
import { escapeHtml, inviteEmail, otpEmail, progressEmail } from './templates.js';

describe('otpEmail', () => {
	const email = otpEmail({ code: '048213' });

	it('tiene el asunto con el código', () => {
		expect(email.subject).toBe('Tu código de acceso: 048213');
	});

	it('lleva el código, la vigencia de 10 minutos, el nombre del portal y la línea de "no lo pediste" en texto y en HTML', () => {
		for (const body of [email.text, email.html]) {
			expect(body).toContain('048213');
			expect(body).toContain('10 minutos');
			expect(body).toContain('Underway');
			expect(body).toContain('Si no pediste este código');
		}
	});

	it('usa tablas sin imágenes y pone el código en un solo elemento de texto limpio (research R11)', () => {
		expect(email.html.startsWith('<!doctype html>')).toBe(true);
		expect(email.html).toContain('<meta name="color-scheme" content="light">');
		expect(email.html).toContain('<table role="presentation"');
		expect(email.html).toContain('bgcolor="#F3F1F5"');
		expect(email.html).toContain('bgcolor="#FFFEFB"');
		expect(email.html).not.toMatch(/<(img|svg)\b/i);
		expect(email.html).toMatch(/font-size:\s*36px[^>]*>048213<\/p>/);
	});

	it('usa el nombre de marca configurado y escapa código y marca en HTML', () => {
		const custom = otpEmail({ code: '<b>123456</b>', brandName: 'Estudio <Uno> & Dos' });
		expect(custom.text).toContain('Estudio <Uno> & Dos');
		expect(custom.html).toContain('Estudio &lt;Uno&gt; &amp; Dos');
		expect(custom.html).not.toContain('Estudio <Uno>');
		expect(custom.html).toContain('&lt;b&gt;123456&lt;/b&gt;');
		expect(custom.html).not.toContain('<b>123456</b>');
	});
});

describe('inviteEmail', () => {
	const email = inviteEmail({
		project: 'Tienda en línea',
		client: 'Cliente X',
		loginUrl: 'https://avances.astel.mx/login'
	});

	it('tiene el asunto con el nombre del proyecto', () => {
		expect(email.subject).toBe('Te invitaron a ver el avance de Tienda en línea');
	});

	it('lleva proyecto, cliente, enlace a /login y la explicación del código, en texto y en HTML', () => {
		for (const body of [email.text, email.html]) {
			expect(body).toContain('Tienda en línea');
			expect(body).toContain('Cliente X');
			expect(body).toContain('https://avances.astel.mx/login');
			expect(body).toContain('código de un solo uso');
			expect(body).toContain('Underway');
		}
		expect(email.html).toContain('href="https://avances.astel.mx/login"');
	});

	it('usa tablas, botón en celda con bgcolor y cero imágenes (research R11)', () => {
		expect(email.html).toContain('<table role="presentation"');
		expect(email.html).toContain('bgcolor="#5B2FD1"');
		expect(email.html).not.toMatch(/<(img|svg)\b/i);
	});

	it('no lleva ningún código de 6 dígitos ni otro enlace', () => {
		expect(email.text).not.toMatch(/\b\d{6}\b/);
		expect(email.html.replace(/<[^>]+>/g, ' ')).not.toMatch(/\b\d{6}\b/);
		const links = [...email.html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
		expect(new Set(links)).toEqual(new Set(['https://avances.astel.mx/login']));
	});

	it('escapa HTML en proyecto, cliente, marca y loginUrl', () => {
		const hostile = inviteEmail({
			project: '<script>alert(1)</script>',
			client: '"><img src=x onerror=alert(1)>',
			loginUrl: 'https://avances.astel.mx/login?next="><script>x</script>',
			brandName: 'Marca & <Co>'
		});
		expect(hostile.html).not.toContain('<script>');
		expect(hostile.html).not.toContain('<img');
		expect(hostile.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
		expect(hostile.html).toContain('&quot;&gt;&lt;img src=x onerror=alert(1)&gt;');
		expect(hostile.html).toContain('Marca &amp; &lt;Co&gt;');
		expect(hostile.html).toContain(
			'href="https://avances.astel.mx/login?next=&quot;&gt;&lt;script&gt;x&lt;/script&gt;"'
		);
		// El texto plano no se escapa: lo muestra el cliente de correo tal cual.
		expect(hostile.text).toContain('<script>alert(1)</script>');
	});

	it('T2-8: el enlace de respaldo solo permite corte tras / o - (sin word-break: break-all)', () => {
		const sample = inviteEmail({
			project: 'Tienda en línea',
			client: 'Cliente X',
			loginUrl: 'https://avances.astel.mx/login-cliente/acceso'
		});
		expect(sample.html).not.toContain('word-break: break-all');
		expect(sample.html).toContain('overflow-wrap: break-word; word-break: normal;');
		expect(sample.html).toContain(
			'https://<wbr>avances.astel.mx/<wbr>login-<wbr>cliente/<wbr>acceso'
		);
		expect(sample.html).not.toContain('https:/<wbr>/');
		expect(sample.text).toContain('https://avances.astel.mx/login-cliente/acceso');
		expect(sample.text).not.toContain('<wbr>');
	});
});

describe('escapeHtml', () => {
	it('escapa los cinco caracteres especiales', () => {
		expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe(
			'&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;'
		);
	});
});

describe('logo en los correos (T184)', () => {
	const logo = { url: 'https://avances.astel.mx/marca/logo-correo.png?v=0a1b2c3d', height: 40 };
	const imgTag = (html: string) => /<img\b[^>]*>/.exec(html)?.[0] ?? '';
	const cases = [
		['código', (l?: typeof logo) => otpEmail({ code: '048213', brandName: 'Taller Sol', logo: l })],
		[
			'invitación',
			(l?: typeof logo) =>
				inviteEmail({
					project: 'Tienda',
					client: 'Cliente X',
					loginUrl: 'https://avances.astel.mx/login',
					brandName: 'Taller Sol',
					logo: l
				})
		]
	] as const;

	for (const [name, build] of cases) {
		describe(name, () => {
			it('con logo pone arriba una imagen con URL absoluta, medidas fijas, sin borde y alt con el nombre', () => {
				const html = build(logo).html;
				const img = imgTag(html);
				expect(img).toContain('src="https://avances.astel.mx/marca/logo-correo.png?v=0a1b2c3d"');
				expect(img).toContain('alt="Taller Sol"');
				expect(img).toContain('width="140"');
				expect(img).toContain('height="40"');
				expect(img).toContain('border="0"');
				expect(img).toMatch(/display:\s*block/);
				expect(img).toMatch(/border:\s*0/);
				// Con imágenes bloqueadas el alt se ve como hoy el nombre: misma letra, tamaño y peso.
				expect(img).toMatch(/font-size:\s*15px/);
				expect(img).toMatch(/font-weight:\s*600/);
				// Está en la franja de arriba, antes del título.
				expect(html.indexOf('<img')).toBeLessThan(html.indexOf('<h1'));
				expect(html.match(/<img\b/g)).toHaveLength(1);
				// El nombre en texto ya no se repite como celda aparte: lo cubre el alt.
				expect(html).not.toMatch(/>Taller Sol<\/td>/);
			});

			it('el texto plano es idéntico con y sin logo', () => {
				expect(build(logo).text).toBe(build(undefined).text);
				expect(build(logo).subject).toBe(build(undefined).subject);
			});

			it('sin logo el HTML queda exactamente como antes: nombre en texto y ninguna imagen', () => {
				const html = build(undefined).html;
				expect(html).not.toMatch(/<(img|svg)\b/i);
				expect(html).toMatch(/font-weight: 600;">Taller Sol<\/td>/);
			});
		});
	}

	it('el alt escapa el nombre de la marca y la URL se escapa como atributo', () => {
		const hostile = otpEmail({
			code: '048213',
			brandName: '"><script>x</script> & Co',
			logo: { url: 'https://avances.astel.mx/marca/logo-correo.png?v="><b>', height: 40 }
		});
		const img = imgTag(hostile.html);
		expect(img).toContain('alt="&quot;&gt;&lt;script&gt;x&lt;/script&gt; &amp; Co"');
		expect(img).toContain('?v=&quot;&gt;&lt;b&gt;"');
		expect(hostile.html).not.toContain('<script>');
		expect(hostile.html).not.toContain('<b>');
	});
});

function baseDigest(overrides: Partial<ProgressDigest> = {}): ProgressDigest {
	return {
		headline: 'parts_finished',
		progress: { before: 50, after: 60, done: 60, total: 100 },
		finishedStages: [],
		finishedParts: [{ id: '001-base', title: 'Base del sitio', technical: false }],
		movedDates: [],
		reopenedParts: [],
		removedParts: [],
		tasksAdded: 0,
		tasksRemoved: 0,
		tasksDone: 10,
		tasksUndone: 0,
		closedAt: null,
		...overrides
	};
}

describe('progressEmail (T012, contracts/correo.md)', () => {
	const common = {
		project: 'Tienda en línea',
		client: 'Café Tres Ríos',
		reportUrl: 'https://avances.astel.mx/p/tienda-en-linea',
		unsubscribeUrl: 'https://avances.astel.mx/baja/tok.1.2',
		oneClickUnsubscribeUrl: 'https://avances.astel.mx/baja/tok.1.2/un-clic',
		preferencesUrl: 'https://avances.astel.mx/correos',
		comparedDay: '2026-12-15',
		baselineDay: '2026-12-07'
	};

	it('genera el asunto correcto para cada headline (singular y plural)', () => {
		expect(
			progressEmail({
				...common,
				digest: baseDigest({
					headline: 'project_finished',
					closedAt: '2026-12-15T18:00:00.000Z'
				})
			}).subject
		).toBe('Tienda en línea: el proyecto terminó');

		expect(
			progressEmail({ ...common, digest: baseDigest({ headline: 'project_reopened' }) }).subject
		).toBe('Tienda en línea: el proyecto se reabrió');

		expect(
			progressEmail({
				...common,
				digest: baseDigest({
					headline: 'stages_finished',
					finishedStages: [
						{ name: 'Base del sitio', parts: [{ id: '001', title: 'Inicio', technical: false }] }
					],
					finishedParts: []
				})
			}).subject
		).toBe('Tienda en línea: terminó la etapa Base del sitio');

		expect(
			progressEmail({
				...common,
				digest: baseDigest({
					headline: 'stages_finished',
					finishedStages: [
						{ name: 'Base', parts: [{ id: '001', title: 'A', technical: false }] },
						{ name: 'Tienda', parts: [{ id: '002', title: 'B', technical: false }] }
					],
					finishedParts: []
				})
			}).subject
		).toBe('Tienda en línea: terminaron 2 etapas');

		expect(
			progressEmail({
				...common,
				digest: baseDigest({
					headline: 'parts_finished',
					finishedParts: [{ id: '001', title: 'Carrito de compras', technical: false }]
				})
			}).subject
		).toBe('Tienda en línea: terminó Carrito de compras');

		expect(
			progressEmail({
				...common,
				digest: baseDigest({
					headline: 'parts_finished',
					finishedParts: [
						{ id: '001', title: 'Carrito', technical: false },
						{ id: '002', title: 'Pagos', technical: false }
					]
				})
			}).subject
		).toBe('Tienda en línea: terminaron 2 partes');

		expect(
			progressEmail({
				...common,
				digest: baseDigest({
					headline: 'dates_moved',
					finishedParts: [],
					movedDates: [{ stage: 'Tienda abierta', from: '2026-12-20', to: '2027-01-10' }]
				})
			}).subject
		).toBe('Tienda en línea: cambió la fecha de Tienda abierta');

		expect(
			progressEmail({
				...common,
				digest: baseDigest({
					headline: 'dates_moved',
					finishedParts: [],
					movedDates: [
						{ stage: 'Base', from: '2026-12-20', to: '2027-01-10' },
						{ stage: 'Tienda', from: '2027-01-20', to: null }
					]
				})
			}).subject
		).toBe('Tienda en línea: cambiaron 2 fechas');

		expect(
			progressEmail({
				...common,
				digest: baseDigest({
					headline: 'percent_dropped',
					progress: { before: 80, after: 74, done: 148, total: 200 },
					finishedParts: [],
					tasksAdded: 30,
					tasksDone: 4
				})
			}).subject
		).toBe('Tienda en línea: el avance bajó a 74 %');
	});

	it('HTML y texto con todas las listas llenas contienen cada frase, en orden, con cabeceras RFC 8058 y pie propio', () => {
		const email = progressEmail({
			...common,
			digest: {
				headline: 'stages_finished',
				progress: { before: 70, after: 64, done: 128, total: 200 },
				finishedStages: [
					{
						name: 'Base del sitio',
						parts: [
							{ id: '001', title: 'Preparar el servidor', technical: true },
							{ id: '002', title: 'Catálogo de productos', technical: false }
						]
					}
				],
				finishedParts: [{ id: '003', title: 'Carrito de compras', technical: false }],
				movedDates: [
					{ stage: 'Tienda abierta', from: '2026-12-20', to: '2027-01-10' },
					{ stage: 'Lanzamiento', from: '2027-02-01', to: null }
				],
				reopenedParts: [{ id: '004', title: 'Acceso', technical: false, added: 3 }],
				removedParts: [{ id: '005', title: 'Cupones', technical: false, total: 8 }],
				tasksAdded: 32,
				tasksRemoved: 8,
				tasksDone: 18,
				tasksUndone: 0,
				closedAt: null
			}
		});

		expect(email.headers).toEqual({
			'List-Unsubscribe': '<https://avances.astel.mx/baja/tok.1.2/un-clic>',
			'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
		});

		for (const body of [email.html, email.text]) {
			expect(body).toContain('Tienda en línea · Café Tres Ríos');
			expect(body).toContain('Terminó la etapa Base del sitio');
			expect(body).toContain('Novedades del martes 15 de diciembre.');
			expect(body).toContain('64 %');
			expect(body).toContain('Antes: 70 %');
			expect(body).toContain('128 de 200 tareas');
			expect(body).toContain('Qué terminó');
			expect(body).toContain('Etapa Base del sitio');
			expect(body).toContain('Preparar el servidor');
			expect(body).toContain('(Técnico)');
			expect(body).toContain('Carrito de compras');
			expect(body).toContain('Qué cambió');
			expect(body).toContain('El avance bajó de 70 % a 64 %.');
			expect(body).toContain('Se agregaron 32 tareas al plan.');
			expect(body).toContain(
				'La fecha de Tienda abierta cambió del 20 de diciembre al 10 de enero.'
			);
			expect(body).toContain(
				'La etapa Lanzamiento ya no tiene fecha estimada (antes: 1 de febrero).'
			);
			expect(body).toContain('Acceso volvió a desarrollo: se agregaron 3 tareas.');
			expect(body).toContain('Cupones salió del plan (8 tareas).');
			expect(body).toContain('Se terminaron 18 tareas desde el 7 de diciembre.');
			expect(body).toContain('Ver el reporte');
			expect(body).toContain('https://avances.astel.mx/p/tienda-en-linea');
			expect(body).toContain(
				'Recibes este correo porque tienes acceso a Tienda en línea en Underway.'
			);
			expect(body).toContain('Dejar de recibir estos correos');
			expect(body).toContain('Elegir qué correos recibo');
			// Como hubo una parte reabierta, no se afirma "no porque se deshiciera trabajo" (P1-7b).
			expect(body).not.toContain('no porque se deshiciera trabajo');
			expect(body).not.toContain('avanzó');
		}

		// Orden en el HTML: Qué terminó antes de Qué cambió, y botón al final.
		expect(email.html.indexOf('Qué terminó')).toBeLessThan(email.html.indexOf('Qué cambió'));
		expect(email.html.indexOf('Qué cambió')).toBeLessThan(email.html.indexOf('Ver el reporte'));
		expect(email.html).toContain('href="https://avances.astel.mx/baja/tok.1.2"');
		expect(email.html).toContain('href="https://avances.astel.mx/correos"');
	});

	it('incluye la explicación de bajada cuando el plan creció sin partes reabiertas ni tareas deshechas, y avisa subida por recorte', () => {
		const dropClean = progressEmail({
			...common,
			digest: baseDigest({
				headline: 'percent_dropped',
				progress: { before: 80, after: 74, done: 148, total: 200 },
				finishedParts: [],
				tasksAdded: 30,
				tasksDone: 4
			})
		});
		expect(dropClean.html).toContain('El porcentaje se calcula sobre todas las tareas');
		expect(dropClean.text).toContain('El porcentaje se calcula sobre todas las tareas');

		const dropUndone = progressEmail({
			...common,
			digest: baseDigest({
				headline: 'percent_dropped',
				progress: { before: 45, after: 36, done: 8, total: 22 },
				finishedParts: [],
				tasksAdded: 2,
				tasksDone: 1,
				tasksUndone: 2
			})
		});
		expect(dropUndone.html).not.toContain('no porque se deshiciera trabajo');
		expect(dropUndone.text).not.toContain('no porque se deshiciera trabajo');
		expect(dropUndone.html).toContain('Se desmarcaron 2 tareas.');
		expect(dropUndone.text).toContain('Se desmarcaron 2 tareas.');

		const riseByCut = progressEmail({
			...common,
			digest: baseDigest({
				progress: { before: 50, after: 70, done: 70, total: 100 },
				tasksRemoved: 10,
				removedParts: [{ id: '005', title: 'Cupones', technical: false, total: 10 }]
			})
		});
		expect(riseByCut.text).toContain('Parte del avance se debe a que salieron tareas del plan.');
	});

	it('funciona con y sin logo, sin tareas planeadas y escapa <script> en nombres y URLs', () => {
		const logo = { url: 'https://avances.astel.mx/marca/logo-correo.png?v=123', height: 36 };
		const withLogo = progressEmail({
			...common,
			brandName: 'Astel',
			logo,
			digest: baseDigest({
				headline: 'project_reopened',
				progress: { before: null, after: null, done: 0, total: 0 },
				finishedParts: [],
				tasksDone: 0
			})
		});
		expect(withLogo.html).toContain(
			'<img src="https://avances.astel.mx/marca/logo-correo.png?v=123"'
		);
		expect(withLogo.html).toContain('Sin tareas planeadas todavía');
		expect(withLogo.html).toContain('El proyecto se reabrió: vuelve a recibir avance.');
		expect(withLogo.html).not.toContain('bgcolor="#9B6DFF"');

		const hostile = progressEmail({
			...common,
			project: '<script>alert(1)</script>',
			client: 'Cliente & <b>X</b>',
			brandName: 'Marca <1>',
			digest: baseDigest({
				finishedParts: [{ id: '001', title: '<img src=x onerror=1>', technical: false }]
			})
		});
		expect(hostile.html).not.toContain('<script>');
		expect(hostile.html).not.toContain('<img');
		expect(hostile.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
		expect(hostile.html).toContain('Cliente &amp; &lt;b&gt;X&lt;/b&gt;');
		expect(hostile.html).toContain('&lt;img src=x onerror=1&gt;');
	});

	it('T2-8: el enlace de respaldo del correo de avance solo permite corte tras / o - (sin word-break: break-all)', () => {
		const sample = progressEmail({
			...common,
			digest: baseDigest()
		});
		expect(sample.html).not.toContain('word-break: break-all');
		expect(sample.html).toContain('overflow-wrap: break-word; word-break: normal;');
		expect(sample.html).toContain(
			'https://<wbr>avances.astel.mx/<wbr>p/<wbr>tienda-<wbr>en-<wbr>linea'
		);
		expect(sample.html).not.toContain('https:/<wbr>/');
		expect(sample.text).toContain('https://avances.astel.mx/p/tienda-en-linea');
		expect(sample.text).not.toContain('<wbr>');
	});
});

describe('progressEmail en inglés (spec 014, T021)', () => {
	const common = {
		project: 'Online store',
		client: 'Three Rivers Café',
		reportUrl: 'https://avances.astel.mx/p/online-store',
		unsubscribeUrl: 'https://avances.astel.mx/baja/tok.1.2',
		oneClickUnsubscribeUrl: 'https://avances.astel.mx/baja/tok.1.2/un-clic',
		preferencesUrl: 'https://avances.astel.mx/correos',
		comparedDay: '2026-12-15',
		baselineDay: '2026-12-07'
	};

	it('una bajada se dice como bajada, con de cuánto a cuánto y por qué', () => {
		const dropped = withLocale('en', () =>
			progressEmail({
				...common,
				digest: baseDigest({
					headline: 'percent_dropped',
					progress: { before: 80, after: 74, done: 148, total: 200 },
					finishedParts: [],
					tasksAdded: 30,
					tasksDone: 4
				})
			})
		);
		expect(dropped.subject).toBe('Online store: progress dropped to 74%');
		for (const body of [dropped.html, dropped.text]) {
			expect(body).toContain('Progress dropped from 80% to 74%');
			expect(body).toContain('30 tasks were added to the plan.');
			expect(body).toContain(
				'The percentage is based on all tasks: it dropped because the plan grew, not because work was undone.'
			);
			expect(body).not.toMatch(/adjusted/i);
		}
		expect(dropped.html).toContain('lang="en"');
	});

	it('las tareas desmarcadas y las partes que vuelven a desarrollo se dicen igual de claro', () => {
		const email = withLocale('en', () =>
			progressEmail({
				...common,
				digest: baseDigest({
					headline: 'percent_dropped',
					progress: { before: 45, after: 36, done: 8, total: 22 },
					finishedParts: [],
					reopenedParts: [{ id: '002', title: 'Shopping cart', technical: false, added: 1 }],
					tasksAdded: 2,
					tasksDone: 1,
					tasksUndone: 2
				})
			})
		);
		for (const body of [email.html, email.text]) {
			expect(body).toContain('2 tasks were marked not done.');
			expect(body).toContain('Shopping cart is back in progress: 1 task was added.');
			expect(body).not.toContain('because the plan grew, not because work was undone');
		}
	});

	it('el asunto, el encabezado, el botón y el pie salen en inglés', () => {
		const email = withLocale('en', () =>
			progressEmail({
				...common,
				digest: baseDigest({
					headline: 'parts_finished',
					finishedParts: [{ id: '001', title: 'Shopping cart', technical: false }]
				})
			})
		);
		expect(email.subject).toBe('Online store: Shopping cart is done');
		expect(email.text).toContain('Updates for');
		expect(email.text).toContain('10 tasks have been completed since December 7.');
		expect(email.text).toContain('View the report');
		expect(email.text).toContain('Stop getting these emails');
		expect(email.text).toContain('Choose which emails I get');
		expect(email.text).not.toMatch(/\bavance\b|\bcorreo\b|\bterminó\b/i);
	});
});
