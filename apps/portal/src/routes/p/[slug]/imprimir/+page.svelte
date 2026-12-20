<script lang="ts">
	import { asset, resolve } from '$app/paths';
	import ChangeList from '#lib/components/report/ChangeList.svelte';
	import DropList from '#lib/components/report/DropList.svelte';
	import PartsBar from '#lib/components/report/PartsBar.svelte';
	import PendingList from '#lib/components/report/PendingList.svelte';
	import ReportShell from '#lib/components/report/ReportShell.svelte';
	import StageRow from '#lib/components/report/StageRow.svelte';
	import SummaryFacts from '#lib/components/report/SummaryFacts.svelte';
	import WeekChart from '#lib/components/report/WeekChart.svelte';
	import WeekTable from '#lib/components/report/WeekTable.svelte';
	import WorkingList from '#lib/components/report/WorkingList.svelte';
	import { formatShortCalendarDate } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const summary = $derived(data.summary);
	const stages = $derived(data.stages);
	const history = $derived(data.history);
	const reportHref = $derived(resolve('/p/[slug]', { slug: summary.header.project.slug }));
	const stagesHref = $derived(`${reportHref}/etapas`);
</script>

<svelte:head>
	<title>
		{m.page_title({
			page: m.report_print_title({ project: summary.header.project.name }),
			portal: data.brand.name
		})}
	</title>
	<script src={asset('imprimir.js')} defer></script>
</svelte:head>

<ReportShell
	brand={data.brand}
	header={summary.header}
	isAdmin={data.isAdmin}
	now={data.now}
	printMode
>
	<div class="mt-4 flex flex-wrap items-center gap-4 border-b border-rule pb-4 print:hidden">
		<button type="button" class="button" data-print-button hidden>
			{m.report_print_button()}
		</button>
		<p class="text-sm text-muted" data-print-fallback>{m.report_print_fallback()}</p>
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- reportHref se resuelve arriba -->
		<a class="link ml-auto inline-flex min-h-11 items-center" href={reportHref}>
			{m.report_print_back()}
		</a>
	</div>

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
				<PendingList items={summary.pending} now={data.now} showAll />
			{/if}
			<WorkingList items={summary.working} {stagesHref} showAll />
		</div>

		{#if stages && stages.kind === 'ready'}
			<section class="mt-10">
				<h2
					class="mb-2.5 text-[1.1875rem] leading-[1.08] font-semibold tracking-[-0.01em] text-ink"
				>
					{m.report_stages_heading()}
				</h2>
				<div>
					{#each stages.stages as stage, index (`${index}-${stage.name}`)}
						<StageRow {stage} now={data.now} printMode />
					{/each}
				</div>
				{#if stages.hasTechnicalParts}
					<p class="mt-6 text-sm text-muted">{m.report_technical_note()}</p>
				{/if}
			</section>
		{/if}

		{#if history && history.kind === 'ready'}
			<section class="mt-10">
				<h2
					class="mb-2.5 text-[1.1875rem] leading-[1.08] font-semibold tracking-[-0.01em] text-ink"
				>
					{m.report_history_chart_heading()}
				</h2>
				<WeekChart weeks={history.weeks} now={data.now} />
			</section>
			<DropList drops={history.drops} now={data.now} />
			<WeekTable weeks={history.weeks} now={data.now} printMode />
			<ChangeList groups={history.changeGroups} remainingChanges={0} now={data.now} />
		{:else if history && history.kind === 'short'}
			<section class="mt-10">
				<h2
					class="mb-2.5 text-[1.1875rem] leading-[1.08] font-semibold tracking-[-0.01em] text-ink"
				>
					{m.report_history_chart_heading()}
				</h2>
				<p class="text-ink">
					{m.report_history_short({ date: formatShortCalendarDate(history.since, data.now) })}
				</p>
			</section>
		{:else if history && history.kind === 'unavailable'}
			<section class="mt-10">
				<h2
					class="mb-2.5 text-[1.1875rem] leading-[1.08] font-semibold tracking-[-0.01em] text-ink"
				>
					{m.report_history_chart_heading()}
				</h2>
				<p class="text-ink">{m.report_history_unavailable()}</p>
			</section>
		{/if}
	{/if}
</ReportShell>
