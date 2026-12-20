<script lang="ts">
	import StatusMark from '#lib/components/report/StatusMark.svelte';
	import { formatCount } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { PartsBreakdown } from '#lib/server/report.js';

	interface Props {
		parts: PartsBreakdown;
	}

	let { parts }: Props = $props();

	const doneLabel = $derived(
		m.report_parts_done({ count: parts.done, countText: formatCount(parts.done) })
	);
	const inProgressLabel = $derived(
		m.report_parts_in_progress({ countText: formatCount(parts.inProgress) })
	);
	const pendingLabel = $derived(m.report_parts_pending({ countText: formatCount(parts.pending) }));
	const ariaLabel = $derived(
		m.report_parts_bar_label({
			done: doneLabel,
			inProgress: inProgressLabel,
			pending: pendingLabel
		})
	);

	const VIEW_WIDTH = 1000;
	const GAP = 6;
	const PAD = 2;

	const segments = $derived.by(() => {
		if (parts.total <= 0) return [];
		const raw = [
			{ kind: 'done' as const, count: parts.done, fillClass: 'fill-done' },
			{ kind: 'in_progress' as const, count: parts.inProgress, fillClass: 'fill-progress' },
			{ kind: 'pending' as const, count: parts.pending, fillClass: 'fill-paper' }
		].filter((s) => s.count > 0);

		const usable = VIEW_WIDTH - PAD * 2 - GAP * (raw.length - 1);
		let cursor = PAD;
		return raw.map((seg) => {
			const width = Number(((seg.count / parts.total) * usable).toFixed(2));
			const x = Number(cursor.toFixed(2));
			cursor += width + GAP;
			return { ...seg, x, width };
		});
	});
</script>

<div>
	{#if segments.length > 0}
		<svg
			viewBox={`0 0 ${VIEW_WIDTH} 24`}
			preserveAspectRatio="none"
			role="img"
			aria-label={ariaLabel}
			class="block h-5.5 w-full"
		>
			{#each segments as seg (seg.kind)}
				<rect
					x={seg.x}
					y="1.5"
					width={seg.width}
					height="21"
					rx="4"
					stroke-width="1.5"
					vector-effect="non-scaling-stroke"
					class={`${seg.fillClass} stroke-ink`}
				/>
			{/each}
		</svg>
	{/if}
	<p class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink">
		<span>
			{m.report_parts_heading({ count: parts.total, countText: formatCount(parts.total) })}
		</span>
		<StatusMark kind="done" label={doneLabel} />
		<StatusMark kind="in_progress" label={inProgressLabel} />
		<StatusMark kind="pending" label={pendingLabel} />
	</p>
</div>
