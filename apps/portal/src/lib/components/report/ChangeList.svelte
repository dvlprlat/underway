<script lang="ts">
	import { formatCount, formatShortCalendarDate } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { HistoryChangeGroup, HistoryChangeItem } from '#lib/server/report.js';

	interface Props {
		groups: HistoryChangeGroup[];
		remainingChanges: number;
		/** Enlace a `?todo=1`; si no se pasa (como en `/imprimir`), no muestra el enlace. */
		allHref?: string;
		now: Date;
	}

	let { groups, remainingChanges, allHref, now }: Props = $props();

	function formatChange(item: HistoryChangeItem): string {
		switch (item.kind) {
			case 'added':
				return item.tasks !== null
					? m.report_change_added_tasks({
							part: item.title,
							count: item.tasks,
							countText: formatCount(item.tasks)
						})
					: m.report_change_added({ part: item.title });
			case 'removed':
				return item.tasks !== null
					? m.report_change_removed_tasks({
							part: item.title,
							count: item.tasks,
							countText: formatCount(item.tasks)
						})
					: m.report_change_removed({ part: item.title });
			case 'started':
				return m.report_change_started({
					part: item.title,
					count: item.tasks,
					countText: formatCount(item.tasks)
				});
			case 'finished':
				return item.tasks !== null
					? m.report_change_finished_tasks({
							part: item.title,
							count: item.tasks,
							countText: formatCount(item.tasks)
						})
					: m.report_change_finished({ part: item.title });
			case 'reopened':
				return m.report_change_reopened({ part: item.title });
			case 'stopped':
				return m.report_change_stopped({ part: item.title });
			case 'more':
				return m.report_change_more({
					part: item.title,
					count: item.count,
					countText: formatCount(item.count)
				});
			case 'fewer':
				return m.report_change_fewer({
					part: item.title,
					count: item.count,
					countText: formatCount(item.count)
				});
			case 'undone':
				return m.report_change_undone({
					part: item.title,
					count: item.count,
					countText: formatCount(item.count)
				});
			case 'date': {
				const from = formatShortCalendarDate(item.from, now);
				return item.to !== null
					? m.report_change_date_moved({
							stage: item.stageName,
							from,
							to: formatShortCalendarDate(item.to, now)
						})
					: m.report_change_date_removed({ stage: item.stageName, from });
			}
		}
	}
</script>

<section class="mt-10">
	<h2 class="mb-2.5 text-[1.1875rem] leading-[1.08] font-semibold tracking-[-0.01em] text-ink">
		{m.report_history_changes_heading()}
	</h2>

	{#if groups.length === 0}
		<p class="text-sm text-muted">{m.report_history_changes_empty()}</p>
	{:else}
		{#each groups as group (group.week)}
			<h3 class="mt-4.5 mb-1 text-[0.9375rem] font-semibold text-ink">
				{m.report_history_week_heading({ date: formatShortCalendarDate(group.week, now) })}
			</h3>
			<ul class="list-none border-t border-rule p-0">
				{#each group.items as item, index (`${group.week}-${index}`)}
					<li class="break-inside-avoid-page border-b border-rule py-2.5 wrap-anywhere text-ink">
						{formatChange(item)}
					</li>
				{/each}
			</ul>
		{/each}

		{#if remainingChanges > 0 && allHref}
			<p class="mt-4">
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- allHref se resuelve en la página llamadora -->
				<a class="link" href={allHref}>
					{m.report_history_more_changes({
						count: remainingChanges,
						countText: formatCount(remainingChanges)
					})}
				</a>
			</p>
		{/if}
	{/if}
</section>
