<script lang="ts">
	import type { SpecStatus } from '@avances/core';
	import PartTasks from '#lib/components/report/PartTasks.svelte';
	import StatusMark from '#lib/components/report/StatusMark.svelte';
	import { formatCount } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { PartView } from '#lib/server/report.js';

	interface Props {
		part: PartView;
		/** En `/imprimir` no se muestran listas de tareas (FR-040, T152). */
		printMode?: boolean;
	}

	let { part, printMode = false }: Props = $props();

	function partStatusLabel(status: SpecStatus): string {
		switch (status) {
			case 'done':
				return m.report_part_status_done();
			case 'in_progress':
				return m.report_part_status_in_progress();
			case 'planned':
				return m.report_part_status_planned();
			case 'defining':
				return m.report_part_status_defining();
			case 'not_started':
				return m.report_part_status_not_started();
		}
	}

	const label = $derived(partStatusLabel(part.status));
</script>

<li
	class="grid break-inside-avoid-page grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-4 gap-y-1 border-t border-rule py-2 text-[0.9375rem] md:grid-cols-[minmax(0,1fr)_132px_92px_52px] md:text-base"
>
	<div class="col-span-full min-w-0 wrap-anywhere text-ink md:col-span-1">
		<span>{part.title}</span>
		{#if part.technical}
			<span
				class="inline-block rounded-full border border-ink px-[9px] py-px align-baseline text-[0.8125rem] whitespace-nowrap text-ink"
			>
				{m.report_technical_tag()}
			</span>
		{/if}
		{#if !printMode && part.tasks && part.tasks.length > 0}
			<PartTasks tasks={part.tasks} partTitle={part.title} />
		{/if}
	</div>

	<span class="text-sm text-ink">
		<StatusMark kind={part.status} {label} />
	</span>

	<span class="text-sm text-ink">
		{#if part.percent !== null}
			{m.report_working_count({ done: formatCount(part.done), total: formatCount(part.total) })}
		{/if}
	</span>

	<span class="text-right text-sm text-ink">
		{#if part.percent !== null}
			{part.percent}%
		{/if}
	</span>
</li>
