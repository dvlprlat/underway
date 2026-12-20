<script lang="ts">
	import type { DropCauses } from '@avances/core';
	import { formatCount, formatShortCalendarDate } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { HistoryDropView } from '#lib/server/report.js';

	interface Props {
		drops: HistoryDropView[];
		now: Date;
	}

	let { drops, now }: Props = $props();

	function formatCauses(causes: DropCauses): string {
		const parts: string[] = [];
		if (causes.more) {
			switch (causes.more.kind) {
				case 'stage_started':
					parts.push(
						m.report_history_cause_stage_started({
							stage: causes.more.stageName,
							count: causes.more.tasks,
							countText: formatCount(causes.more.tasks)
						})
					);
					break;
				case 'stage_more':
					parts.push(
						m.report_history_cause_stage_more({
							stage: causes.more.stageName,
							count: causes.more.tasks,
							countText: formatCount(causes.more.tasks)
						})
					);
					break;
				case 'multiple_more':
					parts.push(
						m.report_history_cause_multiple_more({
							count: causes.more.tasks,
							countText: formatCount(causes.more.tasks),
							parts: causes.more.parts,
							partsText: formatCount(causes.more.parts)
						})
					);
					break;
			}
		}
		if (causes.unfinished > 0) {
			parts.push(
				m.report_history_cause_unfinished({
					count: causes.unfinished,
					countText: formatCount(causes.unfinished)
				})
			);
		}
		return parts.join('. ');
	}

	function formatDropLine(drop: HistoryDropView): string {
		const week = formatShortCalendarDate(drop.week, now);
		const from = String(drop.fromPercent);
		const to = String(drop.toPercent);
		const causes = formatCauses(drop.causes);
		return causes
			? m.report_history_drop_line({ week, from, to, causes })
			: m.report_history_drop_line_plain({ week, from, to });
	}
</script>

{#if drops.length > 0}
	<section class="mt-7">
		<h2 class="mb-2.5 text-[1.1875rem] leading-[1.08] font-semibold tracking-[-0.01em] text-ink">
			{m.report_history_drops_heading()}
		</h2>
		<ol class="list-none p-0">
			{#each drops as drop (drop.number)}
				<li
					class="flex break-inside-avoid-page items-start gap-2.5 border-b border-rule py-2 text-ink"
				>
					<span
						aria-hidden="true"
						class="inline-grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 border-ink bg-paper text-[0.8125rem] font-semibold text-ink"
					>
						{drop.number}
					</span>
					<span class="min-w-0 wrap-anywhere">{formatDropLine(drop)}</span>
				</li>
			{/each}
		</ol>
	</section>
{/if}
