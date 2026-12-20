// Prueba de navegador del reporte del cliente (spec 011, T024): el cliente entra con el código de
// su correo y revisa Resumen en `demo` y `demo-largo`, en escritorio (1280 px), en teléfono (360 px)
// y sin JavaScript. Los datos salen de `e2e/demo-data.ts` y `e2e/history-data.ts`.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { resendDemoRepo } from './demo-data.js';
import { loginAsMultiClient } from './login.js';

const DESKTOP = { width: 1280, height: 900 };
const DESKTOP_SHORT = { width: 1280, height: 600 };
const PHONE = { width: 360, height: 780 };
const NARROW_PHONE = { width: 320, height: 780 };

/** Ningún identificador interno (`001-base`, `003-carrito`, `018-expediente-clinico`) debe verse. */
const INTERNAL_SPEC_ID = /\b0\d{2}-[a-z]/;

/** Tareas de `004-pagos` (`detalle: false`): su texto nunca debe llegar al HTML del Resumen. */
const HIDDEN_TASKS = [
	'Dar de alta la cuenta con el proveedor de pagos',
	'Mostrar el formulario de la tarjeta',
	'Cobrar el total del pedido',
	'Avisar cuando el pago no se aprueba',
	'Mostrar la confirmación del pedido',
	'Enviar el recibo por correo',
	'Pedir la devolución de un pago',
	'Aprobar o rechazar una devolución',
	'Reembolsar a la tarjeta original',
	'Avisar al cliente del reembolso'
];

async function expectNoHorizontalScroll(page: Page): Promise<void> {
	const { scrollWidth, clientWidth } = await page.evaluate(() => ({
		scrollWidth: document.documentElement.scrollWidth,
		clientWidth: document.documentElement.clientWidth
	}));
	expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

/** Si Chromium le anuncia a un lector de pantalla que el control con ese nombre está abierto. */
async function announcedExpanded(page: Page, name: string): Promise<unknown> {
	const cdp = await page.context().newCDPSession(page);
	try {
		const { nodes } = await cdp.send('Accessibility.getFullAXTree');
		return nodes
			.filter((node) => node.name?.value === name)
			.flatMap((node) => node.properties ?? [])
			.find((property) => property.name === 'expanded')?.value.value;
	} finally {
		await cdp.detach();
	}
}

async function expectNoInternalIds(page: Page): Promise<void> {
	const text = await page.locator('body').innerText();
	expect(text).not.toMatch(INTERNAL_SPEC_ID);
	const html = await page.content();
	expect(html).not.toMatch(INTERNAL_SPEC_ID);
	for (const hidden of HIDDEN_TASKS) {
		expect(html).not.toContain(hidden);
	}
}

async function expectStickyHeaderAtBottom(page: Page, percent: string): Promise<void> {
	const canScroll = await page.evaluate(() => {
		window.scrollTo(0, document.documentElement.scrollHeight);
		return document.documentElement.scrollHeight > window.innerHeight;
	});
	expect(canScroll).toBe(true);

	const header = page.locator('.report-header-sticky');
	const box = await header.boundingBox();
	expect(box).not.toBeNull();
	const viewport = page.viewportSize();
	expect(viewport).not.toBeNull();
	if (box && viewport) {
		expect(box.y).toBeGreaterThanOrEqual(-1);
		expect(box.y).toBeLessThan(20);
		expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
	}
	await expect(header.getByText(percent, { exact: true })).toBeVisible();
	await page.evaluate(() => window.scrollTo(0, 0));
}

async function expectDemoSummary(page: Page): Promise<void> {
	await expect(page).toHaveTitle('Proyecto demo · Underway');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Proyecto demo');

	const sticky = page.locator('.report-header-sticky');
	await expect(sticky.getByText('55%', { exact: true })).toBeVisible();
	await expect(sticky.getByText('16 de 29 tareas')).toBeVisible();
	await expect(sticky.getByRole('link', { name: 'Resumen' })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await expect(sticky.getByRole('link', { name: 'Etapas' })).toBeVisible();
	await expect(sticky.getByRole('link', { name: 'Historial' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Imprimir' })).toBeVisible();

	const main = page.getByRole('main');
	await expect(main.getByText('Las 7 partes del proyecto:')).toBeVisible();
	await expect(main.getByText('1 terminada')).toBeVisible();
	await expect(main.getByText('3 en desarrollo')).toBeVisible();
	await expect(main.getByText('3 por empezar')).toBeVisible();
	await expect(
		main.getByRole('heading', { level: 2, name: 'Pendiente de tu parte' })
	).toBeVisible();
	await expect(main.getByText('Logotipo en alta resolución')).toBeVisible();
	await expect(main.getByText('Fotos de los productos del catálogo')).toBeVisible();
	await expect(
		main.getByRole('heading', { level: 2, name: 'En qué estamos trabajando' })
	).toBeVisible();
	await expect(main.getByText('Carrito de compras')).toBeVisible();
	await expectNoInternalIds(page);
}

async function expectDemoLargoSummary(page: Page): Promise<void> {
	await expect(page).toHaveTitle('Plataforma de citas y expedientes · Underway');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'Plataforma de citas y expedientes'
	);

	const sticky = page.locator('.report-header-sticky');
	await expect(sticky.getByText('84%', { exact: true })).toBeVisible();
	await expect(sticky.getByText('226 de 267 tareas')).toBeVisible();

	const main = page.getByRole('main');
	await expect(main.getByText('Las 33 partes del proyecto:')).toBeVisible();
	await expect(main.getByText('17 terminadas')).toBeVisible();
	await expect(main.getByText('5 en desarrollo')).toBeVisible();
	await expect(main.getByText('11 por empezar')).toBeVisible();
	await expect(
		main.getByRole('heading', { level: 2, name: 'Pendiente de tu parte' })
	).toBeVisible();
	await expect(
		main.getByRole('heading', { level: 2, name: 'En qué estamos trabajando' })
	).toBeVisible();
	await expect(main.getByText('Recetas con firma')).toBeVisible();
	await expectNoInternalIds(page);
}

// Una sola entrada para todas las pruebas: con las dos de `admin.e2e.ts` son 3 en total, el tope
// por minuto por IP (`SEND_OTP_IP`, max 3/60s). El aislamiento de miembro se prueba en `access.test.ts`.
test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
	context = await browser.newContext({ viewport: DESKTOP });
	page = await context.newPage();
});

test.afterAll(async () => {
	await context.close();
});

test('varios@example.com entra con código y ve el Resumen de demo y demo-largo a 1280 px', async () => {
	await loginAsMultiClient(page, '/p/demo');
	await page.setViewportSize(DESKTOP);
	await expectDemoSummary(page);
	await expect(
		page.locator('header').first().getByRole('link', { name: 'Imprimir completo', exact: true })
	).toBeVisible();
	await expectNoHorizontalScroll(page);

	await page.goto('/p/demo-largo');
	await expectDemoLargoSummary(page);
	await expectNoHorizontalScroll(page);

	// SC-001: el resumen del proyecto largo cabe en 1 000 px de alto o menos a 1280 px de ancho.
	const scrollHeight = await page.evaluate(() => document.documentElement.scrollHeight);
	expect(scrollHeight).toBeLessThanOrEqual(1000);
});

test('el encabezado fijo con el porcentaje sigue visible al bajar en escritorio y 360 px', async () => {
	await page.setViewportSize(DESKTOP_SHORT);
	await page.goto('/p/demo-largo');
	await expectStickyHeaderAtBottom(page, '84%');

	await page.setViewportSize(PHONE);
	await page.goto('/p/demo');
	await expectDemoSummary(page);
	await expectNoHorizontalScroll(page);

	// En 360 px, con varios proyectos, los tres enlaces de TopBar comparten un solo renglón y miden >= 44 px.
	const topNav = page.locator('header').first().getByRole('navigation');
	const projectsLink = topNav.getByRole('link', { name: 'Tus proyectos', exact: true });
	const printLink = topNav.getByRole('link', { name: 'Imprimir', exact: true });
	const logoutBtn = topNav.getByRole('button', { name: 'Cerrar sesión', exact: true });
	const [boxProjects, boxPrint, boxLogout] = await Promise.all([
		projectsLink.boundingBox(),
		printLink.boundingBox(),
		logoutBtn.boundingBox()
	]);
	expect(boxProjects).not.toBeNull();
	expect(boxPrint).not.toBeNull();
	expect(boxLogout).not.toBeNull();
	if (boxProjects && boxPrint && boxLogout) {
		expect(boxProjects.height).toBeGreaterThanOrEqual(44);
		expect(boxPrint.height).toBeGreaterThanOrEqual(44);
		expect(boxLogout.height).toBeGreaterThanOrEqual(44);
		expect(Math.abs(boxProjects.y - boxPrint.y)).toBeLessThan(4);
		expect(Math.abs(boxProjects.y - boxLogout.y)).toBeLessThan(4);
	}

	await expectStickyHeaderAtBottom(page, '55%');

	// Sin desborde horizontal tampoco a 320 px.
	await page.setViewportSize(NARROW_PHONE);
	await expectNoHorizontalScroll(page);
	await page.setViewportSize(PHONE);

	await page.goto('/p/demo-largo');
	await expectDemoLargoSummary(page);
	await expectNoHorizontalScroll(page);
	await expectStickyHeaderAtBottom(page, '84%');
});

test('sin JavaScript el Resumen de ambos proyectos se ve igual y sin etiquetas script', async ({
	browser
}) => {
	await page.setViewportSize(PHONE);
	await page.goto('/p/demo');
	const demoWithScript = await page.getByRole('main').innerText();
	await page.goto('/p/demo-largo');
	const largoWithScript = await page.getByRole('main').innerText();

	const plain = await browser.newContext({
		javaScriptEnabled: false,
		viewport: PHONE,
		storageState: await context.storageState()
	});
	try {
		const plainPage = await plain.newPage();

		await plainPage.goto('/p/demo');
		expect(await plainPage.locator('script').count()).toBe(0);
		await expectDemoSummary(plainPage);
		await expectNoHorizontalScroll(plainPage);
		expect(await plainPage.getByRole('main').innerText()).toBe(demoWithScript);

		await plainPage.goto('/p/demo-largo');
		expect(await plainPage.locator('script').count()).toBe(0);
		await expectDemoLargoSummary(plainPage);
		await expectNoHorizontalScroll(plainPage);
		expect(await plainPage.getByRole('main').innerText()).toBe(largoWithScript);
	} finally {
		await plain.close();
	}
});

test('Etapas en demo: todas abiertas, 5 estados, teclado, estado anunciado, sin tareas ocultas y 360 px', async () => {
	await page.setViewportSize(DESKTOP);
	await page.goto('/p/demo/etapas');
	await expect(page).toHaveTitle('Proyecto demo: Etapas · Underway');
	expect(await page.locator('script').count()).toBe(0);
	await expect(
		page.locator('.report-header-sticky').getByRole('link', { name: 'Etapas' })
	).toHaveAttribute('aria-current', 'page');

	// 7 partes (<= 12): las 3 etapas abren por defecto.
	await expect(page.locator('details.report-stage')).toHaveCount(3);
	await expect(page.locator('details.report-stage[open]')).toHaveCount(3);

	const main = page.getByRole('main');
	await expect(main.getByText('20 de diciembre de 2026, antes 5 de diciembre')).toBeVisible();
	for (const status of ['Por iniciar', 'En definición', 'Planeado', 'En desarrollo', 'Terminado']) {
		await expect(main.getByText(status, { exact: true }).first()).toBeVisible();
	}
	await expect(main.getByText('Técnico', { exact: true })).toHaveCount(1);
	await expect(
		main.getByText(
			'Técnico: partes técnicas del proyecto, no cambian lo que ves, pero lo hacen posible. Sus tareas cuentan en el porcentaje.'
		)
	).toHaveCount(1);

	// Sin identificadores internos ni texto de tareas ocultas (`004-pagos` tiene `detalle: false`).
	await expectNoInternalIds(page);

	// Solo 2 desplegables de tareas: Catálogo y Carrito (ni técnico, ni detalle:false, ni sin tareas).
	await expect(main.locator('ul details')).toHaveCount(2);

	const catalogSummary = main.locator('ul details summary', { hasText: 'Ver las 5 tareas' });
	const catalogName = 'Ver las 5 tareas de Catálogo de productos';
	expect(await announcedExpanded(page, catalogName)).toBe(false);
	await catalogSummary.focus();
	await page.keyboard.press('Enter');
	expect(await announcedExpanded(page, catalogName)).toBe(true);
	await expect(main.getByText('Mostrar la lista de productos con foto y precio')).toBeVisible();

	const cartSummary = main.locator('ul details summary', { hasText: 'Ver las 10 tareas' });
	await cartSummary.focus();
	await page.keyboard.press('Enter');
	const cartTasks = cartSummary.locator('xpath=..').getByRole('listitem');
	await expect(cartTasks.filter({ hasText: /^\s*Hecha\b/ })).toHaveCount(5);
	await expect(cartTasks.filter({ hasText: /^\s*Pendiente\b/ })).toHaveCount(5);

	await expectNoHorizontalScroll(page);
	await page.setViewportSize(PHONE);
	await expectNoHorizontalScroll(page);

	await catalogSummary.focus();
	await page.keyboard.press('Enter');
	expect(await announcedExpanded(page, catalogName)).toBe(false);
});

test('Etapas en demo-largo: solo abren las etapas en marcha, abre/cierra con teclado y sin desborde a 360 px', async () => {
	await page.setViewportSize(DESKTOP);
	await page.goto('/p/demo-largo/etapas');
	await expect(page).toHaveTitle('Plataforma de citas y expedientes: Etapas · Underway');
	expect(await page.locator('script').count()).toBe(0);

	// 33 partes (> 12): 9 etapas, solo 2 en marcha abiertas por defecto.
	await expect(page.locator('details.report-stage')).toHaveCount(9);
	await expect(page.locator('details.report-stage[open]')).toHaveCount(2);

	const main = page.getByRole('main');
	await expect(main.getByText('Terminada en junio de 2026 · 3 partes')).toBeVisible();
	await expect(
		main.getByText('15 de enero de 2027, antes 18 de diciembre · 5 partes')
	).toBeVisible();
	await expect(
		main.getByText(
			'Técnico: partes técnicas del proyecto, no cambian lo que ves, pero lo hacen posible. Sus tareas cuentan en el porcentaje.'
		)
	).toHaveCount(1);
	await expectNoInternalIds(page);

	// Abre con teclado la primera etapa cerrada ("Arranque").
	const firstStage = page.locator('details.report-stage').first();
	const firstSummary = firstStage.locator(':scope > summary');
	await expect(firstStage).not.toHaveAttribute('open', '');
	await firstSummary.focus();
	await page.keyboard.press('Enter');
	await expect(firstStage).toHaveAttribute('open', '');
	await expect(firstStage.getByText('Servidor y base de datos')).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(firstStage).not.toHaveAttribute('open', '');

	await expectNoHorizontalScroll(page);
	await page.setViewportSize(PHONE);
	await expectNoHorizontalScroll(page);
});

test('Historial en demo-largo: gráfica, causas, tabla, "Ver los N cambios anteriores" y 360 px', async () => {
	await page.setViewportSize(DESKTOP);
	await page.goto('/p/demo-largo/historial');
	await expect(page).toHaveTitle('Plataforma de citas y expedientes: Historial · Underway');
	expect(await page.locator('script').count()).toBe(0);
	await expect(
		page.locator('.report-header-sticky').getByRole('link', { name: 'Historial' })
	).toHaveAttribute('aria-current', 'page');

	const main = page.getByRole('main');
	await expect(main.getByRole('heading', { level: 2, name: 'Avance por semana' })).toBeVisible();
	await expect(
		main.getByRole('img', { name: /Avance por semana, del .* de 96% a 84%/ })
	).toBeVisible();

	// Causas de las bajadas
	await expect(main.getByRole('heading', { level: 2, name: 'Por qué bajó' })).toBeVisible();
	await expect(
		main.getByText(/bajó de 100% a 71%\. Empezó Expediente clínico, con 66 tareas\./)
	).toBeVisible();
	await expect(
		main.getByText(/bajó de 86% a 78%\. Empezó Cobros y facturas, con 23 tareas\./)
	).toBeVisible();
	await expect(
		main.getByText(/bajó de 86% a 84%\. Cobros y facturas: 17 tareas más\./)
	).toBeVisible();

	// Tabla plegada por defecto; abre con teclado y muestra las 13 semanas con última fila = 84%
	const tableDetails = main.locator('details', { hasText: 'Ver los datos en una tabla' });
	const tableSummary = tableDetails.locator('summary');
	await expect(tableDetails).not.toHaveAttribute('open', '');
	await tableSummary.focus();
	await page.keyboard.press('Enter');
	await expect(tableDetails).toHaveAttribute('open', '');
	const rows = tableDetails.locator('tbody tr');
	await expect(rows).toHaveCount(13);
	await expect(rows.last()).toContainText('84%');
	await expect(rows.last()).toContainText('226');
	await expect(rows.last()).toContainText('267');

	// Corte de cambios y enlace a `?todo=1`
	const moreLink = main.getByRole('link', {
		name: /Ver (el 1 cambio anterior|los \d+ cambios anteriores)/
	});
	await expect(moreLink).toBeVisible();
	const initialChanges = await main.locator('section:has(h2:text("Cambios")) li').count();
	expect(initialChanges).toBeGreaterThanOrEqual(10);

	await expectNoInternalIds(page);
	await expectNoHorizontalScroll(page);
	await page.setViewportSize(PHONE);
	await expectNoHorizontalScroll(page);

	// Al entrar a `?todo=1` aparecen todos los cambios y desaparece el enlace
	await page.setViewportSize(DESKTOP);
	await moreLink.click();
	await page.waitForURL('**/p/demo-largo/historial?todo=1');
	const allChanges = await page
		.getByRole('main')
		.locator('section:has(h2:text("Cambios")) li')
		.count();
	expect(allChanges).toBeGreaterThan(initialChanges);
	await expect(page.getByRole('link', { name: /cambios? anteriores?/ })).toHaveCount(0);
});

test('Historial en demo: reenviar el mismo avance no agrega cambios (SC-006)', async () => {
	await page.setViewportSize(DESKTOP);
	await page.goto('/p/demo/historial');
	await expect(page).toHaveTitle('Proyecto demo: Historial · Underway');
	expect(await page.locator('script').count()).toBe(0);

	const changesSection = page.getByRole('main').locator('section:has(h2:text("Cambios"))');
	const beforeText = await changesSection.innerText();
	await expectNoInternalIds(page);

	// Reenvío idéntico con el CLI contra `/api/ingest`
	resendDemoRepo();

	await page.reload();
	const afterText = await changesSection.innerText();
	expect(afterText).toBe(beforeText);

	await expectNoHorizontalScroll(page);
	await page.setViewportSize(PHONE);
	await expectNoHorizontalScroll(page);
});

test('Imprimir en demo-largo y demo: 33 partes visibles sin desplegables, sin tareas, controles ocultos en papel y PDF carta/A4', async ({
	browser
}) => {
	await page.setViewportSize(DESKTOP);
	await page.goto('/p/demo-largo/imprimir');
	await expect(page).toHaveTitle('Plataforma de citas y expedientes: Imprimir · Underway');

	// Único script permitido: `imprimir.js`. Con JS muestra el botón y oculta la nota.
	await expect(page.locator('script')).toHaveCount(1);
	await expect(page.locator('script')).toHaveAttribute('src', /imprimir\.js$/);
	await expect(page.getByRole('button', { name: 'Imprimir o guardar como PDF' })).toBeVisible();
	await expect(
		page.getByText('Para imprimir, usa la opción Imprimir de tu navegador.')
	).toBeHidden();

	// Cero <details>: todo abierto sin abrir nada. 9 etapas y las 33 partes visibles.
	await expect(page.locator('details')).toHaveCount(0);
	await expect(page.locator('section.report-stage')).toHaveCount(9);
	await expect(page.locator('section.report-stage ul li')).toHaveCount(33);
	await expect(page.locator('table tbody tr')).toHaveCount(13);
	await expect(page.getByRole('link', { name: /cambios? anteriores?/ })).toHaveCount(0);

	// Ningún texto de tareas ni identificadores internos en /imprimir (FR-040, T152).
	const largoHtml = await page.content();
	expect(largoHtml).not.toContain('Ver las 14 tareas');
	expect(largoHtml).not.toContain('Paso 1 de');
	await expectNoInternalIds(page);

	// En papel (`@media print`) desaparecen barra superior, botón de imprimir y enlace de regreso.
	await page.emulateMedia({ media: 'print' });
	await expect(page.locator('header').first()).toBeHidden();
	await expect(page.getByRole('button', { name: 'Imprimir o guardar como PDF' })).toBeHidden();
	await expect(page.getByRole('link', { name: 'Volver al reporte' })).toBeHidden();

	// En dos columnas angostas (hoja carta o tableta), el nombre de cada parte conserva su ancho.
	await page.setViewportSize({ width: 768, height: 1024 });
	const names = page.getByRole('main').locator('section', { hasText: 'En qué estamos trabajando' });
	const widths = await names
		.locator('li > span:first-child')
		.evaluateAll((spans) => spans.map((span) => span.getBoundingClientRect().width));
	expect(widths).toHaveLength(5);
	expect(Math.min(...widths)).toBeGreaterThan(180);
	await page.setViewportSize(DESKTOP);

	const letterPdf = await page.pdf({ format: 'Letter', printBackground: true });
	const a4Pdf = await page.pdf({ format: 'A4', printBackground: true });
	expect(letterPdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
	expect(a4Pdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
	expect(letterPdf.byteLength).toBeGreaterThan(10_000);
	expect(a4Pdf.byteLength).toBeGreaterThan(10_000);
	await page.emulateMedia({ media: 'screen' });

	// En `demo/imprimir` tampoco aparece ningún texto de tareas (ni siquiera las visibles de Catálogo).
	await page.goto('/p/demo/imprimir');
	const demoHtml = await page.content();
	expect(demoHtml).not.toContain('Mostrar la lista de productos con foto y precio');
	await expectNoInternalIds(page);

	// Sin JavaScript: el botón queda oculto y se muestra la indicación del navegador.
	const plain = await browser.newContext({
		javaScriptEnabled: false,
		viewport: DESKTOP,
		storageState: await context.storageState()
	});
	try {
		const plainPage = await plain.newPage();
		await plainPage.goto('/p/demo-largo/imprimir');
		await expect(
			plainPage.getByRole('button', { name: 'Imprimir o guardar como PDF' })
		).toBeHidden();
		await expect(
			plainPage.getByText('Para imprimir, usa la opción Imprimir de tu navegador.')
		).toBeVisible();
		await expect(plainPage.locator('section.report-stage ul li')).toHaveCount(33);
	} finally {
		await plain.close();
	}
});
