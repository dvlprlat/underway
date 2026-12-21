// Pruebas de componentes base de `/admin` e integridad de claves `admin_*` (T009, spec 012 T033).
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import { m } from '#lib/paraglide/messages.js';
import ActionMessage from './ActionMessage.svelte';
import ConfirmPanel from './ConfirmPanel.svelte';
import Disclosure from './Disclosure.svelte';
import FieldError from './FieldError.svelte';
import FieldHelp from './FieldHelp.svelte';
import InviteForm from './InviteForm.svelte';
import PeopleList from './PeopleList.svelte';
import SendKeys from './SendKeys.svelte';

const PORTAL_DIR = fileURLToPath(new URL('../../../..', import.meta.url));

function listProdFiles(dir: string, out: string[] = []): string[] {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			if (full.endsWith(`${path.sep}paraglide`)) continue;
			listProdFiles(full, out);
		} else if (/\.(ts|svelte|js)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) {
			out.push(full);
		}
	}
	return out;
}

describe('componentes base de /admin', () => {
	it('ActionMessage muestra el mensaje solo cuando action coincide y usa el role correcto', () => {
		const ok = renderHtml(ActionMessage, {
			result: { action: 'crearCliente', ok: true, message: 'Cliente Astel creado.' },
			action: 'crearCliente'
		});
		expect(ok.html).toContain('role="status"');
		expect(ok.text).toContain('Cliente Astel creado.');
		expect(ok.html).not.toContain('style=');

		const fail = renderHtml(ActionMessage, {
			result: { action: 'crearCliente', ok: false, message: 'Ya existe un cliente.' },
			action: 'crearCliente'
		});
		expect(fail.html).toContain('role="alert"');
		expect(fail.text).toContain('Ya existe un cliente.');
		expect(fail.html).not.toContain('style=');

		const alertOk = renderHtml(ActionMessage, {
			result: { action: 'invitar', ok: true, alert: true, message: 'No se pudo enviar el aviso.' },
			action: 'invitar'
		});
		expect(alertOk.html).toContain('role="alert"');

		const other = renderHtml(ActionMessage, {
			result: { action: 'renombrarCliente', ok: true, message: 'Otro mensaje' },
			action: 'crearCliente'
		});
		expect(other.html).toBe('');
	});

	it('FieldError pinta el mensaje con su id y nada cuando no hay mensaje', () => {
		const shown = renderHtml(FieldError, { id: 'slug-error', message: 'Identificador inválido.' });
		expect(shown.html).toContain('id="slug-error"');
		expect(shown.text).toBe('Identificador inválido.');
		expect(shown.html).not.toContain('style=');

		const empty = renderHtml(FieldError, { id: 'slug-error' });
		expect(empty.html).toBe('');
	});

	it('ConfirmPanel pinta título, consecuencia, campos ocultos, confirmar=si y enlace Cancelar', () => {
		const { html, text } = renderHtml(ConfirmPanel, {
			confirmation: {
				kind: 'revokeToken',
				fields: { tokenId: 'tok_123' },
				title: 'Revocar la llave avn_ab…',
				consequence: 'El repo que la use ya no podrá enviar avance.',
				confirmLabel: 'Sí, revocar'
			},
			action: 'revocarToken',
			cancelHref: '/admin/proyectos/tienda/repositorio'
		});

		expect(text).toContain('Revocar la llave avn_ab…');
		expect(text).toContain('El repo que la use ya no podrá enviar avance.');
		expect(text).toContain('Sí, revocar');
		expect(text).toContain(m.admin_confirm_cancel());
		expect(html).toContain('action="?/revocarToken"');
		expect(html).toContain('name="tokenId" value="tok_123"');
		expect(html).toContain('name="confirmar" value="si"');
		expect(html).toContain('href="/admin/proyectos/tienda/repositorio"');
		expect(html).not.toContain('style=');
	});

	it('FieldHelp pinta el id y el texto sin style=', () => {
		const { html, text } = renderHtml(FieldHelp, {
			id: 'new-client-slug-help',
			text: m.admin_help_client_slug()
		});
		expect(html).toContain('id="new-client-slug-help"');
		expect(text).toBe(m.admin_help_client_slug());
		expect(html).not.toContain('style=');
	});

	it.each(['es.json', 'en.json'])(
		'ninguna clave admin_* de messages/%s queda sin uso en el código de producción (T033, spec 014)',
		(catalog) => {
			const messages = JSON.parse(
				readFileSync(path.join(PORTAL_DIR, 'messages', catalog), 'utf8')
			) as Record<string, unknown>;
			const adminKeys = Object.keys(messages).filter((key) => key.startsWith('admin_'));
			expect(adminKeys.length).toBeGreaterThan(0);

			const source = listProdFiles(path.join(PORTAL_DIR, 'src'))
				.map((file) => readFileSync(file, 'utf8'))
				.join('\n');
			const unused = adminKeys.filter((key) => !new RegExp(`\\b${key}\\b`).test(source));
			expect(unused).toEqual([]);
		}
	);

	it('botones repetidos en listas incluyen contexto accesible sr-only con el objeto (m5)', () => {
		const now = new Date('2026-12-19T18:00:00Z');
		const people = renderHtml(PeopleList, {
			members: [
				{ email: 'ana@example.com', addedAt: now, verified: false, isAdmin: false },
				{ email: 'luis@example.com', addedAt: now, verified: true, isAdmin: false }
			],
			now
		});
		expect(people.html).toContain(
			'Volver a invitar<span class="sr-only"> a ana@example.com</span>'
		);
		expect(people.html).toContain('Quitar<span class="sr-only"> a ana@example.com</span>');
		expect(people.html).toContain('Quitar<span class="sr-only"> a luis@example.com</span>');

		const keys = renderHtml(SendKeys, {
			tokens: [
				{ id: 't1', prefix: 'avn_aa', createdAt: now, lastUsedAt: null, revokedAt: null },
				{ id: 't2', prefix: 'avn_bb', createdAt: now, lastUsedAt: null, revokedAt: null }
			],
			projectName: 'Tienda',
			projectSlug: 'tienda',
			now,
			reveal: null,
			result: null
		});
		expect(keys.html).toContain('Revocar<span class="sr-only"> llave avn_aa…</span>');
		expect(keys.html).toContain('Revocar<span class="sr-only"> llave avn_bb…</span>');

		const disc = renderHtml(Disclosure, {
			summary: 'Cambiar nombre',
			srSuffix: 'de Café Tres Ríos',
			children: createRawSnippet(() => ({ render: () => '<p></p>' }))
		});
		expect(disc.html).toContain('Cambiar nombre<span class="sr-only"> de Café Tres Ríos</span>');
	});

	it('llave revocada en SendKeys muestra fecha de revocación, creación y último uso (m6)', () => {
		const now = new Date('2026-12-19T22:20:00Z'); // 16:20 México
		const created = new Date('2026-12-10T18:00:00Z');
		const used = new Date('2026-12-18T18:00:00Z');
		const revoked = new Date('2026-12-19T18:00:00Z');
		const { text } = renderHtml(SendKeys, {
			tokens: [
				{
					id: 't-rev-1',
					prefix: 'avn_r1',
					createdAt: created,
					lastUsedAt: used,
					revokedAt: revoked
				},
				{
					id: 't-rev-2',
					prefix: 'avn_r2',
					createdAt: created,
					lastUsedAt: null,
					revokedAt: revoked
				}
			],
			projectName: 'Tienda',
			projectSlug: 'tienda',
			now,
			reveal: null,
			result: null
		});
		expect(text).toContain(
			'Revocada el 19 de diciembre. Creada: 10 de diciembre. Último uso: Ayer, 12:00.'
		);
		expect(text).toContain('Revocada el 19 de diciembre. Creada: 10 de diciembre. Nunca usada.');
	});

	it('llave vigente en SendKeys muestra prefijo, estado, creación y último uso (inventario 21)', () => {
		const now = new Date('2026-12-19T22:20:00Z');
		const { text } = renderHtml(SendKeys, {
			tokens: [
				{
					id: 't-a',
					prefix: 'avn_ac',
					createdAt: new Date('2026-12-10T18:00:00Z'),
					lastUsedAt: new Date('2026-12-18T18:00:00Z'),
					revokedAt: null
				}
			],
			projectName: 'Tienda',
			projectSlug: 'tienda',
			now,
			reveal: null,
			result: null
		});
		expect(text).toContain('avn_ac…');
		expect(text).toContain('Vigente. Creada: 10 de diciembre. Último uso: Ayer, 12:00.');
	});

	it('InviteForm enlaza aria-describedby con ayuda y agrega el id del error al fallar (cobertura)', () => {
		const initial = renderHtml(InviteForm, {
			result: null,
			help: m.admin_help_invite_email()
		});
		expect(initial.html).toContain('aria-describedby="invite-email-help"');
		expect(initial.html).toContain('id="invite-email-help"');
		expect(initial.html).not.toContain('aria-invalid="true"');

		const failed = renderHtml(InviteForm, {
			result: {
				action: 'invitar',
				ok: false,
				message: m.admin_field_email(),
				errors: { email: m.admin_field_email() },
				values: { email: 'malo' }
			},
			help: m.admin_help_invite_email()
		});
		expect(failed.html).toContain('aria-invalid="true"');
		expect(failed.html).toContain('aria-describedby="invite-email-help invite-email-error"');
		expect(failed.html).toContain('id="invite-email-help"');
		expect(failed.html).toContain('id="invite-email-error"');
	});
});
