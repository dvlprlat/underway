<script lang="ts">
	import ReportShell from '#lib/components/report/ReportShell.svelte';
	import StageRow from '#lib/components/report/StageRow.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const stages = $derived(data.stages);
</script>

<svelte:head>
	<title>
		{m.page_title({
			page: m.report_stages_title({ project: stages.header.project.name }),
			portal: data.brand.name
		})}
	</title>
</svelte:head>

<ReportShell
	brand={data.brand}
	header={stages.header}
	activeTab="stages"
	isAdmin={data.isAdmin}
	now={data.now}
>
	{#if stages.kind === 'ready'}
		<h2
			class="mt-10 mb-2.5 text-[1.1875rem] leading-[1.08] font-semibold tracking-[-0.01em] text-ink"
		>
			{m.report_stages_heading()}
		</h2>
		<div>
			{#each stages.stages as stage, index (`${index}-${stage.name}`)}
				<StageRow {stage} now={data.now} />
			{/each}
		</div>
		{#if stages.hasTechnicalParts}
			<p class="mt-6 -mb-4 text-sm text-muted">{m.report_technical_note()}</p>
		{/if}
	{/if}
</ReportShell>
