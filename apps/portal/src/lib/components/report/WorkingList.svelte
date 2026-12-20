<script lang="ts">
	import ProgressBar from '#lib/components/report/ProgressBar.svelte';
	import { formatCount } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { WorkingPartView } from '#lib/server/report.js';

	interface Props {
		items: readonly WorkingPartView[];
		/** Enlace a Etapas cuando hay más de 5 partes en desarrollo. */
		stagesHref?: string;
		/** En la página de impresión muestra todas sin tope ni enlace. */
		showAll?: boolean;
	}

	const MAX_VISIBLE = 5;

	let { items, stagesHref, showAll = false }: Props = $props();

	const visible = $derived(showAll ? items : items.slice(0, MAX_VISIBLE));
	const hasOverflow = $derived(!showAll && items.length > MAX_VISIBLE);
</script>

<!-- Contenedor propio: la disposición depende del ancho de la columna, no de la ventana (en dos
     columnas a 768 px y en papel, el nombre quedaba aplastado). -->
<section class="@container">
	<h2 class="mt-10 mb-2.5 text-[1.1875rem] font-semibold tracking-[-0.01em] text-ink">
		{m.report_working_heading()}
	</h2>
	{#if items.length === 0}
		<p class="border-t border-ink pt-3 text-muted">{m.report_working_empty()}</p>
	{:else}
		<ul class="list-none border-t border-ink p-0">
			{#each visible as item, idx (`${item.stageName}-${item.title}-${idx}`)}
				<li
					class="grid break-inside-avoid grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-x-4 gap-y-1.5 border-b border-rule py-2.5 @md:grid-cols-[minmax(0,1fr)_110px_4.5rem] @md:gap-x-5"
				>
					<span class="min-w-0 wrap-anywhere text-ink">
						{item.title}
						<small class="block text-sm wrap-anywhere text-muted">{item.stageName}</small>
					</span>
					<div class="col-start-1 row-start-2 @md:col-start-2 @md:row-start-1">
						<ProgressBar percent={item.percent ?? 0} />
					</div>
					<span class="text-right text-sm text-ink">
						{m.report_working_count({
							done: formatCount(item.done),
							total: formatCount(item.total)
						})}
					</span>
				</li>
			{/each}
		</ul>
		{#if hasOverflow && stagesHref}
			<p class="mt-2">
				<!-- eslint-disable svelte/no-navigation-without-resolve -- el enlace llega ya resuelto desde la ruta -->
				<a href={stagesHref} class="link inline-flex min-h-11 items-center">
					{m.report_working_more({ countText: formatCount(items.length) })}
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			</p>
		{/if}
	{/if}
</section>
