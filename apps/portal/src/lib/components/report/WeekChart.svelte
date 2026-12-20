<script lang="ts">
	import { BRAND_COLORS } from '#lib/brand/colors.js';
	import { formatAxisDate, formatShortCalendarDate } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { HistoryWeekPoint } from '#lib/server/report.js';

	interface Props {
		weeks: HistoryWeekPoint[];
		now: Date;
	}

	let { weeks, now }: Props = $props();

	interface ChartSpec {
		width: number;
		height: number;
		x0: number;
		x1: number;
		yTop: number;
		yBottom: number;
		yLabel: number;
		maxTicks: number;
	}

	const DESKTOP_SPEC: ChartSpec = {
		width: 1024,
		height: 220,
		x0: 40,
		x1: 1004,
		yTop: 16,
		yBottom: 192,
		yLabel: 216,
		maxTicks: 7
	};

	const MOBILE_SPEC: ChartSpec = {
		width: 324,
		height: 210,
		x0: 40,
		x1: 310,
		yTop: 16,
		yBottom: 182,
		yLabel: 206,
		maxTicks: 4
	};

	interface PlottedPoint {
		x: number;
		y: number;
		dropNumber: number | null;
	}

	interface TickLabel {
		x: number;
		text: string;
		anchor: 'start' | 'middle' | 'end';
	}

	interface ChartGeometry {
		spec: ChartSpec;
		yMid: number;
		segments: string[];
		isolatedDots: PlottedPoint[];
		drops: PlottedPoint[];
		ticks: TickLabel[];
	}

	function round1(value: number): number {
		return Math.round(value * 10) / 10;
	}

	/** Una de cada N semanas, contando desde la última: así las etiquetas quedan parejas. */
	function tickIndices(count: number, maxTicks: number): number[] {
		const step = Math.max(1, Math.ceil(count / maxTicks));
		const out: number[] = [];
		for (let index = count - 1; index >= 0; index -= step) out.unshift(index);
		return out;
	}

	function buildGeometry(items: readonly HistoryWeekPoint[], spec: ChartSpec): ChartGeometry {
		const n = items.length;
		const xFor = (index: number) =>
			n <= 1 ? spec.x0 : round1(spec.x0 + ((spec.x1 - spec.x0) * index) / (n - 1));
		const yFor = (percent: number) =>
			round1(spec.yBottom - ((spec.yBottom - spec.yTop) * percent) / 100);

		const segments: string[] = [];
		const isolatedDots: PlottedPoint[] = [];
		const drops: PlottedPoint[] = [];

		let currentRun: PlottedPoint[] = [];
		const flushRun = () => {
			if (currentRun.length >= 2) {
				segments.push(currentRun.map((p) => `${p.x},${p.y}`).join(' '));
			} else if (currentRun.length === 1) {
				const solo = currentRun[0];
				if (solo.dropNumber === null) isolatedDots.push(solo);
			}
			currentRun = [];
		};

		for (let i = 0; i < n; i += 1) {
			const point = items[i];
			if (point.percent === null) {
				flushRun();
				continue;
			}
			const plotted: PlottedPoint = {
				x: xFor(i),
				y: yFor(point.percent),
				dropNumber: point.dropNumber
			};
			currentRun.push(plotted);
			if (plotted.dropNumber !== null) {
				drops.push(plotted);
			}
		}
		flushRun();

		const indices = tickIndices(n, spec.maxTicks);
		const ticks: TickLabel[] = indices.map((idx) => ({
			x: xFor(idx),
			text: formatAxisDate(items[idx].week),
			anchor: idx === 0 ? 'start' : idx === n - 1 ? 'end' : 'middle'
		}));

		return {
			spec,
			yMid: round1((spec.yTop + spec.yBottom) / 2),
			segments,
			isolatedDots,
			drops,
			ticks
		};
	}

	const desktop = $derived(buildGeometry(weeks, DESKTOP_SPEC));
	const mobile = $derived(buildGeometry(weeks, MOBILE_SPEC));

	const ariaLabel = $derived.by(() => {
		const first = weeks[0];
		const last = weeks.at(-1);
		if (!first || !last) return m.report_history_chart_heading();
		const from = formatShortCalendarDate(first.week, now);
		const to = formatShortCalendarDate(last.week, now);
		if (first.percent !== null && last.percent !== null) {
			return m.report_history_chart_aria({
				from,
				to,
				start: String(first.percent),
				end: String(last.percent)
			});
		}
		return m.report_history_chart_aria_plain({ from, to });
	});
</script>

{#snippet chartSvg(geo: ChartGeometry)}
	<svg
		viewBox={`0 0 ${geo.spec.width} ${geo.spec.height}`}
		role="img"
		aria-label={ariaLabel}
		font-size="13"
		fill={BRAND_COLORS.muted}
		class="mt-1.5 block h-auto w-full"
	>
		<path d={`M${geo.spec.x0} ${geo.spec.yBottom}H${geo.spec.x1}`} stroke={BRAND_COLORS.rule} />
		<text x="34" y={geo.spec.yBottom + 4} text-anchor="end">0%</text>

		<path d={`M${geo.spec.x0} ${geo.yMid}H${geo.spec.x1}`} stroke={BRAND_COLORS.rule} />
		<text x="34" y={geo.yMid + 4} text-anchor="end">50%</text>

		<path d={`M${geo.spec.x0} ${geo.spec.yTop}H${geo.spec.x1}`} stroke={BRAND_COLORS.rule} />
		<text x="34" y={geo.spec.yTop + 4} text-anchor="end">100%</text>

		{#each geo.ticks as tick, index (index)}
			<text x={tick.x} y={geo.spec.yLabel} text-anchor={tick.anchor}>{tick.text}</text>
		{/each}

		{#each geo.segments as points, index (index)}
			<polyline
				{points}
				fill="none"
				stroke={BRAND_COLORS.accent}
				stroke-width="2"
				stroke-linejoin="round"
				stroke-linecap="round"
			/>
		{/each}

		{#each geo.isolatedDots as dot, index (index)}
			<circle cx={dot.x} cy={dot.y} r="3.5" fill={BRAND_COLORS.accent} />
		{/each}

		{#each geo.drops as drop (drop.dropNumber)}
			<circle
				cx={drop.x}
				cy={drop.y}
				r="10"
				fill={BRAND_COLORS.paper}
				stroke={BRAND_COLORS.ink}
				stroke-width="1.5"
			/>
			<text
				x={drop.x}
				y={drop.y + 4.5}
				text-anchor="middle"
				font-weight="600"
				fill={BRAND_COLORS.ink}
			>
				{drop.dropNumber}
			</text>
		{/each}
	</svg>
{/snippet}

<!-- Dos tamaños (research R8): CSS oculta uno (`display: none` lo saca también de lectores de pantalla). -->
<div class="hidden md:block print:block">
	{@render chartSvg(desktop)}
</div>
<div class="block md:hidden print:hidden">
	{@render chartSvg(mobile)}
</div>
