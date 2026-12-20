<script lang="ts">
	interface Props {
		/** Porcentaje entero de 0 a 100. */
		percent: number;
		/** Usa el color `done` si es true o si el porcentaje es 100. */
		complete?: boolean;
	}

	let { percent, complete = false }: Props = $props();
	const clamped = $derived(Math.max(0, Math.min(100, Math.floor(percent))));
	const fillClass = $derived(complete || clamped === 100 ? 'fill-done' : 'fill-progress');
</script>

<div
	class="h-2.5 w-full overflow-hidden rounded-full border-[1.5px] border-ink bg-paper"
	aria-hidden="true"
>
	<svg viewBox="0 0 100 10" preserveAspectRatio="none" class="block h-full w-full">
		{#if clamped > 0}
			<rect x="0" y="0" width={clamped} height="10" class={fillClass} />
		{/if}
	</svg>
</div>
