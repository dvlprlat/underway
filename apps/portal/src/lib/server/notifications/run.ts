// Tarea diaria de correos de avance (spec 013, contracts/tarea.md).
// Paso A: decidir qué proyectos mandan correo hoy (idempotente con `run_id` en un solo `db.batch`).
// Paso B: tomar entregas pendientes o fallidas (< 3 intentos), revalidar elegibilidad, renderizar y enviar.
// Paso C: limpiar `notification_runs` y `notification_deliveries` de más de 180 días.
import {
	addDays,
	parseDayState,
	parseProgressDigest,
	progressDigest,
	type ProgressDigest
} from '@avances/core';
import { and, asc, desc, eq, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { calendarDay, TIME_ZONE } from '#lib/calendar.js';
import { emailLogoFor, type BrandConfig } from '#lib/server/brand.js';
import type { Db } from '#lib/server/db/index.js';
import {
	clients,
	notificationDeliveries,
	notificationGlobalOptouts,
	notificationOptouts,
	notificationRuns,
	projectDays,
	projectMembers,
	projectNotifications,
	projects
} from '#lib/server/db/schema.js';
import type { OutgoingEmail, SendEmailFn } from '#lib/server/email/send.js';
import { localeForRecipient, withLocale } from '#lib/i18n/locale.js';
import { progressEmail } from '#lib/server/email/templates.js';
import { isRecipientEligible } from './eligible.js';
import { parseBaselineSkip, parseStoredConfig } from './settings.js';
import { signUnsubscribeToken } from './token.js';

export const MAX_DELIVERY_ATTEMPTS = 3;
export const STALE_SENDING_MS = 30 * 60 * 1000;
export const RETENTION_DAYS = 180;

export interface RenderProgressEmailInput {
	project: {
		id: string;
		slug: string;
		name: string;
		clientName: string;
	};
	recipient: {
		userId: string;
		email: string;
	};
	digest: ProgressDigest;
	comparedDay: string;
	baselineDay: string | null;
}

export type RenderProgressEmailFn = (
	input: RenderProgressEmailInput
) => Promise<OutgoingEmail> | OutgoingEmail;

export interface ProgressEmailRendererConfig {
	origin: string;
	secret: string;
	brand?: BrandConfig;
}

/**
 * Conecta `progressEmail()`, la marca (`readBrand` + logo T184) y los enlaces firmados de baja
 * con cabeceras RFC 8058 (`List-Unsubscribe`, `List-Unsubscribe-Post`) (T013, R8).
 */
export function createProgressEmailRenderer({
	origin,
	secret,
	brand
}: ProgressEmailRendererConfig): RenderProgressEmailFn {
	const baseOrigin = origin.replace(/\/+$/, '');
	const logo = brand ? emailLogoFor(brand, baseOrigin) : undefined;
	const brandName = brand?.name;

	return async ({ project, recipient, digest, comparedDay, baselineDay }) => {
		const token = await signUnsubscribeToken(secret, recipient.userId, project.id);
		const reportUrl = `${baseOrigin}/p/${encodeURIComponent(project.slug)}`;
		const unsubscribeUrl = `${baseOrigin}/baja/${token}`;
		const oneClickUnsubscribeUrl = `${baseOrigin}/baja/${token}/un-clic`;
		const preferencesUrl = `${baseOrigin}/correos`;

		// Un render por destinatario, en su idioma (spec 014, research R4).
		const content = withLocale(localeForRecipient({ email: recipient.email }), () =>
			progressEmail({
				project: project.name,
				client: project.clientName,
				reportUrl,
				unsubscribeUrl,
				oneClickUnsubscribeUrl,
				preferencesUrl,
				digest,
				comparedDay,
				baselineDay,
				brandName,
				logo
			})
		);

		return {
			to: recipient.email,
			...content
		};
	};
}

export interface RunProgressEmailsDeps {
	db: Db;
	render?: RenderProgressEmailFn;
	send?: SendEmailFn;
	log?: (line: string) => void;
}

export interface ProgressEmailRunResult {
	decided: number;
	sent: number;
	failed: number;
	skipped: number;
}

const MEXICO_HOUR_FORMAT = new Intl.DateTimeFormat('en-US', {
	hour: '2-digit',
	hourCycle: 'h23',
	timeZone: TIME_ZONE
});

const SAFE_ERROR_CODE_RE = /^[A-Za-z0-9_.-]{1,64}$/;

/** Hora local (0..23) en `America/Mexico_City`. */
export function mexicoHour(at: Date): number {
	return Number.parseInt(MEXICO_HOUR_FORMAT.format(at), 10);
}

function extractErrorCode(error: unknown): string {
	if (typeof error === 'object' && error !== null) {
		if ('code' in error && typeof error.code === 'string' && SAFE_ERROR_CODE_RE.test(error.code)) {
			return error.code;
		}
		if ('name' in error && typeof error.name === 'string' && SAFE_ERROR_CODE_RE.test(error.name)) {
			return error.name;
		}
	}
	return 'unknown_error';
}

function technicalIdsFromConfig(configJson: string | null): Set<string> {
	const config = parseStoredConfig(configJson);
	const ids = new Set<string>();
	if (!config) return ids;
	for (const etapa of config.etapas) {
		for (const spec of etapa.specs) {
			if (spec.tecnico) ids.add(spec.id);
		}
	}
	return ids;
}

function runWonSubquery(projectId: string, day: string, runId: string) {
	return sql`EXISTS (
		SELECT 1 FROM ${notificationRuns}
		WHERE ${notificationRuns.projectId} = ${projectId}
			AND ${notificationRuns.day} = ${day}
			AND ${notificationRuns.runId} = ${runId}
	)`;
}

/**
 * Conserva atómicamente en `baseline_skip_json` las marcas de borrado cuyo día es posterior a
 * `comparedDay` (P1-2), evitando perder un `resetSpec` hecho antes de la corrida o en paralelo.
 */
function pruneBaselineSkipSql(comparedDay: string) {
	return sql<string | null>`(
		SELECT CASE
			WHEN COUNT(*) = 0 THEN NULL
			ELSE json_group_array(json(value))
		END
		FROM json_each(COALESCE(${projectNotifications.baselineSkipJson}, '[]'))
		WHERE json_type(value) = 'object'
			AND json_extract(value, '$.day') > ${comparedDay}
	)`;
}

async function decideProjects(
	db: Db,
	today: string,
	yesterday: string,
	now: Date,
	log: (line: string) => void
): Promise<number> {
	const candidates = await db
		.select({
			projectId: projects.id,
			status: projects.status,
			closedAt: projects.closedAt,
			configJson: projects.configJson,
			baselineJson: projectNotifications.baselineJson,
			baselineStatus: projectNotifications.baselineStatus,
			baselineDay: projectNotifications.baselineDay,
			baselineSkipJson: projectNotifications.baselineSkipJson
		})
		.from(projectNotifications)
		.innerJoin(projects, eq(projects.id, projectNotifications.projectId))
		.leftJoin(
			notificationRuns,
			and(eq(notificationRuns.projectId, projects.id), eq(notificationRuns.day, today))
		)
		.where(and(eq(projectNotifications.enabled, true), isNull(notificationRuns.projectId)))
		.orderBy(asc(projects.id));

	let decided = 0;

	for (const proj of candidates) {
		// Paso A.1: fila más reciente de `project_days` con `day <= yesterday`.
		const [latestDay] = await db
			.select({ day: projectDays.day, stagesJson: projectDays.stagesJson })
			.from(projectDays)
			.where(and(eq(projectDays.projectId, proj.projectId), lte(projectDays.day, yesterday)))
			.orderBy(desc(projectDays.day))
			.limit(1);

		// Paso A.2: sin fila de `project_days`, no hay avance todavía y no se escribe `notification_runs`.
		if (!latestDay) continue;
		// P1-1 (FR-009): si la línea base es de un día posterior a la fila más reciente (p. ej. se
		// encendió hoy tras un avance del mismo día), no se compara contra ayer ni se escribe run.
		if (proj.baselineDay !== null && latestDay.day < proj.baselineDay) continue;
		const currentState = parseDayState(latestDay.stagesJson);
		if (!currentState) continue;

		const runId = crypto.randomUUID();
		const runWon = runWonSubquery(proj.projectId, today, runId);

		// Paso A.3: línea base vacía → se llena con el estado leído, sin correos (SC-005).
		const baselineState = proj.baselineJson ? parseDayState(proj.baselineJson) : null;
		if (!baselineState) {
			const [inserted] = await db.batch([
				db
					.insert(notificationRuns)
					.values({
						projectId: proj.projectId,
						day: today,
						runId,
						comparedDay: latestDay.day,
						baselineDay: null,
						digestJson: null,
						createdAt: now
					})
					.onConflictDoNothing({ target: [notificationRuns.projectId, notificationRuns.day] })
					.returning({ runId: notificationRuns.runId }),
				db
					.update(projectNotifications)
					.set({
						baselineJson: JSON.stringify(currentState),
						baselineStatus: proj.status,
						baselineDay: latestDay.day,
						baselineSkipJson: pruneBaselineSkipSql(latestDay.day),
						baselineAt: now
					})
					.where(and(eq(projectNotifications.projectId, proj.projectId), runWon))
			]);

			if (inserted.length > 0) {
				decided += 1;
				log(`notifications: proyecto=${proj.projectId} dia=${today} resultado=sin novedades`);
			}
			continue;
		}

		// Paso A.4: comparar contra la línea base.
		const digest: ProgressDigest | null = progressDigest({
			baseline: {
				state: baselineState,
				status: proj.baselineStatus ?? 'active'
			},
			current: {
				state: currentState,
				status: proj.status,
				closedAt: proj.closedAt
			},
			technical: technicalIdsFromConfig(proj.configJson),
			skip: new Set(parseBaselineSkip(proj.baselineSkipJson))
		});

		if (!digest) {
			const inserted = await db
				.insert(notificationRuns)
				.values({
					projectId: proj.projectId,
					day: today,
					runId,
					comparedDay: latestDay.day,
					baselineDay: proj.baselineDay,
					digestJson: null,
					createdAt: now
				})
				.onConflictDoNothing({ target: [notificationRuns.projectId, notificationRuns.day] })
				.returning({ runId: notificationRuns.runId });

			if (inserted.length > 0) {
				decided += 1;
				log(`notifications: proyecto=${proj.projectId} dia=${today} resultado=sin novedades`);
			}
			continue;
		}

		// Con resumen: run, entregas `pending` para personas elegibles y nueva línea base en un solo batch.
		const updatedAtMs = now.getTime();
		const [inserted] = await db.batch([
			db
				.insert(notificationRuns)
				.values({
					projectId: proj.projectId,
					day: today,
					runId,
					comparedDay: latestDay.day,
					baselineDay: proj.baselineDay,
					digestJson: JSON.stringify(digest),
					createdAt: now
				})
				.onConflictDoNothing({ target: [notificationRuns.projectId, notificationRuns.day] })
				.returning({ runId: notificationRuns.runId }),
			db
				.insert(notificationDeliveries)
				.select(
					db
						.select({
							projectId: projectMembers.projectId,
							day: sql<string>`${today}`.as('day'),
							userId: projectMembers.userId,
							status: sql<'pending'>`'pending'`.as('status'),
							attempts: sql<number>`0`.as('attempts'),
							lastErrorCode: sql<null>`NULL`.as('last_error_code'),
							updatedAt: sql<Date>`${updatedAtMs}`.as('updated_at'),
							sentAt: sql<null>`NULL`.as('sent_at')
						})
						.from(projectMembers)
						.leftJoin(
							notificationOptouts,
							and(
								eq(notificationOptouts.userId, projectMembers.userId),
								eq(notificationOptouts.projectId, projectMembers.projectId)
							)
						)
						.leftJoin(
							notificationGlobalOptouts,
							eq(notificationGlobalOptouts.userId, projectMembers.userId)
						)
						.where(
							and(
								eq(projectMembers.projectId, proj.projectId),
								isNull(notificationOptouts.userId),
								isNull(notificationGlobalOptouts.userId),
								runWon
							)
						)
				)
				.onConflictDoNothing({
					target: [
						notificationDeliveries.projectId,
						notificationDeliveries.day,
						notificationDeliveries.userId
					]
				}),
			db
				.update(projectNotifications)
				.set({
					baselineJson: JSON.stringify(currentState),
					baselineStatus: proj.status,
					baselineDay: latestDay.day,
					baselineSkipJson: pruneBaselineSkipSql(latestDay.day),
					baselineAt: now
				})
				.where(and(eq(projectNotifications.projectId, proj.projectId), runWon))
		]);

		if (inserted.length > 0) {
			decided += 1;
			log(`notifications: proyecto=${proj.projectId} dia=${today} resultado=${digest.headline}`);
		}
	}

	return decided;
}

async function deliverPendingEmails(
	db: Db,
	today: string,
	now: Date,
	render: RenderProgressEmailFn,
	send: SendEmailFn
): Promise<{ sent: number; failed: number; skipped: number }> {
	// Paso B.1: entregas en `sending` de hace más de 30 min (de cualquier día, P1-4) vuelven a
	// `failed` para que las colgadas de la última corrida de un día anterior sean visibles en Personas.
	const staleBefore = new Date(now.getTime() - STALE_SENDING_MS);
	await db
		.update(notificationDeliveries)
		.set({
			status: 'failed',
			lastErrorCode: sql`COALESCE(${notificationDeliveries.lastErrorCode}, 'timeout')`,
			updatedAt: now
		})
		.where(
			and(
				eq(notificationDeliveries.status, 'sending'),
				lt(notificationDeliveries.updatedAt, staleBefore)
			)
		);

	// Paso B.2: entregas de `today` en `pending` o `failed` con `attempts < 3`.
	const candidates = await db
		.select({
			projectId: notificationDeliveries.projectId,
			day: notificationDeliveries.day,
			userId: notificationDeliveries.userId
		})
		.from(notificationDeliveries)
		.where(
			and(
				eq(notificationDeliveries.day, today),
				or(
					eq(notificationDeliveries.status, 'pending'),
					and(
						eq(notificationDeliveries.status, 'failed'),
						lt(notificationDeliveries.attempts, MAX_DELIVERY_ATTEMPTS)
					)
				)
			)
		)
		.orderBy(asc(notificationDeliveries.projectId), asc(notificationDeliveries.userId));

	let sent = 0;
	let failed = 0;
	let skipped = 0;

	for (const delivery of candidates) {
		const deliveryKey = and(
			eq(notificationDeliveries.projectId, delivery.projectId),
			eq(notificationDeliveries.day, delivery.day),
			eq(notificationDeliveries.userId, delivery.userId)
		);

		// Toma atómica: si otra corrida ya la tomó, no envía duplicado.
		const claimed = await db
			.update(notificationDeliveries)
			.set({
				status: 'sending',
				attempts: sql`${notificationDeliveries.attempts} + 1`,
				updatedAt: now
			})
			.where(
				and(
					deliveryKey,
					inArray(notificationDeliveries.status, ['pending', 'failed']),
					lt(notificationDeliveries.attempts, MAX_DELIVERY_ATTEMPTS)
				)
			)
			.returning({ attempts: notificationDeliveries.attempts });

		if (claimed.length === 0) continue;

		// Revalidar elegibilidad de la persona y que el proyecto siga encendido (FR-007).
		const [recipient, [notif]] = await Promise.all([
			isRecipientEligible(db, delivery.projectId, delivery.userId),
			db
				.select({ enabled: projectNotifications.enabled })
				.from(projectNotifications)
				.where(eq(projectNotifications.projectId, delivery.projectId))
				.limit(1)
		]);

		if (!recipient || !notif?.enabled) {
			await db
				.update(notificationDeliveries)
				.set({ status: 'skipped', updatedAt: now })
				.where(deliveryKey);
			skipped += 1;
			continue;
		}

		const [[runRow], [projectRow]] = await Promise.all([
			db
				.select({
					digestJson: notificationRuns.digestJson,
					comparedDay: notificationRuns.comparedDay,
					baselineDay: notificationRuns.baselineDay
				})
				.from(notificationRuns)
				.where(
					and(
						eq(notificationRuns.projectId, delivery.projectId),
						eq(notificationRuns.day, delivery.day)
					)
				)
				.limit(1),
			db
				.select({
					id: projects.id,
					slug: projects.slug,
					name: projects.name,
					clientName: clients.name
				})
				.from(projects)
				.innerJoin(clients, eq(clients.id, projects.clientId))
				.where(eq(projects.id, delivery.projectId))
				.limit(1)
		]);

		const digest = runRow?.digestJson ? parseProgressDigest(runRow.digestJson) : null;
		if (!digest || !runRow?.comparedDay || !projectRow) {
			await db
				.update(notificationDeliveries)
				.set({ status: 'skipped', updatedAt: now })
				.where(deliveryKey);
			skipped += 1;
			continue;
		}

		try {
			const email = await render({
				project: projectRow,
				recipient,
				digest,
				comparedDay: runRow.comparedDay,
				baselineDay: runRow.baselineDay
			});
			await send(email);
			await db
				.update(notificationDeliveries)
				.set({
					status: 'sent',
					lastErrorCode: null,
					sentAt: now,
					updatedAt: now
				})
				.where(deliveryKey);
			sent += 1;
		} catch (error) {
			const errorCode = extractErrorCode(error);
			await db
				.update(notificationDeliveries)
				.set({
					status: 'failed',
					lastErrorCode: errorCode,
					updatedAt: now
				})
				.where(deliveryKey);
			failed += 1;
		}
	}

	return { sent, failed, skipped };
}

async function cleanupOldRecords(db: Db, today: string): Promise<void> {
	const cutoffDay = addDays(today, -RETENTION_DAYS);
	await db.batch([
		db.delete(notificationDeliveries).where(lt(notificationDeliveries.day, cutoffDay)),
		db.delete(notificationRuns).where(lt(notificationRuns.day, cutoffDay))
	]);
}

/**
 * Corre la tarea diaria de correos de avance para el instante `now` (contracts/tarea.md).
 * Si en `America/Mexico_City` todavía no son las 8:00, no hace nada.
 */
export async function runProgressEmails(
	deps: RunProgressEmailsDeps,
	now: Date = new Date()
): Promise<ProgressEmailRunResult> {
	if (mexicoHour(now) < 8) {
		return { decided: 0, sent: 0, failed: 0, skipped: 0 };
	}

	const log = deps.log ?? ((line: string) => console.info(line));
	const today = calendarDay(now);
	const yesterday = addDays(today, -1);

	const decided = await decideProjects(deps.db, today, yesterday, now, log);

	let sent = 0;
	let failed = 0;
	let skipped = 0;

	if (deps.render && deps.send) {
		const deliveryResult = await deliverPendingEmails(deps.db, today, now, deps.render, deps.send);
		sent = deliveryResult.sent;
		failed = deliveryResult.failed;
		skipped = deliveryResult.skipped;
	}

	// Paso C: limpieza solo en la primera corrida del día que decide algo.
	if (decided > 0) {
		await cleanupOldRecords(deps.db, today);
	}

	log(
		`notifications: corrida dia=${today} decididos=${decided} enviados=${sent} fallidos=${failed} omitidos=${skipped}`
	);

	return { decided, sent, failed, skipped };
}
