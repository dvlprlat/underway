<script lang="ts">
	import { resolve } from '$app/paths';
	import ChangeList from '#lib/components/report/ChangeList.svelte';
	import DropList from '#lib/components/report/DropList.svelte';
	import ReportShell from '#lib/components/report/ReportShell.svelte';
	import WeekChart from '#lib/components/report/WeekChart.svelte';
	import WeekTable from '#lib/components/report/WeekTable.svelte';
	import { formatShortCalendarDate } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const history = $derived(data.history);
	const allHref = $derived(
		`${resolve('/p/[slug]', { slug: history.header.project.slug })}/historial?todo=1`
	);
</script>

<svelte:head>
	<title>
		{m.page_title({
			page: m.report_history_title({ project: history.header.project.name }),
			portal: data.brand.name
		})}
	</title>
</svelte:head>

<ReportShell
	brand={data.brand}
	header={history.header}
	activeTab="history"
	isAdmin={data.isAdmin}
	now={data.now}
>
	{#if history.kind === 'ready'}
		<section class="mt-10">
			<h2 class="mb-2.5 text-[1.1875rem] leading-[1.08] font-semibold tracking-[-0.01em] text-ink">
				{m.report_history_chart_heading()}
			</h2>
			<WeekChart weeks={history.weeks} now={data.now} />
		</section>
		<DropList drops={history.drops} now={data.now} />
		<WeekTable weeks={history.weeks} now={data.now} />
		<ChangeList
			groups={history.changeGroups}
			remainingChanges={history.remainingChanges}
			{allHref}
			now={data.now}
		/>
	{:else if history.kind === 'short'}
		<section class="mt-10">
			<h2 class="mb-2.5 text-[1.1875rem] leading-[1.08] font-semibold tracking-[-0.01em] text-ink">
				{m.report_history_chart_heading()}
			</h2>
			<p class="text-ink">
				{m.report_history_short({ date: formatShortCalendarDate(history.since, data.now) })}
			</p>
		</section>
	{:else if history.kind === 'unavailable'}
		<section class="mt-10">
			<h2 class="mb-2.5 text-[1.1875rem] leading-[1.08] font-semibold tracking-[-0.01em] text-ink">
				{m.report_history_chart_heading()}
			</h2>
			<p class="text-ink">{m.report_history_unavailable()}</p>
		</section>
	{/if}
</ReportShell>
