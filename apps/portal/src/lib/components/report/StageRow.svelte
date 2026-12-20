<script lang="ts">
	import PartRow from '#lib/components/report/PartRow.svelte';
	import StatusMark from '#lib/components/report/StatusMark.svelte';
	import {
		formatCalendarDate,
		formatCount,
		formatMonthYear,
		formatShortCalendarDate
	} from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { StageStatus, StageView } from '#lib/server/report.js';

	interface Props {
		stage: StageView;
		now: Date;
		/** En `/imprimir`: se pinta abierta sin `<details>` ni tareas. */
		printMode?: boolean;
	}

	let { stage, now, printMode = false }: Props = $props();

	function stageStatusLabel(status: StageStatus): string {
		switch (status) {
			case 'done':
				return m.report_stage_status_done();
			case 'in_progress':
				return m.report_stage_status_in_progress();
			case 'not_started':
				return m.report_stage_status_not_started();
		}
	}

	const statusKind = $derived<'done' | 'in_progress' | 'pending'>(
		stage.status === 'not_started' ? 'pending' : stage.status
	);
	const statusLabel = $derived(stageStatusLabel(stage.status));

	const dateText = $derived.by(() => {
		if (stage.status === 'done') {
			return stage.finishedAt
				? m.report_stage_finished_month({ monthYear: formatMonthYear(stage.finishedAt) })
				: m.report_stage_finished();
		}
		if (stage.estimatedDate) {
			const formatted = formatCalendarDate(stage.estimatedDate);
			if (stage.dateNotice?.kind === 'adjusted') {
				return m.report_stage_date_adjusted({
					date: formatted,
					before: formatShortCalendarDate(stage.dateNotice.before, now)
				});
			}
			return formatted;
		}
		if (stage.dateNotice?.kind === 'removed') {
			return m.report_stage_date_removed({
				before: formatShortCalendarDate(stage.dateNotice.before, now)
			});
		}
		return m.report_stage_date_unscheduled();
	});

	const partsText = $derived(
		m.report_stage_parts_count({
			count: stage.parts.length,
			countText: formatCount(stage.parts.length)
		})
	);
	const metaLine = $derived(m.report_stage_meta({ datePart: dateText, parts: partsText }));
</script>

{#if printMode}
	<section class="report-stage border-b border-ink first-of-type:border-t">
		<div
			class="grid break-inside-avoid-page break-after-avoid-page grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3 md:grid-cols-[minmax(0,1fr)_132px_92px_52px]"
		>
			<div class="min-w-0">
				<h3 class="text-base font-semibold wrap-anywhere text-ink">{stage.name}</h3>
				<p class="text-sm wrap-anywhere text-muted">{metaLine}</p>
			</div>
			<span class="text-sm text-ink">
				<StatusMark kind={statusKind} label={statusLabel} />
			</span>
			<span class="hidden text-sm text-ink md:inline">
				{#if stage.progress.percent !== null}
					{m.report_working_count({
						done: formatCount(stage.progress.done),
						total: formatCount(stage.progress.total)
					})}
				{/if}
			</span>
			<strong
				class="col-start-2 row-start-1 text-right font-semibold text-ink md:col-start-auto md:row-start-auto"
			>
				{#if stage.progress.percent !== null}
					{stage.progress.percent}%
				{/if}
			</strong>
		</div>
		<ul class="list-none pb-3.5 pl-0 md:pl-8">
			{#each stage.parts as part, index (`${index}-${part.title}`)}
				<PartRow {part} printMode />
			{/each}
		</ul>
	</section>
{:else}
	<details
		class="report-stage border-b border-ink first-of-type:border-t"
		open={stage.open || undefined}
	>
		<summary
			class="group grid min-h-11 cursor-pointer grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3 text-ink md:grid-cols-[16px_minmax(0,1fr)_132px_92px_52px]"
		>
			<span class="min-w-0">
				<strong class="block font-semibold wrap-anywhere text-ink group-hover:underline">
					{stage.name}
				</strong>
				<span class="block text-sm wrap-anywhere text-muted">{metaLine}</span>
			</span>

			<span class="col-start-2 text-sm text-ink md:col-start-auto">
				<StatusMark kind={statusKind} label={statusLabel} />
			</span>

			<span class="hidden text-sm text-ink md:inline">
				{#if stage.progress.percent !== null}
					{m.report_working_count({
						done: formatCount(stage.progress.done),
						total: formatCount(stage.progress.total)
					})}
				{/if}
			</span>

			<strong
				class="col-start-3 row-start-1 text-right font-semibold text-ink md:col-start-auto md:row-start-auto"
			>
				{#if stage.progress.percent !== null}
					{stage.progress.percent}%
				{/if}
			</strong>
		</summary>

		<ul class="list-none pb-3.5 pl-0 md:pl-8">
			{#each stage.parts as part, index (`${index}-${part.title}`)}
				<PartRow {part} />
			{/each}
		</ul>
	</details>
{/if}
