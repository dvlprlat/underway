// Sin JavaScript de cliente en ninguna pestaña del reporte (T76, T158, research R7).
// La guardia `requireProjectMember` va en la primera línea de cada `+page.server.ts` porque
// SvelteKit ejecuta el `load` del layout y el de la página en paralelo.
export const csr = false;
