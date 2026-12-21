<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import TopBar from '#lib/components/TopBar.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { BrandView } from '#lib/server/brand.js';

	// Nunca muestra `page.error.message` ni datos del token: enlace inválido, alterado o de alguien
	// que ya no es del proyecto ven exactamente esta misma pantalla (FR-016, maqueta baja-invalida.html).
	const brand = $derived.by<BrandView>(() => {
		const raw = (page.data as { brand?: BrandView } | undefined)?.brand;
		return raw ?? { name: 'Underway', hasLogo: false };
	});
</script>

<svelte:head>
	<title>{m.page_title({ page: m.unsubscribe_invalid_title(), portal: brand.name })}</title>
</svelte:head>

<div class="min-h-screen bg-ground text-ink">
	<TopBar {brand} />

	<main class="mx-auto max-w-[1080px] px-4.5 py-14 sm:px-7">
		<div
			class="mx-auto max-w-[600px] rounded-lg border-2 border-ink bg-paper px-4.5 py-5 sm:px-6 sm:py-5.5"
		>
			<h1 class="mb-3.5 text-[2rem] leading-[1.12] font-medium tracking-[-0.03em] text-ink">
				{m.unsubscribe_invalid_heading()}
			</h1>
			<p class="text-ink">{m.unsubscribe_invalid_body()}</p>
			<p class="mt-5">
				<a href={resolve('/login')} class="button">{m.unsubscribe_invalid_login()}</a>
			</p>
		</div>
	</main>
</div>
