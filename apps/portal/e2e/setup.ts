// Proyecto `setup` de Playwright: con el servidor ya levantado (`webServer`) y antes de las pruebas,
// deja el proyecto `demo` con los datos de ejemplo (research R7).
import { test as setup } from '@playwright/test';
import { loadDemoData } from './demo-data.js';
import { writeEnglishVars } from './vars-en.js';

setup('datos de ejemplo del proyecto demo', async () => {
	// Migrar, sembrar y enviar pasan por wrangler varias veces.
	setup.setTimeout(180_000);
	await loadDemoData();
	// Variables para levantar el portal en inglés (capturas y Lighthouse en inglés, spec 014).
	writeEnglishVars();
});
