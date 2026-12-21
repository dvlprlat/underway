// Prueba de navegador de `/admin` y las cuatro pestañas del proyecto (spec 012, T021).
// Usa slugs únicos por corrida y nunca cambia el proyecto `demo` (lo prueba `project-view.e2e.ts`).
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { E2E_AVAILABLE, seedGithubConnectionWithError } from './github-data.js';
import { loginAsAdmin, loginAsDemoClient, textEmails } from './login.js';

const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 360, height: 780 };
const RUN_ID = Date.now().toString(36);
const CLIENT_NAME = `Cliente E2E ${RUN_ID}`;
const PROJECT_SLUG = `e2e-proy-${RUN_ID}`;
const PROJECT_NAME = `Proyecto E2E ${RUN_ID}`;
const INVITED_EMAIL = `invitado-${RUN_ID}@example.com`;
const RESEND_EMAIL = `reenvio-${RUN_ID}@example.com`;
const WIZARD_CLIENT = `Cliente Alta ${RUN_ID}`;
const WIZARD_PROJECT = `Proyecto Alta ${RUN_ID}`;
const WIZARD_SLUG = `proyecto-alta-${RUN_ID}`;
const WIZARD_RENAMED_SLUG = `proyecto-alta-edit-${RUN_ID}`;
const WIZARD_EMAIL = `alta-${RUN_ID}@example.com`;
const STANDALONE_CLIENT_SLUG = `e2e-cli-${RUN_ID}`;
const STANDALONE_CLIENT_NAME = `Cliente Suelto ${RUN_ID}`;

async function expectNoHorizontalScroll(page: Page, maxWidth: number): Promise<void> {
	const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
	expect(scrollWidth).toBeLessThanOrEqual(maxWidth);
}

// Llega al control solo con Tab (sin clic), comprueba que el foco se ve y lo activa con Enter.
async function pressWithKeyboard(page: Page, target: Locator): Promise<void> {
	await page.locator('body').click({ position: { x: 1, y: 1 } });
	let focused = false;
	for (let i = 0; i < 80 && !focused; i += 1) {
		await page.keyboard.press('Tab');
		focused = await target.evaluate((el) => el === document.activeElement);
	}
	expect(focused, 'el control se alcanza con Tab').toBe(true);
	const outline = await target.evaluate((el) => {
		const style = getComputedStyle(el);
		return { width: style.outlineWidth, style: style.outlineStyle, shadow: style.boxShadow };
	});
	expect(
		(outline.style !== 'none' && outline.width !== '0px') || outline.shadow !== 'none',
		'el foco se ve'
	).toBe(true);
	await Promise.all([page.waitForLoadState('load'), page.keyboard.press('Enter')]);
}

// Una sola entrada por actor para respetar el tope de 3 códigos por hora (T30).
test.describe.configure({ mode: 'serial' });

let adminContext: BrowserContext;
let adminPage: Page;

test.beforeAll(async ({ browser }) => {
	adminContext = await browser.newContext({ viewport: DESKTOP });
	adminPage = await adminContext.newPage();
});

test.afterAll(async () => {
	await adminContext.close();
});

test('inicio de administración: grupos, orden, enlaces y 2 clics para resolver (SC-003, SC-004)', async () => {
	await loginAsAdmin(adminPage, '/admin');

	// Sin JavaScript de cliente (`csr = false`): 0 `<script>` en `/admin`.
	expect(await adminPage.locator('script').count()).toBe(0);

	// 1. Grupo «Necesitan tu atención» con los 6 avisos en orden fijo
	const expectedNotices = [
		{
			label: 'El portal ya no puede leer el repo',
			href: '/admin/proyectos/aviso-sin-permiso/repositorio'
		},
		{
			label: 'La última lectura del repo falló',
			href: '/admin/proyectos/aviso-lectura/repositorio'
		},
		{
			label: 'Falta conectar el repo',
			href: '/admin/proyectos/aviso-sin-fuente/repositorio'
		},
		{
			label: 'El repo aún no envía avance',
			href: '/admin/proyectos/aviso-sin-avance/repositorio'
		},
		{
			label: 'Falta invitar al cliente',
			href: '/admin/proyectos/aviso-sin-personas/personas'
		},
		{
			label: 'El cliente aún no ha entrado',
			href: '/admin/proyectos/aviso-no-entra/personas'
		}
	];

	await expect(adminPage.getByRole('heading', { name: 'Necesitan tu atención' })).toBeVisible();
	await expect(adminPage.getByRole('heading', { name: 'Al corriente' })).toBeVisible();
	await expect(adminPage.getByText('y 1 aviso más').first()).toBeVisible();
	await expect(adminPage.getByRole('link', { name: 'Inventario' })).toBeVisible();

	// Comprueba orden en el DOM y destino exacto de cada enlace de aviso
	const bodyHtml = await adminPage.locator('main').innerHTML();
	let prevIndex = -1;
	for (const notice of expectedNotices) {
		const suffix = notice.href.replace(/^\//, '');
		const link = adminPage.locator(`a[href$="${suffix}"]`, { hasText: notice.label });
		await expect(link).toBeVisible();
		const pos = bodyHtml.indexOf(suffix);
		expect(pos, suffix).toBeGreaterThan(prevIndex);
		prevIndex = pos;
	}

	// Terminados ocultos hasta pedir `?terminados=1`
	await expect(adminPage.getByRole('heading', { name: 'Terminados' })).toHaveCount(0);
	await adminPage.getByRole('link', { name: /Ver \d+ proyectos? terminados?/ }).click();
	await adminPage.waitForURL('**/admin?terminados=1');
	await expect(adminPage.getByRole('heading', { name: 'Terminados' })).toBeVisible();
	await expect(adminPage.getByRole('link', { name: 'Sitio anterior' })).toBeVisible();

	// 2 clics desde `/admin` para resolver «El cliente aún no ha entrado»: clic 1 abre Personas, clic 2 reenvía
	await adminPage.goto('/admin');
	await adminPage
		.locator('a[href$="admin/proyectos/aviso-no-entra/personas"]', {
			hasText: 'El cliente aún no ha entrado'
		})
		.click();
	await adminPage.waitForURL('**/admin/proyectos/aviso-no-entra/personas');
	await adminPage.getByRole('button', { name: 'Volver a invitar' }).click();
	await expect(
		adminPage.getByText('Enviamos otra vez la invitación a compras-cafe@example.com.')
	).toBeVisible();
});

test('cuatro pestañas del proyecto: avisos, personas, llave vista una sola vez, repo y confirmaciones', async () => {
	// 1. Crear cliente y proyecto desde `/admin/nuevo`
	await adminPage.goto('/admin');
	await adminPage.getByRole('link', { name: 'Nuevo proyecto' }).click();
	await adminPage.waitForURL('**/admin/nuevo');
	await adminPage.getByLabel('Uno nuevo').check();
	await adminPage.getByLabel('Nombre del cliente nuevo').fill(CLIENT_NAME);
	await adminPage.getByLabel('Nombre del proyecto').fill(PROJECT_NAME);
	await adminPage.getByText('Elegir la dirección').click();
	await adminPage.getByLabel('Dirección del proyecto').fill(PROJECT_SLUG);
	await adminPage.getByRole('button', { name: 'Crear y seguir' }).click();
	await adminPage.waitForURL(`**/admin/nuevo/${PROJECT_SLUG}`);

	// 2. Resumen: sin `<script>`, cuatro pestañas, dos avisos e invitación directa
	await adminPage.goto(`/admin/proyectos/${PROJECT_SLUG}`);
	expect(await adminPage.locator('script').count()).toBe(0);
	await expect(adminPage.getByText('Falta conectar el repo.')).toBeVisible();
	await expect(adminPage.getByText('Falta invitar al cliente.')).toBeVisible();

	await adminPage.getByLabel('Correo electrónico').fill(INVITED_EMAIL);
	await adminPage.getByRole('button', { name: 'Enviar invitación' }).click();
	await expect(adminPage.getByText(INVITED_EMAIL).first()).toBeVisible();

	// 3. Navegación con teclado a la pestaña Personas, confirmación y Cancelar al quitar
	const peopleTab = adminPage
		.getByRole('navigation', { name: 'Secciones del proyecto' })
		.getByRole('link', { name: 'Personas' });
	await peopleTab.focus();
	await adminPage.keyboard.press('Enter');
	await adminPage.waitForURL(`**/admin/proyectos/${PROJECT_SLUG}/personas`);
	expect(await adminPage.locator('script').count()).toBe(0);
	await expect(adminPage.getByText(INVITED_EMAIL, { exact: true })).toBeVisible();

	await adminPage.getByRole('button', { name: `Quitar a ${INVITED_EMAIL}` }).click();
	await expect(adminPage.getByRole('heading', { name: `Quitar a ${INVITED_EMAIL}` })).toBeVisible();
	await adminPage.getByRole('link', { name: 'Cancelar' }).click();
	await adminPage.waitForURL(`**/admin/proyectos/${PROJECT_SLUG}/personas`);
	await expect(adminPage.getByText(INVITED_EMAIL, { exact: true })).toBeVisible();

	await adminPage.getByRole('button', { name: `Quitar a ${INVITED_EMAIL}` }).click();
	await adminPage.getByRole('button', { name: 'Sí, quitar' }).click();
	await expect(adminPage.getByText('Nadie tiene acceso todavía.')).toBeVisible();

	// 4. Repositorio: repos disponibles, llave vista una sola vez y revocación con confirmación
	await adminPage
		.getByRole('navigation', { name: 'Secciones del proyecto' })
		.getByRole('link', { name: 'Repositorio' })
		.click();
	await adminPage.waitForURL(`**/admin/proyectos/${PROJECT_SLUG}/repositorio`);
	expect(await adminPage.locator('script').count()).toBe(0);
	await expect(
		adminPage.getByRole('radio', { name: new RegExp(E2E_AVAILABLE[0].fullName.split('/')[1]) })
	).toBeVisible();

	// Abrir el plegable de llaves y generar una; comprobar Cache-Control: private, no-store
	await adminPage.getByText('Enviar el avance sin la App de GitHub').click();
	const [tokenResponse] = await Promise.all([
		adminPage.waitForResponse(
			(res) =>
				res.url().includes(`/admin/proyectos/${PROJECT_SLUG}/repositorio`) &&
				res.request().method() === 'POST'
		),
		adminPage.getByRole('button', { name: 'Generar llave' }).click()
	]);
	expect(tokenResponse.headers()['cache-control']).toBe('private, no-store');

	const revealRegion = adminPage.getByRole('status', {
		name: `Llave nueva para ${PROJECT_NAME}`
	});
	await expect(revealRegion).toBeVisible();
	const tokenText = (await revealRegion.locator('code').innerText()).trim();
	expect(tokenText).toMatch(/^avn_/);
	const prefix = tokenText.slice(0, 6);

	// En la siguiente carga por GET la llave completa desaparece y la sección abre sola por haber llave vigente
	await adminPage.goto(`/admin/proyectos/${PROJECT_SLUG}/repositorio`);
	expect(await adminPage.content()).not.toContain(tokenText);
	await expect(adminPage.getByText(`${prefix}…`, { exact: true })).toBeVisible();

	// Revocar: Cancelar no cambia nada; Sí, revocar la revoca
	await adminPage.getByRole('button', { name: `Revocar llave ${prefix}…` }).click();
	await expect(adminPage.getByText('Es la única vigente')).toBeVisible();
	await adminPage.getByRole('link', { name: 'Cancelar' }).click();
	await adminPage.waitForURL(`**/admin/proyectos/${PROJECT_SLUG}/repositorio`);
	await expect(adminPage.getByText(`${prefix}…`, { exact: true })).toBeVisible();

	await adminPage.getByRole('button', { name: `Revocar llave ${prefix}…` }).click();
	await adminPage.getByRole('button', { name: 'Sí, revocar' }).click();
	await expect(adminPage.getByText(`Llave ${prefix}… revocada.`)).toBeVisible();

	// 5. Repo conectado con error de lectura y desconexión con confirmación + Cancelar
	const repo = seedGithubConnectionWithError(PROJECT_SLUG, Date.now());
	await adminPage.goto(`/admin/proyectos/${PROJECT_SLUG}/repositorio`);
	await expect(adminPage.getByRole('heading', { name: repo })).toBeVisible();
	await expect(adminPage.getByText('003-falta')).toBeVisible();

	await adminPage.getByRole('button', { name: 'Desconectar' }).click();
	await expect(adminPage.getByRole('heading', { name: `Desconectar ${repo}` })).toBeVisible();
	await adminPage.getByRole('link', { name: 'Cancelar' }).click();
	await adminPage.waitForURL(`**/admin/proyectos/${PROJECT_SLUG}/repositorio`);
	await expect(adminPage.getByRole('heading', { name: repo })).toBeVisible();

	// 6. Ajustes: renombrar, terminar, reabrir y confirmación de borrar avance en `demo` (solo Cancelar)
	await adminPage
		.getByRole('navigation', { name: 'Secciones del proyecto' })
		.getByRole('link', { name: 'Ajustes' })
		.click();
	await adminPage.waitForURL(`**/admin/proyectos/${PROJECT_SLUG}/ajustes`);
	expect(await adminPage.locator('script').count()).toBe(0);

	await adminPage.getByLabel('Nombre del proyecto').fill(`${PROJECT_NAME} Editado`);
	await adminPage.getByRole('button', { name: 'Guardar nombre' }).click();
	await expect(
		adminPage.getByRole('heading', { level: 1, name: `${PROJECT_NAME} Editado` })
	).toBeVisible();

	// Correos de avance: el alta guiada los dejó encendidos; apagar y volver a encender sin confirmación.
	await expect(adminPage.getByText('Encendidos.')).toBeVisible();
	await pressWithKeyboard(adminPage, adminPage.getByRole('button', { name: 'Apagar los correos' }));
	await expect(
		adminPage.getByText(`Apagaste los correos de avance de ${PROJECT_NAME} Editado.`)
	).toBeVisible();
	await expect(adminPage.getByText('Apagados.')).toBeVisible();
	await pressWithKeyboard(
		adminPage,
		adminPage.getByRole('button', { name: 'Encender los correos' })
	);
	await expect(
		adminPage.getByText(`Encendiste los correos de avance de ${PROJECT_NAME} Editado.`)
	).toBeVisible();
	await expect(adminPage.getByText('Encendidos.')).toBeVisible();

	await adminPage.getByRole('button', { name: 'Marcar como terminado' }).click();
	await expect(adminPage.getByRole('button', { name: 'Reabrir' })).toBeVisible();
	await adminPage.getByRole('button', { name: 'Reabrir' }).click();
	await expect(adminPage.getByRole('button', { name: 'Marcar como terminado' })).toBeVisible();

	await adminPage.goto('/admin/proyectos/demo/ajustes');
	await adminPage.getByText('Borrar el avance guardado de una parte').click();
	await adminPage.getByRole('button', { name: 'Borrar avance' }).first().click();
	await expect(adminPage.getByRole('button', { name: 'Sí, borrar' })).toBeVisible();
	await adminPage.getByRole('link', { name: 'Cancelar' }).click();
	await adminPage.waitForURL('**/admin/proyectos/demo/ajustes');
});

test('volver a invitar: salen dos correos y el tercero dice a qué hora se podrá', async () => {
	const before = new Set(textEmails());
	const newEmailCount = () => textEmails().filter((f) => !before.has(f)).length;

	await adminPage.goto(`/admin/proyectos/${PROJECT_SLUG}/personas`);
	await adminPage.getByLabel('Correo electrónico').fill(RESEND_EMAIL);
	await adminPage.getByRole('button', { name: 'Enviar invitación' }).click();
	await expect(adminPage.getByText(`Enviamos la invitación a ${RESEND_EMAIL}.`)).toBeVisible();
	await expect.poll(newEmailCount).toBe(1);

	// Reenviar desde Personas: sale el segundo correo
	await adminPage.getByRole('button', { name: 'Volver a invitar' }).click();
	await expect(
		adminPage.getByText(`Enviamos otra vez la invitación a ${RESEND_EMAIL}.`)
	).toBeVisible();
	await expect.poll(newEmailCount).toBe(2);

	// Repetir dentro de la hora: bloqueado con hora y sin tercer correo
	await adminPage.getByRole('button', { name: 'Volver a invitar' }).click();
	await expect(
		adminPage.getByText(
			/Ya le enviamos otra invitación hace poco\. Podrás repetirla a las \d{2}:\d{2}\./
		)
	).toBeVisible();
	expect(newEmailCount()).toBe(2);
});

test('alta guiada en navegador: doble clic, corregir, abandonar y retomar sin JavaScript a 360 px', async ({
	browser
}) => {
	const plain = await browser.newContext({
		javaScriptEnabled: false,
		viewport: PHONE,
		storageState: await adminContext.storageState()
	});
	try {
		const page = await plain.newPage();

		// Paso 1: crear cliente nuevo y proyecto sin JavaScript a 360 px
		await page.goto('/admin/nuevo');
		expect(await page.locator('script').count()).toBe(0);
		await expectNoHorizontalScroll(page, 360);
		await page.getByLabel('Uno nuevo').check();
		await page.getByLabel('Nombre del cliente nuevo').fill(WIZARD_CLIENT);
		await page.getByLabel('Nombre del proyecto').fill(WIZARD_PROJECT);
		await page.getByRole('button', { name: 'Crear y seguir' }).click();
		await page.waitForURL(`**/admin/nuevo/${WIZARD_SLUG}`);
		await expectNoHorizontalScroll(page, 360);

		// Doble clic / repetir el mismo alta -> retoma sin duplicar y avisa
		await page.goto('/admin/nuevo');
		await page.getByLabel('Uno nuevo').check();
		await page.getByLabel('Nombre del cliente nuevo').fill(WIZARD_CLIENT);
		await page.getByLabel('Nombre del proyecto').fill(WIZARD_PROJECT);
		await page.getByRole('button', { name: 'Crear y seguir' }).click();
		await page.waitForURL(`**/admin/nuevo/${WIZARD_SLUG}?retomado=1`);
		await expect(
			page.getByText('Este proyecto ya existía sin terminar de configurar; seguimos desde aquí.')
		).toBeVisible();

		// Corregir paso 1 (?paso=nombre)
		await page.getByRole('link', { name: 'Cambiar' }).click();
		await page.waitForURL(`**/admin/nuevo/${WIZARD_SLUG}?paso=nombre`);
		await expectNoHorizontalScroll(page, 360);
		await page.getByLabel('Dirección del proyecto').fill(WIZARD_RENAMED_SLUG);
		await page.getByRole('button', { name: 'Guardar y seguir' }).click();
		await page.waitForURL(`**/admin/nuevo/${WIZARD_RENAMED_SLUG}`);

		// Abandonar en paso 2 -> desde Resumen «Continuar el alta» vuelve al paso 2
		await page.goto(`/admin/proyectos/${WIZARD_RENAMED_SLUG}`);
		await page.getByRole('link', { name: 'Continuar el alta' }).click();
		await page.waitForURL(`**/admin/nuevo/${WIZARD_RENAMED_SLUG}`);
		await expectNoHorizontalScroll(page, 360);

		// Hacerlo después en paso 2 -> pasa al paso 3
		await page.getByRole('link', { name: 'Hacerlo después' }).click();
		await page.waitForURL(`**/admin/nuevo/${WIZARD_RENAMED_SLUG}?paso=cliente`);
		await expectNoHorizontalScroll(page, 360);

		// Abandonar en paso 3 -> volver desde «Hacerlo después» al proyecto y retomar el alta
		await page.getByRole('link', { name: 'Hacerlo después' }).click();
		await page.waitForURL(`**/admin/proyectos/${WIZARD_RENAMED_SLUG}`);
		await page.goto(`/admin/nuevo/${WIZARD_RENAMED_SLUG}?paso=cliente`);

		// Invitar en paso 3 -> casilla marcada por defecto, desmarcar apaga y lo refleja el resumen final
		const notifyCheckbox = page.getByLabel(/Mandar correos de avance/);
		await expect(notifyCheckbox).toBeChecked();
		await notifyCheckbox.uncheck();
		await page.getByLabel('Correo de tu cliente').fill(WIZARD_EMAIL);
		await page.getByRole('button', { name: 'Enviar invitación' }).click();
		await expect(
			page.getByRole('heading', { level: 1, name: 'Tu proyecto está listo' })
		).toBeVisible();
		await expect(page.getByText(WIZARD_EMAIL, { exact: true })).toBeVisible();
		await expect(page.getByText('Correos de avance: apagados')).toBeVisible();
		await expect(page.getByText('Todavía falta conectar el repo.')).toBeVisible();
		await expectNoHorizontalScroll(page, 360);
	} finally {
		await plain.close();
	}
});

test('cuatro pestañas y confirmación sin JavaScript y sin desborde a 360 px', async ({
	browser
}) => {
	const plain = await browser.newContext({
		javaScriptEnabled: false,
		viewport: PHONE,
		storageState: await adminContext.storageState()
	});
	try {
		const page = await plain.newPage();
		for (const path of [
			'/admin',
			'/admin?terminados=1',
			'/admin/clientes',
			'/admin/administradores',
			`/admin/proyectos/${PROJECT_SLUG}`,
			`/admin/proyectos/${PROJECT_SLUG}/personas`,
			`/admin/proyectos/${PROJECT_SLUG}/repositorio`,
			`/admin/proyectos/${PROJECT_SLUG}/ajustes`,
			'/admin/proyectos/demo'
		]) {
			await page.goto(path);
			await expectNoHorizontalScroll(page, 360);
		}

		// El comando de administradores va plegado: abierto tampoco desborda (lleva la dirección del portal)
		await page.goto('/admin/administradores');
		await page.getByText('Agregar o quitar a alguien').click();
		const command = page.locator('code', { hasText: 'avances.mjs' });
		await expect(command).toBeVisible();
		await expect(command).toContainText(`AVANCES_URL=${new URL(page.url()).origin} node`);
		await expectNoHorizontalScroll(page, 360);
		expect(await command.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);

		// Confirmación de desconectar sin JS a 360 px
		await page.goto(`/admin/proyectos/${PROJECT_SLUG}/repositorio`);
		await page.getByRole('button', { name: 'Desconectar' }).click();
		await expect(page.getByRole('button', { name: 'Sí, desconectar' })).toBeVisible();
		await expectNoHorizontalScroll(page, 360);
		await page.getByRole('button', { name: 'Sí, desconectar' }).click();
		await expect(page.getByText('Repo desconectado.')).toBeVisible();

		// Desborde a 360 px con «Pasos para preparar el repo» abiertos (rutas largas)
		await page.goto('/admin/proyectos/demo/repositorio');
		await page.getByText('Pasos para preparar el repo').click();
		await expect(page.getByText('templates/github-workflow.yml')).toBeVisible();
		await expectNoHorizontalScroll(page, 360);

		// Y con el ejemplo del error de lectura abierto: el código se desplaza dentro de su caja
		await page.goto('/admin/proyectos/aviso-lectura/repositorio');
		await page.getByText('Ver un archivo de ejemplo').click();
		await expectNoHorizontalScroll(page, 360);
	} finally {
		await plain.close();
	}
});

test('clientes sin JavaScript: crear cliente sin proyecto, renombrarlo y aria-describedby con ayuda y error', async ({
	browser
}) => {
	const plain = await browser.newContext({
		javaScriptEnabled: false,
		viewport: PHONE,
		storageState: await adminContext.storageState()
	});
	try {
		const page = await plain.newPage();
		await page.goto('/admin/clientes');
		expect(await page.locator('script').count()).toBe(0);
		await expectNoHorizontalScroll(page, 360);

		// Abrir «Agregar un cliente sin proyecto» y «Elegir el identificador a mano»
		await page.getByText('Agregar un cliente sin proyecto').click();
		await page.getByText('Elegir el identificador a mano').click();
		const slugInput = page.locator('#new-client-slug');
		await expect(slugInput).toHaveAttribute('aria-describedby', 'new-client-slug-help');

		// Enviar identificador inválido -> aria-describedby enlaza error y ayuda
		await page.locator('#new-client-name').fill(STANDALONE_CLIENT_NAME);
		await slugInput.fill('INVALIDO!');
		await page.getByRole('button', { name: 'Crear cliente' }).click();
		await expect(slugInput).toHaveAttribute('aria-invalid', 'true');
		await expect(slugInput).toHaveAttribute(
			'aria-describedby',
			'new-client-slug-err new-client-slug-help'
		);
		await expect(page.locator('#new-client-slug-err')).toBeVisible();
		await expect(page.locator('#new-client-slug-help')).toBeVisible();

		// Corregir el identificador y crear el cliente sin proyecto
		await slugInput.fill(STANDALONE_CLIENT_SLUG);
		await page.getByRole('button', { name: 'Crear cliente' }).click();
		await expect(page.getByText(`Cliente ${STANDALONE_CLIENT_NAME} creado.`)).toBeVisible();
		await expect(page.getByText(STANDALONE_CLIENT_SLUG)).toBeVisible();

		// Renombrar ese cliente en navegador sin JS
		await page.getByText(`Cambiar nombre de ${STANDALONE_CLIENT_NAME}`).click();
		await page
			.locator(`#client-name-${STANDALONE_CLIENT_SLUG}`)
			.fill(`${STANDALONE_CLIENT_NAME} Editado`);
		await page
			.locator(`#client-name-${STANDALONE_CLIENT_SLUG}`)
			.locator('xpath=ancestor::form')
			.getByRole('button', { name: 'Guardar nombre' })
			.click();
		await expect(
			page.getByText(`${STANDALONE_CLIENT_NAME} Editado`, { exact: true })
		).toBeVisible();
		await expectNoHorizontalScroll(page, 360);
	} finally {
		await plain.close();
	}
});

test('enlace Administración visible para admin y viewer recibe el mismo 404 en todas las pestañas', async ({
	browser
}) => {
	await adminPage.setViewportSize(DESKTOP);
	await adminPage.goto('/');
	await expect(adminPage.getByRole('link', { name: 'Administración' })).toBeVisible();
	await adminPage.goto('/p/demo');
	await expect(adminPage.getByRole('link', { name: 'Administración' })).toBeVisible();

	const viewerContext = await browser.newContext({ viewport: DESKTOP });
	try {
		const page = await viewerContext.newPage();
		await loginAsDemoClient(page);

		await expect(page.getByRole('link', { name: 'Administración' })).toHaveCount(0);

		const refRes = await page.goto('/p/no-existe');
		expect(refRes?.status()).toBe(404);
		const refText = (await page.locator('body').innerText()).trim();

		for (const route of [
			'/admin',
			'/admin/nuevo',
			`/admin/nuevo/${PROJECT_SLUG}`,
			'/admin/clientes',
			'/admin/administradores',
			`/admin/proyectos/${PROJECT_SLUG}`,
			`/admin/proyectos/${PROJECT_SLUG}/personas`,
			`/admin/proyectos/${PROJECT_SLUG}/repositorio`,
			`/admin/proyectos/${PROJECT_SLUG}/ajustes`
		]) {
			const res = await page.goto(route);
			expect(res?.status(), route).toBe(404);
			expect((await page.locator('body').innerText()).trim(), route).toBe(refText);
		}
	} finally {
		await viewerContext.close();
	}
});
