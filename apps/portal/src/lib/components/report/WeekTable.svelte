<script lang="ts">
	import { formatCount, formatShortCalendarDate } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { HistoryWeekPoint } from '#lib/server/report.js';

	interface Props {
		weeks: HistoryWeekPoint[];
		now: Date;
		/** En `/imprimir` la tabla se muestra abierta sin `<details>`. */
		printMode?: boolean;
	}

	let { weeks, now, printMode = false }: Props = $props();
</script>

{#snippet tableMarkup()}
	<div class="mt-2 overflow-x-auto">
		<table class="w-full border-collapse text-left text-sm text-ink">
			<caption class="sr-only">{m.report_history_table_caption()}</caption>
			<thead>
				<tr class="border-b border-ink text-muted">
					<th scope="col" class="py-2 pr-4 font-semibold">{m.report_history_table_col_week()}</th>
					<th scope="col" class="py-2 pr-4 text-right font-semibold">
						{m.report_history_table_col_percent()}
					</th>
					<th scope="col" class="py-2 pr-4 text-right font-semibold">
						{m.report_history_table_col_done()}
					</th>
					<th scope="col" class="py-2 text-right font-semibold">
						{m.report_history_table_col_total()}
					</th>
				</tr>
			</thead>
			<tbody>
				{#each weeks as point (point.week)}
					<tr class="break-inside-avoid-page border-b border-rule">
						<th scope="row" class="py-2 pr-4 font-normal">
							{formatShortCalendarDate(point.week, now)}
						</th>
						<td class="py-2 pr-4 text-right font-semibold">
							{point.percent !== null ? `${point.percent}%` : m.report_history_table_no_percent()}
						</td>
						<td class="py-2 pr-4 text-right">{formatCount(point.done)}</td>
						<td class="py-2 text-right">{formatCount(point.total)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/snippet}

{#if printMode}
	<div class="mt-4">
		{@render tableMarkup()}
	</div>
{:else}
	<details class="mt-3 text-sm">
		<summary
			class="inline-flex min-h-8 cursor-pointer items-center font-semibold text-accent hover:underline"
		>
			{m.report_history_table_toggle()}
		</summary>
		{@render tableMarkup()}
	</details>
{/if}
