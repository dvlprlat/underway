import { describe, expect, it } from 'vitest';
import { renderHtml } from '#lib/components/render-html.js';
import Page from './+page.svelte';

const project = { name: 'Sitio web', clientName: 'Cliente' };
const empty = { done: 0, total: 0, percent: null, pendingSpecs: 0 };

describe('portada (/)', () => {
	it('distingue un proyecto sin avance publicado de uno publicado sin tareas', () => {
		const { text } = renderHtml(Page, {
			data: {
				brand: { name: 'Underway', hasLogo: false },
				projects: [
					{ ...project, slug: 'sin-publicar', progress: null },
					{ ...project, slug: 'sin-tareas', progress: empty }
				]
			},
			form: null,
			params: {}
		});
		expect(text.match(/Todavía no hay avance publicado/g)).toHaveLength(1);
		expect(text.match(/Sin tareas planeadas todavía/g)).toHaveLength(1);
	});
});
