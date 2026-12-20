<script lang="ts">
	import { formatCount, formatShortCalendarDate } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { PendingItemView } from '#lib/server/report.js';

	interface Props {
		items: readonly PendingItemView[];
		now: Date;
		/** En la página de impresión muestra todos sin `<details>`. */
		showAll?: boolean;
	}

	const MAX_VISIBLE = 5;

	let { items, now, showAll = false }: Props = $props();

	const visible = $derived(showAll ? items : items.slice(0, MAX_VISIBLE));
	const overflow = $derived(showAll ? [] : items.slice(MAX_VISIBLE));
</script>

{#if items.length > 0}
	<section>
		<h2 class="mt-10 mb-2.5 text-[1.1875rem] font-semibold tracking-[-0.01em] text-ink">
			{m.report_pending_heading()}
		</h2>
		<ul class="list-none border-t border-ink p-0">
			{#each visible as item, idx (`${item.what}-${item.since}-${idx}`)}
				<li class="break-inside-avoid border-b border-rule py-2.5">
					<span class="block wrap-anywhere text-ink">{item.what}</span>
					<small class="block text-sm text-muted">
						{m.report_pending_since({ date: formatShortCalendarDate(item.since, now) })}
					</small>
				</li>
			{/each}
		</ul>
		{#if overflow.length > 0}
			<details class="mt-1">
				<summary
					class="inline-flex min-h-11 cursor-pointer items-center font-semibold text-accent hover:text-accent-hover"
				>
					{m.report_pending_more({
						count: overflow.length,
						countText: formatCount(overflow.length)
					})}
				</summary>
				<ul class="list-none border-t border-rule p-0">
					{#each overflow as item, idx (`${item.what}-${item.since}-${idx}`)}
						<li class="break-inside-avoid border-b border-rule py-2.5">
							<span class="block wrap-anywhere text-ink">{item.what}</span>
							<small class="block text-sm text-muted">
								{m.report_pending_since({ date: formatShortCalendarDate(item.since, now) })}
							</small>
						</li>
					{/each}
				</ul>
			</details>
		{/if}
	</section>
{/if}
