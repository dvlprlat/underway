<script lang="ts">
	import { resolve } from '$app/paths';
	import PartsBar from '#lib/components/report/PartsBar.svelte';
	import PendingList from '#lib/components/report/PendingList.svelte';
	import ReportShell from '#lib/components/report/ReportShell.svelte';
	import SummaryFacts from '#lib/components/report/SummaryFacts.svelte';
	import WorkingList from '#lib/components/report/WorkingList.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const summary = $derived(data.summary);
	const stagesHref = $derived(
		`${resolve('/p/[slug]', { slug: summary.header.project.slug })}/etapas`
	);
</script>

<svelte:head>
	<title>{m.page_title({ page: summary.header.project.name, portal: data.brand.name })}</title>
</svelte:head>

<ReportShell
	brand={data.brand}
	header={summary.header}
	activeTab="summary"
	isAdmin={data.isAdmin}
	now={data.now}
>
	{#if summary.kind === 'ready'}
		<div class="mt-7">
			<PartsBar parts={summary.parts} />
		</div>
		<SummaryFacts nextDate={summary.nextDate} recent={summary.recent} now={data.now} />
		<div
			class={summary.pending.length > 0
				? 'grid grid-cols-1 gap-x-12 md:grid-cols-2'
				: 'grid grid-cols-1'}
		>
			{#if summary.pending.length > 0}
				<PendingList items={summary.pending} now={data.now} />
			{/if}
			<WorkingList items={summary.working} {stagesHref} />
		</div>
	{/if}
</ReportShell>
