<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		detail: string;
		/** Enlace de acción principal del aviso cuando no se pasa `action`. */
		href?: string;
		actionLabel?: string;
		/** Acción personalizada (p. ej. un formulario para "Volver a invitar"). */
		action?: Snippet;
	}

	let { title, detail, href, actionLabel, action }: Props = $props();

	const titleWithPeriod = $derived(title.endsWith('.') ? title : `${title}.`);
</script>

<div
	class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-lg bg-notice px-5.5 py-4 text-ink"
>
	<p class="min-w-0 wrap-anywhere">
		<strong class="font-semibold">{titleWithPeriod}</strong>
		{detail}
	</p>
	{#if action}
		<div class="flex flex-wrap items-center gap-3">{@render action()}</div>
	{:else if href && actionLabel}
		<!-- eslint-disable svelte/no-navigation-without-resolve -- el enlace llega ya resuelto desde la ruta -->
		<a {href} class="button-secondary shrink-0">{actionLabel}</a>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	{/if}
</div>
