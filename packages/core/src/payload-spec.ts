// Un spec leído → un spec del envío (§5.1). Lo usan el CLI y la App de GitHub del portal (spec 009,
// R1), para que los dos caminos manden exactamente lo mismo.
import type { PayloadSpec } from './payload.ts';
import type { SpecReading } from './spec-reading.ts';

/**
 * Lo que no se muestra no se envía ni se guarda (principio III): `items` solo viaja si la entrada del
 * spec en `.avances.yml` tiene `detalle: true`. Un spec técnico (`tecnico: true` implica
 * `detalle: false`) o sin entrada va sin texto de tareas.
 */
export function toPayloadSpec(
	reading: SpecReading,
	entry: { detalle: boolean } | undefined
): PayloadSpec {
	const spec: PayloadSpec = { id: reading.id, files: reading.files, tasks: reading.tasks };
	if (entry?.detalle === true) spec.items = reading.items;
	return spec;
}
