import { EMPTY_TASK_TEXT } from '@avances/core';
import { describe, expect, it } from 'vitest';
import { withLocale } from '#lib/i18n/locale.js';
import { m } from '#lib/paraglide/messages.js';
import { taskText } from './task-text.js';

describe('taskText (spec 014, data-model.md)', () => {
	it('"Tarea técnica" es lo que guarda la ingesta y no cambia', () => {
		expect(EMPTY_TASK_TEXT).toBe('Tarea técnica');
	});

	it('cambia exactamente EMPTY_TASK_TEXT por el mensaje del catálogo', () => {
		expect(taskText(EMPTY_TASK_TEXT)).toBe(m.task_empty_text());
		expect(m.task_empty_text()).toBe('Tarea técnica');
	});

	it('en español se ve igual que hoy', () => {
		expect(taskText('Tarea técnica')).toBe('Tarea técnica');
	});

	it('en inglés se ve "Technical task" y el texto del repo no se toca', () => {
		withLocale('en', () => {
			expect(taskText(EMPTY_TASK_TEXT)).toBe('Technical task');
			expect(taskText('Preparar el servidor')).toBe('Preparar el servidor');
		});
	});

	it.each(['Preparar el servidor', 'tarea técnica', 'Tarea técnica ', 'Tarea técnica: migrar', ''])(
		'deja intacto el texto del repo (%j)',
		(text) => {
			expect(taskText(text)).toBe(text);
		}
	);
});
