<script lang="ts">
	import { formatCount, formatShortCalendarDate } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { NextDateFact, RecentFact } from '#lib/server/report.js';

	interface Props {
		nextDate: NextDateFact;
		recent: RecentFact;
		now: Date;
	}

	let { nextDate, recent, now }: Props = $props();

	const nextDateText = $derived.by(() => {
		if (nextDate.kind === 'all_done') return m.report_fact_next_date_all_done();
		if (nextDate.kind === 'unscheduled') return m.report_fact_next_date_unscheduled();
		const date = formatShortCalendarDate(nextDate.date, now);
		return nextDate.overdue
			? m.report_fact_next_date_overdue({ stage: nextDate.stageName, date })
			: m.report_fact_next_date_value({ stage: nextDate.stageName, date });
	});

	const recentLabel = $derived(
		recent.kind === 'ready' && recent.partial
			? m.report_fact_recent_since_label({ date: formatShortCalendarDate(recent.since, now) })
			: m.report_fact_recent_label()
	);

	const scopeLabel = $derived(
		recent.kind === 'ready' && recent.partial
			? m.report_fact_scope_since_label({ date: formatShortCalendarDate(recent.since, now) })
			: m.report_fact_scope_label()
	);

	const recentText = $derived.by(() => {
		if (recent.kind === 'none') return m.report_fact_no_history();
		if (recent.kind === 'unavailable') return m.report_fact_unavailable();
		const base =
			recent.finished > 0
				? m.report_fact_finished_count({
						count: recent.finished,
						countText: formatCount(recent.finished)
					})
				: m.report_fact_finished_none();
		if (recent.unfinished > 0) {
			return m.report_fact_unfinished_suffix({
				base,
				count: recent.unfinished,
				countText: formatCount(recent.unfinished)
			});
		}
		return base;
	});

	const scopeText = $derived.by(() => {
		if (recent.kind === 'none') return m.report_fact_no_history();
		if (recent.kind === 'unavailable') return m.report_fact_unavailable();
		if (recent.tasksMore > 0 && recent.tasksFewer > 0) {
			return m.report_fact_scope_both({
				more: recent.tasksMore,
				moreText: formatCount(recent.tasksMore),
				fewerText: formatCount(recent.tasksFewer)
			});
		}
		if (recent.tasksMore > 0) {
			return m.report_fact_scope_more({
				count: recent.tasksMore,
				countText: formatCount(recent.tasksMore)
			});
		}
		if (recent.tasksFewer > 0) {
			return m.report_fact_scope_fewer({
				count: recent.tasksFewer,
				countText: formatCount(recent.tasksFewer)
			});
		}
		return m.report_fact_scope_none();
	});
</script>

<dl class="mt-4.5 grid grid-cols-1 gap-0 md:mt-6.5 md:grid-cols-3 md:gap-6">
	<div class="flex justify-between gap-3 py-1.25 md:block md:py-0">
		<dt class="text-sm text-muted">{m.report_fact_next_date()}</dt>
		<dd class="m-0 text-right font-semibold wrap-anywhere text-ink md:text-left">{nextDateText}</dd>
	</div>
	<div class="flex justify-between gap-3 py-1.25 md:block md:py-0">
		<dt class="text-sm text-muted">{recentLabel}</dt>
		<dd class="m-0 text-right font-semibold text-ink md:text-left">{recentText}</dd>
	</div>
	<div class="flex justify-between gap-3 py-1.25 md:block md:py-0">
		<dt class="text-sm text-muted">{scopeLabel}</dt>
		<dd class="m-0 text-right font-semibold text-ink md:text-left">{scopeText}</dd>
	</div>
</dl>
