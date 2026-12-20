// Botón de impresión de `/p/[slug]/imprimir` (spec 011, research R7).
// Sin JavaScript, el botón queda oculto (`hidden`) y se ve la indicación del navegador.
const button = document.querySelector('[data-print-button]');
const fallback = document.querySelector('[data-print-fallback]');

if (button instanceof HTMLButtonElement) {
	button.hidden = false;
	button.addEventListener('click', () => {
		window.print();
	});
}

if (fallback instanceof HTMLElement) {
	fallback.hidden = true;
}
