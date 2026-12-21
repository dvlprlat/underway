// Genera los tres correos de avance de las maquetas (`correo-avance`, `correo-bajada`,
// `correo-terminado`) con `progressEmail()` en `e2e/.reports/capturas/correos/` (spec 013, T014).
// Sirven para la pausa 2 (comparación contra maquetas) y para pruebas en Gmail y Outlook (§5).
//
// Con `--idioma en` (spec 014, T026) escribe, en `e2e/.reports/capturas-en/correos/`, los correos en inglés:
// el de código, la invitación y el de avance (con hitos, con bajada y de proyecto terminado), con contenido
// de ejemplo en inglés. `pnpm --filter @avances/portal tsx e2e/correos-muestra.ts --idioma en`.
import type { ProgressDigest } from '@avances/core';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	inviteEmail,
	otpEmail,
	progressEmail,
	type ProgressEmailInput
} from '#lib/server/email/templates.js';
import { DEMO_LANG } from './demo-language.js';
import { inDemoLanguage } from './labels.js';

const PORTAL_DIR = fileURLToPath(new URL('..', import.meta.url));
export const SAMPLE_EMAILS_DIR = path.join(
	PORTAL_DIR,
	'e2e',
	'.reports',
	DEMO_LANG === 'en' ? 'capturas-en' : 'capturas',
	'correos'
);

interface SampleSpec {
	id: string;
	input: ProgressEmailInput;
}

const ORIGIN = 'https://avances.example.com';

const SAMPLES: readonly SampleSpec[] = [
	{
		id: 'correo-avance',
		input: {
			project: 'Tienda en línea',
			client: 'Café Tres Ríos',
			reportUrl: `${ORIGIN}/p/tienda-en-linea`,
			unsubscribeUrl: `${ORIGIN}/baja/muestra-token-1`,
			oneClickUnsubscribeUrl: `${ORIGIN}/baja/muestra-token-1/un-clic`,
			preferencesUrl: `${ORIGIN}/correos`,
			comparedDay: '2026-12-15',
			baselineDay: '2026-12-07',
			digest: {
				headline: 'stages_finished',
				progress: { before: 70, after: 64, done: 128, total: 200 },
				finishedStages: [
					{
						name: 'Base del sitio',
						parts: [
							{ id: '001-servidor', title: 'Preparar el servidor', technical: true },
							{ id: '002-catalogo', title: 'Catálogo de productos', technical: false },
							{ id: '003-diseno', title: 'Diseño de la tienda', technical: false }
						]
					}
				],
				finishedParts: [{ id: '004-carrito', title: 'Carrito de compras', technical: false }],
				movedDates: [{ stage: 'Tienda abierta', from: '2026-12-20', to: '2027-01-10' }],
				reopenedParts: [],
				removedParts: [{ id: '005-cupones', title: 'Cupones', technical: false, total: 8 }],
				tasksAdded: 32,
				tasksRemoved: 8,
				tasksDone: 18,
				tasksUndone: 0,
				closedAt: null
			} satisfies ProgressDigest
		}
	},
	{
		id: 'correo-bajada',
		input: {
			project: 'Tienda en línea',
			client: 'Café Tres Ríos',
			reportUrl: `${ORIGIN}/p/tienda-en-linea`,
			unsubscribeUrl: `${ORIGIN}/baja/muestra-token-2`,
			oneClickUnsubscribeUrl: `${ORIGIN}/baja/muestra-token-2/un-clic`,
			preferencesUrl: `${ORIGIN}/correos`,
			comparedDay: '2026-12-17',
			baselineDay: '2026-12-15',
			digest: {
				headline: 'percent_dropped',
				progress: { before: 80, after: 74, done: 148, total: 200 },
				finishedStages: [],
				finishedParts: [],
				movedDates: [],
				reopenedParts: [],
				removedParts: [],
				tasksAdded: 30,
				tasksRemoved: 0,
				tasksDone: 4,
				tasksUndone: 0,
				closedAt: null
			} satisfies ProgressDigest
		}
	},
	{
		id: 'correo-terminado',
		input: {
			project: 'Tienda en línea',
			client: 'Café Tres Ríos',
			reportUrl: `${ORIGIN}/p/tienda-en-linea`,
			unsubscribeUrl: `${ORIGIN}/baja/muestra-token-3`,
			oneClickUnsubscribeUrl: `${ORIGIN}/baja/muestra-token-3/un-clic`,
			preferencesUrl: `${ORIGIN}/correos`,
			comparedDay: '2027-01-22',
			baselineDay: '2027-01-18',
			digest: {
				headline: 'project_finished',
				progress: { before: 96, after: 100, done: 214, total: 214 },
				finishedStages: [
					{
						name: 'Tienda abierta',
						parts: [
							{ id: '006-pagos', title: 'Pagos con tarjeta', technical: false },
							{ id: '007-envios', title: 'Envíos a domicilio', technical: false }
						]
					}
				],
				finishedParts: [],
				movedDates: [],
				reopenedParts: [],
				removedParts: [],
				tasksAdded: 0,
				tasksRemoved: 0,
				tasksDone: 9,
				tasksUndone: 0,
				closedAt: '2027-01-22T18:00:00.000Z'
			} satisfies ProgressDigest
		}
	}
];

/** Los mismos tres correos con contenido de ejemplo en inglés (`--idioma en`). */
const SAMPLES_EN: readonly SampleSpec[] = [
	{
		id: 'correo-avance',
		input: {
			project: 'Online store',
			client: 'Three Rivers Café',
			reportUrl: `${ORIGIN}/p/online-store`,
			unsubscribeUrl: `${ORIGIN}/baja/muestra-token-1`,
			oneClickUnsubscribeUrl: `${ORIGIN}/baja/muestra-token-1/un-clic`,
			preferencesUrl: `${ORIGIN}/correos`,
			comparedDay: '2026-12-15',
			baselineDay: '2026-12-07',
			digest: {
				headline: 'stages_finished',
				progress: { before: 70, after: 64, done: 128, total: 200 },
				finishedStages: [
					{
						name: 'Site foundation',
						parts: [
							{ id: '001-server', title: 'Set up the server', technical: true },
							{ id: '002-catalog', title: 'Product catalog', technical: false },
							{ id: '003-design', title: 'Store design', technical: false }
						]
					}
				],
				finishedParts: [{ id: '004-cart', title: 'Shopping cart', technical: false }],
				movedDates: [{ stage: 'Store launch', from: '2026-12-20', to: '2027-01-10' }],
				reopenedParts: [{ id: '006-search', title: 'Product search', technical: false, added: 3 }],
				removedParts: [{ id: '005-coupons', title: 'Coupons', technical: false, total: 8 }],
				tasksAdded: 35,
				tasksRemoved: 8,
				tasksDone: 18,
				tasksUndone: 2,
				closedAt: null
			} satisfies ProgressDigest
		}
	},
	{
		id: 'correo-bajada',
		input: {
			project: 'Online store',
			client: 'Three Rivers Café',
			reportUrl: `${ORIGIN}/p/online-store`,
			unsubscribeUrl: `${ORIGIN}/baja/muestra-token-2`,
			oneClickUnsubscribeUrl: `${ORIGIN}/baja/muestra-token-2/un-clic`,
			preferencesUrl: `${ORIGIN}/correos`,
			comparedDay: '2026-12-17',
			baselineDay: '2026-12-15',
			digest: {
				headline: 'percent_dropped',
				progress: { before: 80, after: 74, done: 148, total: 200 },
				finishedStages: [],
				finishedParts: [],
				movedDates: [],
				reopenedParts: [],
				removedParts: [],
				tasksAdded: 30,
				tasksRemoved: 0,
				tasksDone: 4,
				tasksUndone: 0,
				closedAt: null
			} satisfies ProgressDigest
		}
	},
	{
		id: 'correo-terminado',
		input: {
			project: 'Online store',
			client: 'Three Rivers Café',
			reportUrl: `${ORIGIN}/p/online-store`,
			unsubscribeUrl: `${ORIGIN}/baja/muestra-token-3`,
			oneClickUnsubscribeUrl: `${ORIGIN}/baja/muestra-token-3/un-clic`,
			preferencesUrl: `${ORIGIN}/correos`,
			comparedDay: '2027-01-22',
			baselineDay: '2027-01-18',
			digest: {
				headline: 'project_finished',
				progress: { before: 96, after: 100, done: 214, total: 214 },
				finishedStages: [
					{
						name: 'Store launch',
						parts: [
							{ id: '006-payments', title: 'Card payments', technical: false },
							{ id: '007-delivery', title: 'Home delivery', technical: false }
						]
					}
				],
				finishedParts: [],
				movedDates: [],
				reopenedParts: [],
				removedParts: [],
				tasksAdded: 0,
				tasksRemoved: 0,
				tasksDone: 9,
				tasksUndone: 0,
				closedAt: '2027-01-22T18:00:00.000Z'
			} satisfies ProgressDigest
		}
	}
];

export function writeSampleEmails(outDir: string = SAMPLE_EMAILS_DIR): string[] {
	mkdirSync(outDir, { recursive: true });
	const written: string[] = [];
	const meta: Record<string, { subject: string; headers: Record<string, string> }> = {};

	// Siempre los tres correos de avance; en inglés, además, el del código y el de la invitación.
	const emails: Array<{
		id: string;
		build: () => { html: string; text: string; subject: string; headers: Record<string, string> };
	}> = (DEMO_LANG === 'en' ? SAMPLES_EN : SAMPLES).map((sample) => ({
		id: sample.id,
		build: () => progressEmail(sample.input)
	}));
	if (DEMO_LANG === 'en') {
		emails.unshift(
			{
				id: 'correo-codigo',
				build: () => ({ ...otpEmail({ code: '482913' }), headers: {} })
			},
			{
				id: 'correo-invitacion',
				build: () => ({
					...inviteEmail({
						project: 'Online store',
						client: 'Three Rivers Café',
						loginUrl: `${ORIGIN}/login`
					}),
					headers: {}
				})
			}
		);
	}

	for (const sample of emails) {
		const rendered = inDemoLanguage(sample.build);
		const htmlPath = path.join(outDir, `${sample.id}.html`);
		const textPath = path.join(outDir, `${sample.id}.txt`);
		writeFileSync(htmlPath, rendered.html, 'utf8');
		writeFileSync(textPath, rendered.text, 'utf8');
		meta[sample.id] = { subject: rendered.subject, headers: rendered.headers };
		written.push(htmlPath, textPath);
	}

	const metaPath = path.join(outDir, 'meta.json');
	writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
	written.push(metaPath);
	return written;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
	const files = writeSampleEmails();
	console.log(`Correos de muestra escritos en ${SAMPLE_EMAILS_DIR} (${files.length} archivos).`);
}
