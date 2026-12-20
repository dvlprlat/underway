<script lang="ts">
	import type { BrandView } from '#lib/server/brand.js';

	interface Props {
		brand: BrandView;
	}

	let { brand }: Props = $props();
</script>

{#if brand.hasLogo}
	<img src="/marca/logo.svg" alt={brand.name} class="block h-10 w-auto sm:h-11" />
{:else}
	<span class="inline-flex items-center gap-2.5">
		<img src="/marca/icono.svg" alt="" width="32" height="32" class="block h-8 w-8 shrink-0" />
		<span class="text-xl font-semibold tracking-tight text-ink">{brand.name}</span>
	</span>
{/if}
