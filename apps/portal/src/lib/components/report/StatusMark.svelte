<script lang="ts">
	import type { SpecStatus } from '@avances/core';

	export type StatusMarkKind = SpecStatus | 'pending';

	interface Props {
		kind: StatusMarkKind;
		/** Etiqueta visible del estado (el cuadro es siempre decorativo). */
		label: string;
	}

	let { kind, label }: Props = $props();

	const boxClass = $derived(
		kind === 'done' ? 'bg-done' : kind === 'in_progress' ? 'bg-progress' : 'bg-paper'
	);
</script>

<span class="inline-flex items-center gap-2">
	<span
		aria-hidden="true"
		class={`inline-block h-3 w-3 shrink-0 rounded-[3px] border-[1.5px] border-ink ${boxClass}`}
	></span>
	<span>{label}</span>
</span>
