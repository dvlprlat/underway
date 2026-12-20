import { describe, expect, it } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import PartsBar from './PartsBar.svelte';
import ProgressBar from './ProgressBar.svelte';
import StatusMark from './StatusMark.svelte';

describe('ProgressBar', () => {
	it('pinta el ancho como atributo SVG sin style inline y usa fill-progress debajo de 100%', () => {
		const { html } = renderHtml(ProgressBar, { percent: 55 });
		expect(html).toContain('width="55"');
		expect(html).toContain('fill-progress');
		expect(html).toContain('aria-hidden="true"');
		expect(html).not.toContain('style=');
	});

	it('usa fill-done al 100% y no dibuja rectángulo en 0%', () => {
		const full = renderHtml(ProgressBar, { percent: 100 });
		expect(full.html).toContain('width="100"');
		expect(full.html).toContain('fill-done');
		expect(full.html).not.toContain('style=');

		const zero = renderHtml(ProgressBar, { percent: 0 });
		expect(zero.html).not.toContain('<rect');
		expect(zero.html).not.toContain('style=');
	});
});

describe('StatusMark', () => {
	it('muestra siempre el texto del estado y marca el cuadro de color como decorativo', () => {
		const done = renderHtml(StatusMark, { kind: 'done', label: 'Terminado' });
		expect(done.text).toBe('Terminado');
		expect(done.html).toContain('bg-done');
		expect(done.html).toContain('border-ink');
		expect(done.html).toContain('aria-hidden="true"');
		expect(done.html).not.toContain('style=');

		const inProg = renderHtml(StatusMark, { kind: 'in_progress', label: 'En desarrollo' });
		expect(inProg.html).toContain('bg-progress');
		expect(inProg.text).toBe('En desarrollo');

		const pending = renderHtml(StatusMark, { kind: 'planned', label: 'Planeado' });
		expect(pending.html).toContain('bg-paper');
		expect(pending.text).toBe('Planeado');
	});
});

describe('PartsBar', () => {
	it('dibuja los tres tramos con SVG sin style= y muestra el resumen en texto y aria-label', () => {
		const { html, text } = renderHtml(PartsBar, {
			parts: { done: 1, inProgress: 3, pending: 3, total: 7 }
		});
		expect(html).toContain('role="img"');
		expect(html).toContain('aria-label="1 terminada, 3 en desarrollo, 3 por empezar"');
		expect(html).toContain('fill-done');
		expect(html).toContain('fill-progress');
		expect(html).toContain('fill-paper');
		expect(html).not.toContain('style=');
		expect(text).toContain('Las 7 partes del proyecto:');
		expect(text).toContain('1 terminada');
		expect(text).toContain('3 en desarrollo');
		expect(text).toContain('3 por empezar');
	});

	it('omite tramos en cero en el SVG pero mantiene las tres cantidades en texto', () => {
		const { html, text } = renderHtml(PartsBar, {
			parts: { done: 10, inProgress: 0, pending: 0, total: 10 }
		});
		expect(html.match(/<rect /g)).toHaveLength(1);
		expect(html).toContain('fill-done');
		expect(text).toContain('10 terminadas');
		expect(text).toContain('0 en desarrollo');
		expect(text).toContain('0 por empezar');
	});
});
