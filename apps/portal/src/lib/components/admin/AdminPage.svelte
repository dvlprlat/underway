<script lang="ts">
	import type { Snippet } from 'svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { BrandView } from '#lib/server/brand.js';

	interface Props {
		brand: BrandView;
		/** Cuál enlace de la barra queda marcado. */
		section: 'projects' | 'admins';
		/** El `<h1>` y, por defecto, el título de la pestaña del navegador. */
		title: string;
		/** Título de la pestaña cuando difiere del `<h1>` (p. ej. "{proyecto}, Resumen"). */
		pageTitle?: string;
		/** Antepone "Error:" al título de la pestaña tras un envío fallido (research R9). */
		hasError?: boolean;
		/** Ancho angosto (`max-w-[780px]`) para el alta guiada. */
		narrow?: boolean;
		/** Sobre el título: el regreso a la lista. */
		eyebrow?: Snippet;
		/** A la derecha del título: la acción principal de la página. */
		actions?: Snippet;
		children: Snippet;
	}

	let {
		brand,
		section,
		title,
		pageTitle,
		hasError = false,
		narrow = false,
		eyebrow,
		actions,
		children
	}: Props = $props();

	const headTitle = $derived.by(() => {
		const base = m.page_title({ page: pageTitle ?? title, portal: brand.name });
		return hasError ? m.admin_title_error({ title: base }) : base;
	});
</script>

<svelte:head>
	<title>{headTitle}</title>
</svelte:head>

<!-- No es un layout a propósito (007 R3): cada página de /admin lo pinta. -->
<div class="min-h-screen bg-ground text-ink">
	<TopBar {brand} adminSection={section} />
	<main class="mx-auto px-4.5 pt-7 pb-12 sm:px-7 {narrow ? 'max-w-[780px]' : 'max-w-[1080px]'}">
		<div class="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
			<div class="min-w-0">
				{#if eyebrow}
					<div class="mb-1 text-muted">{@render eyebrow()}</div>
				{/if}
				<h1
					class="text-[2rem] leading-[1.08] font-medium tracking-[-0.03em] text-balance wrap-anywhere sm:text-[2.5rem]"
				>
					{title}
				</h1>
			</div>
			{#if actions}
				<div class="flex flex-wrap items-center gap-3">{@render actions()}</div>
			{/if}
		</div>
		{@render children()}
	</main>
</div>
