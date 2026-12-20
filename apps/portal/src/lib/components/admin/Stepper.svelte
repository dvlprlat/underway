<script module lang="ts">
	import type { Snippet } from 'svelte';

	export type StepState = 'done' | 'current' | 'pending';

	export interface StepItem {
		number: 1 | 2 | 3;
		title: string;
		state: StepState;
		body: Snippet;
	}
</script>

<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';

	interface Props {
		label: string;
		steps: readonly StepItem[];
	}

	let { label, steps }: Props = $props();

	function circleClass(state: StepState): string {
		if (state === 'done') return 'bg-done';
		if (state === 'current') return 'bg-progress';
		return 'bg-ground';
	}

	function stateText(state: StepState): string {
		if (state === 'done') return m.admin_step_state_done();
		if (state === 'current') return m.admin_step_state_current();
		return m.admin_step_state_pending();
	}
</script>

<ol aria-label={label} class="m-0 list-none p-0">
	{#each steps as step, index (step.number)}
		<li
			aria-current={step.state === 'current' ? 'step' : undefined}
			class="grid grid-cols-[44px_minmax(0,1fr)] gap-x-3.5 sm:gap-x-[22px]"
		>
			<div class="flex flex-col items-center">
				<span
					aria-hidden="true"
					class="grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 border-ink font-semibold text-ink {circleClass(
						step.state
					)}"
				>
					{step.number}
				</span>
				{#if index < steps.length - 1}
					<span aria-hidden="true" class="w-0.5 flex-1 bg-ink"></span>
				{/if}
			</div>
			<div class="min-w-0 {index < steps.length - 1 ? 'pb-9' : 'pb-6'}">
				<h2
					class="flex min-h-11 items-center text-[1.5rem] leading-[1.08] font-medium tracking-[-0.03em] text-balance text-ink"
				>
					{step.title}
					<span class="sr-only"> ({stateText(step.state)})</span>
				</h2>
				{@render step.body()}
			</div>
		</li>
	{/each}
</ol>
