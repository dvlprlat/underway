// Esquema del envío a `POST /api/ingest` (§5.1, data-model.md §3), con los límites de T45. Lo usan
// el CLI (al construirlo) y el portal (al recibirlo). `status` no viaja: el portal lo deriva.
import { z } from 'zod';
import { avancesConfigSchema, projectSlugSchema, specIdSchema } from './config.ts';
import { MAX_PHASE, MAX_TASK_TEXT } from './clean.ts';

export const SCHEMA_VERSION = 1;
export const MAX_SPECS = 500;
export const MAX_TASKS = 10_000;

/** Mensaje de `invalid_payload` cuando el CLI es de otra versión (T43). */
export const SCHEMA_VERSION_MESSAGE =
	'Versión de envío no soportada. Actualiza .github/avances.mjs con la última de templates/avances.mjs.';

const COMMIT_PATTERN = /^[0-9a-f]{7,64}$/;
const commitSchema = z.string().refine((v) => COMMIT_PATTERN.test(v), {
	message: 'debe ser un sha de git en hexadecimal (7 a 64 caracteres)'
});

/** Una tarea como viaja en el envío y como se guarda en `spec_states.items_json` (lo lee `notices.ts`). */
export const taskItemSchema = z.strictObject({
	text: z.string().min(1).max(MAX_TASK_TEXT),
	done: z.boolean(),
	phase: z.string().max(MAX_PHASE).nullable()
});

const payloadSpecSchema = z
	.strictObject({
		id: specIdSchema,
		files: z.strictObject({ spec: z.boolean(), plan: z.boolean(), tasks: z.boolean() }),
		tasks: z.strictObject({
			total: z.int().min(0).max(MAX_TASKS),
			done: z.int().min(0)
		}),
		items: z.array(taskItemSchema).max(MAX_TASKS).optional()
	})
	.superRefine((spec, ctx) => {
		if (spec.tasks.done > spec.tasks.total) {
			ctx.addIssue({
				code: 'custom',
				path: ['tasks', 'done'],
				message: `no puede ser mayor que tasks.total (${spec.tasks.total})`
			});
		}
		if (spec.items === undefined) return;
		if (spec.items.length !== spec.tasks.total) {
			ctx.addIssue({
				code: 'custom',
				path: ['items'],
				message: `tiene ${spec.items.length} tareas y tasks.total dice ${spec.tasks.total}`
			});
		}
		const done = spec.items.filter((i) => i.done).length;
		if (done !== spec.tasks.done) {
			ctx.addIssue({
				code: 'custom',
				path: ['items'],
				message: `tiene ${done} tareas hechas y tasks.done dice ${spec.tasks.done}`
			});
		}
	});

export const ingestPayloadSchema = z
	.strictObject({
		schemaVersion: z.custom<typeof SCHEMA_VERSION>((v) => v === SCHEMA_VERSION, {
			message: SCHEMA_VERSION_MESSAGE
		}),
		project: projectSlugSchema,
		branch: z.string().min(1).max(255),
		commit: commitSchema,
		baseCommit: commitSchema.nullable(),
		sentAt: z.iso.datetime(),
		full: z.boolean(),
		config: avancesConfigSchema.optional(),
		specs: z.array(payloadSpecSchema).max(MAX_SPECS)
	})
	.superRefine((payload, ctx) => {
		const seen = new Set<string>();
		payload.specs.forEach((spec, i) => {
			if (seen.has(spec.id)) {
				ctx.addIssue({
					code: 'custom',
					path: ['specs', i, 'id'],
					message: `spec repetido en el envío: "${spec.id}"`
				});
			}
			seen.add(spec.id);
		});
	});

export type IngestPayload = z.output<typeof ingestPayloadSchema>;
export type PayloadSpec = IngestPayload['specs'][number];
export type PayloadTaskItem = NonNullable<PayloadSpec['items']>[number];

/** `true` si alguno de los issues es del `schemaVersion` (para el mensaje de T43). */
export function isSchemaVersionIssue(issues: readonly { path: readonly PropertyKey[] }[]): boolean {
	return issues.some((i) => i.path.length === 1 && i.path[0] === 'schemaVersion');
}
