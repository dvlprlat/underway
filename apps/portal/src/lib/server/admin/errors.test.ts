// Códigos de la sección de GitHub (spec 009, contracts/admin-github.md).
import { ADMIN_ERROR_CODES } from '@avances/core';
import { describe, expect, it } from 'vitest';
import {
	ADMIN_ERROR_STATUS,
	AdminError,
	GITHUB_ADMIN_ERROR_CODES,
	PAGE_ADMIN_ERROR_CODES,
	adminErrorMessage,
	isApiAdminErrorCode
} from './errors.js';

describe('códigos de error de GitHub en /admin', () => {
	it('tienen estado HTTP y los textos del contrato', () => {
		expect(GITHUB_ADMIN_ERROR_CODES.map((code) => [code, ADMIN_ERROR_STATUS[code]])).toEqual([
			['repo_not_available', 409],
			['repo_already_connected', 409],
			['project_already_connected', 409],
			['github_not_configured', 404]
		]);
		expect(GITHUB_ADMIN_ERROR_CODES.map((code) => adminErrorMessage(code))).toEqual([
			'Ese repo ya no está disponible para la App. Pulsa «Actualizar lista».',
			'Ese repo ya está conectado a otro proyecto.',
			'Este proyecto ya tiene un repo conectado. Desconéctalo primero.',
			'La App de GitHub no está configurada en este portal.'
		]);
		expect(new AdminError('repo_not_available').code).toBe('repo_not_available');
	});

	it('no se mezclan con los códigos de /api/admin (005)', () => {
		for (const code of GITHUB_ADMIN_ERROR_CODES) {
			expect(isApiAdminErrorCode(code)).toBe(false);
			expect(ADMIN_ERROR_CODES).not.toContain(code);
		}
		for (const code of ADMIN_ERROR_CODES) expect(isApiAdminErrorCode(code)).toBe(true);
	});
});

describe('códigos de la administración guiada (spec 012)', () => {
	it('tienen su estado HTTP y no salen por /api/admin', () => {
		expect(PAGE_ADMIN_ERROR_CODES.map((code) => [code, ADMIN_ERROR_STATUS[code]])).toEqual([
			['client_name_exists', 409],
			['project_name_exists', 409],
			['slug_unusable', 400],
			['slug_locked', 409],
			['member_already_entered', 409],
			['invite_rate_limited', 429]
		]);
		for (const code of PAGE_ADMIN_ERROR_CODES) {
			expect(isApiAdminErrorCode(code)).toBe(false);
			expect(ADMIN_ERROR_CODES).not.toContain(code);
		}
	});

	it('arman los textos de contracts/textos.md con su detalle', () => {
		const retryAt = new Date('2026-12-19T22:20:00Z');
		expect([
			new AdminError('client_name_exists', { name: 'Café' }).message,
			new AdminError('project_name_exists', { clientName: 'Café', name: 'Tienda' }).message,
			new AdminError('slug_unusable').message,
			new AdminError('slug_unusable', { suggestion: 'mi-tienda' }).message,
			new AdminError('project_exists', { suggestion: 'tienda-2' }).message,
			new AdminError('slug_locked').message,
			new AdminError('member_already_entered', { email: 'ana@example.com' }).message,
			new AdminError('invite_rate_limited', { limit: 'person', retryAt }).message,
			new AdminError('invite_rate_limited', { limit: 'admin', retryAt }).message
		]).toEqual([
			'Ya tienes un cliente llamado Café. Elígelo en «Uno que ya tengo».',
			'Café ya tiene un proyecto llamado Tienda.',
			'De este nombre no sale una dirección. Escríbela con letras sin acento, números y guiones, por ejemplo tienda-en-linea.',
			'Usa solo minúsculas sin acento, números y guiones. Puedes usar mi-tienda.',
			'Esa dirección ya está ocupada. Puedes usar tienda-2.',
			'La dirección ya no se puede cambiar: el repo o alguna persona ya la usa.',
			'ana@example.com ya entró; no hace falta otra invitación.',
			'Ya le enviamos otra invitación hace poco. Podrás repetirla a las 16:20.',
			'Llegaste a 30 invitaciones en una hora. Podrás enviar más a las 16:20.'
		]);
		// El texto de /api/admin no cambia.
		expect(adminErrorMessage('project_exists')).toBe(
			'Ya existe un proyecto con ese identificador.'
		);
	});
});
