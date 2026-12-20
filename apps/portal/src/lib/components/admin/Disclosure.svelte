<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		summary: string;
		/** Contexto adicional solo para lectores de pantalla cuando el resumen se repite en una lista. */
		srSuffix?: string;
		/** Abierto al cargar (sin JavaScript de cliente, después manda la persona). */
		open?: boolean;
		children: Snippet;
	}

	let { summary, srSuffix, open = false, children }: Props = $props();
</script>

<details class="disclosure" {open}>
	<summary>
		{summary}{#if srSuffix}<span class="sr-only">{` ${srSuffix}`}</span>{/if}
	</summary>
	<div class="pt-2.5">{@render children()}</div>
</details>
