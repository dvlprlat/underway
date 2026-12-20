// Ayuda de las pruebas de componentes: renderiza en el servidor y devuelve el HTML sin comentarios
// de hidratación junto al texto plano visible.
import type { Component, ComponentProps } from 'svelte';
import { render } from 'svelte/server';

// `any` es la forma en que Svelte declara "un componente con las props que sea"; las props de cada
// llamada sí se revisan contra el componente con `ComponentProps`.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function renderHtml<C extends Component<any>>(component: C, props: ComponentProps<C>) {
	const { body, head } = render(component as Component<Record<string, unknown>>, {
		props: props as Record<string, unknown>
	});
	const html = body.replaceAll(/<!--.*?-->/g, '');
	const text = html
		.replaceAll(/<[^>]+>/g, ' ')
		.replaceAll(/\s+/g, ' ')
		.trim();
	return { html, text, head };
}
