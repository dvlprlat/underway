// Sustituto de `cloudflare:workers` en Vitest (acuerdo A2 con 003, research R8). Lo carga el alias
// del bloque `test` del proyecto `server` en vite.config.ts; en dev y build el adapter provee el
// módulo real. Solo se reproducen las dos piezas que usa el portal: `env` y `waitUntil`.
//
// Cada prueba llena `env` (D1 del arnés, buzón como EMAIL, secretos y vars) y, después de una acción
// que deja trabajo en segundo plano, espera las promesas con `flushWaitUntil()`.

/** Bindings y variables del Worker. Mutable: cada prueba asigna lo que necesita. */
export const env = {} as Env;

const pending: Promise<unknown>[] = [];

/** Igual que el de workerd: no bloquea, solo registra la promesa para esperarla después. */
export function waitUntil(promise: Promise<unknown>): void {
	pending.push(promise);
}

/** Promesas registradas con `waitUntil` que todavía no se esperaron. */
export function pendingWaitUntil(): readonly Promise<unknown>[] {
	return pending;
}

/** Espera todas las promesas registradas (también las que se registren mientras tanto) y vacía la lista. */
export async function flushWaitUntil(): Promise<PromiseSettledResult<unknown>[]> {
	const results: PromiseSettledResult<unknown>[] = [];
	while (pending.length > 0) {
		const batch = pending.splice(0, pending.length);
		results.push(...(await Promise.allSettled(batch)));
	}
	return results;
}

/** Vacía `env` y descarta las promesas pendientes, para empezar cada prueba desde cero. */
export function resetTestEnv(): void {
	for (const key of Object.keys(env)) {
		delete (env as unknown as Record<string, unknown>)[key];
	}
	pending.length = 0;
}
