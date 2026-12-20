// Esquema de `.avances.yml` (§2, data-model.md §1). Lo usan el CLI (sobre el YAML ya parseado) y el
// portal (sobre `payload.config`). La salida lleva los valores por defecto aplicados y validarla de
// nuevo da lo mismo, así que es lo que se envía y lo que se guarda en `projects.config_json`.
import { z } from 'zod';
import { formatPath } from './issues.ts';

/** Slug de proyecto: minúsculas, números y guiones simples (§2). */
export const PROJECT_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** Nombre de carpeta de spec. No se impone `NNN-nombre`: Spec Kit también numera con fecha. */
export const SPEC_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export const projectSlugSchema = z
	.string()
	.max(64)
	.refine((v) => PROJECT_SLUG_PATTERN.test(v), {
		message: 'solo minúsculas, números y guiones simples (por ejemplo, tienda-cliente-x)'
	});

export const specIdSchema = z
	.string()
	.max(100)
	.refine((v) => SPEC_ID_PATTERN.test(v), {
		message:
			'debe ser el nombre de la carpeta en specs/: letras, números, punto, guion o guion bajo (por ejemplo, 001-setup)'
	});

const specEntrySchema = z
	.strictObject({
		id: specIdSchema,
		titulo: z.string().trim().min(1).max(200),
		tecnico: z.boolean().default(false),
		detalle: z.boolean().default(true)
	})
	// `tecnico: true` implica `detalle: false` aunque no se escriba (§2).
	.transform((entry) => (entry.tecnico ? { ...entry, detalle: false } : entry));

const etapaSchema = z.strictObject({
	nombre: z.string().trim().min(1).max(120),
	fecha_estimada: z.iso.date().optional(),
	specs: z.array(specEntrySchema).min(1)
});

const pendienteSchema = z.strictObject({
	que: z.string().trim().min(1).max(300),
	desde: z.iso.date()
});

export const avancesConfigSchema = z
	.strictObject({
		proyecto: projectSlugSchema,
		estado: z.enum(['activo', 'terminado']).default('activo'),
		etapas: z.array(etapaSchema).min(1),
		pendientes_cliente: z.array(pendienteSchema).default([])
	})
	.superRefine((config, ctx) => {
		const seenIds = new Map<string, string>();
		const seenStages = new Map<string, string>();
		config.etapas.forEach((etapa, i) => {
			const stagePath = formatPath(['etapas', i, 'nombre']);
			const prevStage = seenStages.get(etapa.nombre);
			if (prevStage) {
				ctx.addIssue({
					code: 'custom',
					path: ['etapas', i, 'nombre'],
					message: `etapa repetida: "${etapa.nombre}" (ya aparece en ${prevStage})`
				});
			} else {
				seenStages.set(etapa.nombre, stagePath);
			}
			etapa.specs.forEach((spec, j) => {
				const path = ['etapas', i, 'specs', j, 'id'];
				const prev = seenIds.get(spec.id);
				if (prev) {
					ctx.addIssue({
						code: 'custom',
						path,
						message: `id repetido: "${spec.id}" (ya aparece en ${prev})`
					});
				} else {
					seenIds.set(spec.id, formatPath(path));
				}
			});
		});
	});

export type AvancesConfig = z.output<typeof avancesConfigSchema>;
export type AvancesConfigInput = z.input<typeof avancesConfigSchema>;
export type Etapa = AvancesConfig['etapas'][number];
export type SpecEntry = Etapa['specs'][number];
export type Pendiente = AvancesConfig['pendientes_cliente'][number];
