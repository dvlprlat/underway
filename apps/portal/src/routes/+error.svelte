<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import TopBar from '#lib/components/TopBar.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { BrandView } from '#lib/server/brand.js';

	// Nunca se muestra page.error.message, la URL ni el slug: el 404 de un proyecto ajeno y el de uno
	// inexistente son la misma página (FR-016, contracts/interfaces.md).
	const text = $derived.by(() => {
		if (page.status === 404) return { title: m.error_404_title(), body: m.error_404_body() };
		if (page.status === 503) return { title: m.error_503_title(), body: m.error_503_body() };
		return { title: m.error_generic_title(), body: m.error_generic_body() };
	});
	const brand = $derived.by<BrandView>(() => {
		const raw = (page.data as { brand?: BrandView } | undefined)?.brand;
		return raw ?? { name: 'Underway', hasLogo: false };
	});
</script>

<svelte:head>
	<title>{m.page_title({ page: text.title, portal: brand.name })}</title>
</svelte:head>

<TopBar {brand} />

<main class="mx-auto max-w-[1080px] px-4.5 py-10 sm:px-7">
	<div class="max-w-[26rem]">
		<h1 class="text-[1.875rem] leading-[1.08] font-medium tracking-[-0.03em] text-balance text-ink">
			{text.title}
		</h1>
		<p class="mt-2.5 text-ink">{text.body}</p>
		<p class="mt-2.5">
			<a href={resolve('/')} class="link inline-flex min-h-11 items-center">
				{m.error_home_link()}
			</a>
		</p>
	</div>
</main>
