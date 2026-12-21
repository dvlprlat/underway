// Red de seguridad de spec 014 (T002, SC-002): el asunto, el HTML y el texto plano en español de los tres
// correos, con datos fijos, quedan fijados en `__snapshots__/` ANTES de tocar el mecanismo de idioma.
// Estos archivos no se regeneran en este spec: son la prueba de que la instancia sin `PORTAL_LANG` manda
// exactamente los mismos correos que hoy.
import type { ProgressDigest } from '@avances/core';
import { describe, expect, it } from 'vitest';
import { inviteEmail, otpEmail, progressEmail, type EmailContent } from './templates.js';

const LOGO = { url: 'https://avances.astel.mx/marca/logo-correo.png?v=0a1b2c3d', height: 40 };

const progressCommon = {
	project: 'Tienda en línea',
	client: 'Café Tres Ríos',
	reportUrl: 'https://avances.astel.mx/p/tienda-en-linea',
	unsubscribeUrl: 'https://avances.astel.mx/baja/tok.1.2',
	oneClickUnsubscribeUrl: 'https://avances.astel.mx/baja/tok.1.2/un-clic',
	preferencesUrl: 'https://avances.astel.mx/correos',
	comparedDay: '2026-12-15',
	baselineDay: '2026-12-07'
};

// Con hitos: etapa y parte terminadas, fechas movidas, parte que vuelve a desarrollo y tareas hechas.
const milestonesDigest: ProgressDigest = {
	headline: 'stages_finished',
	progress: { before: 70, after: 74, done: 148, total: 200 },
	finishedStages: [
		{
			name: 'Base del sitio',
			parts: [
				{ id: '001', title: 'Preparar el servidor', technical: true },
				{ id: '002', title: 'Catálogo de productos', technical: false }
			]
		}
	],
	finishedParts: [{ id: '003', title: 'Carrito de compras', technical: false }],
	movedDates: [
		{ stage: 'Tienda abierta', from: '2026-12-20', to: '2027-01-10' },
		{ stage: 'Lanzamiento', from: '2027-02-01', to: null }
	],
	reopenedParts: [{ id: '004', title: 'Acceso', technical: false, added: 3 }],
	removedParts: [],
	tasksAdded: 0,
	tasksRemoved: 0,
	tasksDone: 18,
	tasksUndone: 0,
	closedAt: null
};

// Con bajada: el alcance creció y el porcentaje bajó.
const dropDigest: ProgressDigest = {
	headline: 'percent_dropped',
	progress: { before: 80, after: 64, done: 128, total: 200 },
	finishedStages: [],
	finishedParts: [],
	movedDates: [],
	reopenedParts: [],
	removedParts: [],
	tasksAdded: 40,
	tasksRemoved: 0,
	tasksDone: 6,
	tasksUndone: 0,
	closedAt: null
};

const cases: [string, () => EmailContent][] = [
	['codigo', () => otpEmail({ code: '048213' })],
	[
		'codigo-con-marca-y-logo',
		() => otpEmail({ code: '048213', brandName: 'Taller Sol', logo: LOGO })
	],
	[
		'invitacion',
		() =>
			inviteEmail({
				project: 'Tienda en línea',
				client: 'Café Tres Ríos',
				loginUrl: 'https://avances.astel.mx/login'
			})
	],
	['avance-con-hitos', () => progressEmail({ ...progressCommon, digest: milestonesDigest })],
	['avance-con-bajada', () => progressEmail({ ...progressCommon, digest: dropDigest, logo: LOGO })]
];

describe('correos en español: instantáneas de spec 014 (T002)', () => {
	for (const [name, build] of cases) {
		it(name, async () => {
			const email = build();
			await expect(email.subject).toMatchFileSnapshot(`__snapshots__/${name}.subject.txt`);
			await expect(email.html).toMatchFileSnapshot(`__snapshots__/${name}.html`);
			await expect(email.text).toMatchFileSnapshot(`__snapshots__/${name}.text.txt`);
		});
	}
});
