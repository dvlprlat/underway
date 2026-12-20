// Pasos del alta (spec 012, data-model.md "Pasos del alta", FR-017). Reglas puras: el alta siempre abre
// en el primer paso pendiente, se haya dejado donde se haya dejado.
import { hasSource } from './attention.js';
import type { ProjectFacts } from './facts.js';

export type OnboardingStep = 'name' | 'repo' | 'client' | 'done';

/** Los valores de `?paso=`. */
const REQUESTED: Readonly<Record<string, OnboardingStep>> = {
	nombre: 'name',
	repo: 'repo',
	cliente: 'client'
};

/** Qué pasos están hechos. El primero siempre: el proyecto existe. */
export function doneSteps(
	facts: Pick<ProjectFacts, 'connection' | 'activeKeys' | 'people'>
): Record<'name' | 'repo' | 'client', boolean> {
	const { connection } = facts;
	const repoFails =
		connection !== null && (connection.status === 'no_access' || !!connection.error);
	return { name: true, repo: hasSource(facts) && !repoFails, client: facts.people.total > 0 };
}

export function currentStep(
	facts: Pick<ProjectFacts, 'connection' | 'activeKeys' | 'people'>,
	requested: string | null
): OnboardingStep {
	if (requested !== null && Object.hasOwn(REQUESTED, requested)) {
		return REQUESTED[requested];
	}
	const done = doneSteps(facts);
	if (!done.repo) return 'repo';
	return done.client ? 'done' : 'client';
}
