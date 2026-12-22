<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import TopBar from '#lib/components/TopBar.svelte';
	import ProgressBar from '#lib/components/report/ProgressBar.svelte';
	import { formatCount, formatDate, formatShortDate, formatTime } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { BrandView } from '#lib/server/brand.js';
	import type { ReportHeader } from '#lib/server/report.js';

	export type ReportTab = 'summary' | 'stages' | 'history';

	interface Props {
		brand: BrandView;
		header: ReportHeader;
		activeTab?: ReportTab;
		isAdmin?: boolean;
		now: Date;
		/** En la página de impresión: sin pestañas ni encabezado fijo. */
		printMode?: boolean;
		children?: Snippet;
	}

	let {
		brand,
		header,
		activeTab = 'summary',
		isAdmin = false,
		now,
		printMode = false,
		children
	}: Props = $props();

	const slug = $derived(header.project.slug);

	const subtitle = $derived.by(() => {
		const client = header.project.clientName;
		if (header.project.status === 'finished') {
			return header.project.closedAt
				? m.report_header_finished({ client, date: formatDate(header.project.closedAt) })
				: m.report_header_finished_nodate({ client });
		}
		if (header.kind === 'ready' && header.lastUpdatedAt) {
			return m.report_header_updated({
				client,
				date: formatShortDate(header.lastUpdatedAt, now),
				time: formatTime(header.lastUpdatedAt)
			});
		}
		return client;
	});

	const countLine = $derived.by(() => {
		if (header.kind !== 'ready' || header.progress.percent === null) return null;
		const done = formatCount(header.progress.done);
		const total = formatCount(header.progress.total);
		if (header.progress.pendingSpecs > 0) {
			return m.report_tasks_count_with_pending({
				done,
				total,
				totalCount: header.progress.total,
				pending: header.progress.pendingSpecs,
				pendingText: formatCount(header.progress.pendingSpecs)
			});
		}
		return m.report_tasks_count({ done, total, totalCount: header.progress.total });
	});

	const printHref = $derived(
		header.kind === 'ready' && !printMode ? `${resolve('/p/[slug]', { slug })}/imprimir` : undefined
	);

	const tabs = $derived([
		{ id: 'summary' as const, label: m.report_tab_summary(), href: resolve('/p/[slug]', { slug }) },
		{
			id: 'stages' as const,
			label: m.report_tab_stages(),
			href: `${resolve('/p/[slug]', { slug })}/etapas`
		},
		{
			id: 'history' as const,
			label: m.report_tab_history(),
			href: `${resolve('/p/[slug]', { slug })}/historial`
		}
	]);
</script>

<TopBar
	{brand}
	showSessionNav
	showProjectsLink={header.project.projectCount > 1}
	{isAdmin}
	{printHref}
/>

<div class={`${printMode ? '' : 'report-header-sticky '}border-b-2 border-ink bg-paper`}>
	<div
		class="mx-auto grid max-w-[1080px] grid-cols-1 items-center gap-2 px-4.5 pt-2.5 pb-1 sm:px-7 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] md:gap-8 md:pt-4.5 md:pb-3"
	>
		<div class="min-w-0">
			<h1
				class="line-clamp-2 text-[1.1875rem] leading-[1.08] font-medium tracking-[-0.03em] text-balance wrap-anywhere text-ink md:line-clamp-none md:text-[1.625rem]"
			>
				{header.project.name}
			</h1>
			<p class="mt-1 hidden text-sm wrap-anywhere text-muted md:block">{subtitle}</p>
		</div>

		{#if header.kind === 'ready'}
			{#if header.progress.percent !== null && countLine !== null}
				<div class="grid grid-cols-[auto_1fr] items-center gap-x-4.5 gap-y-1">
					<b
						class="row-span-2 text-[1.75rem] leading-none font-semibold tracking-[-0.03em] text-ink md:text-[2.25rem]"
					>
						{header.progress.percent}%
					</b>
					<ProgressBar percent={header.progress.percent} />
					<p class="text-[0.8125rem] text-ink md:text-sm">{countLine}</p>
				</div>
			{:else}
				<p class="text-sm text-muted md:text-right">{m.report_no_tasks()}</p>
			{/if}
		{/if}
	</div>

	{#if header.kind === 'ready' && !printMode}
		<nav
			aria-label={m.report_tabs_label()}
			class="mx-auto flex max-w-[1080px] gap-5.5 px-4.5 sm:gap-7 sm:px-7 print:hidden"
		>
			<!-- eslint-disable svelte/no-navigation-without-resolve -- las rutas se resuelven arriba desde resolve('/p/[slug]') -->
			{#each tabs as tab (tab.id)}
				<a
					href={tab.href}
					aria-current={activeTab === tab.id ? 'page' : undefined}
					class={activeTab === tab.id
						? 'inline-flex min-h-11 items-center pt-2 pb-2.5 font-semibold text-ink no-underline shadow-[inset_0_-4px_0_0_var(--color-progress)]'
						: 'inline-flex min-h-11 items-center pt-2 pb-2.5 text-ink no-underline hover:underline'}
				>
					{tab.label}
				</a>
			{/each}
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</nav>
	{/if}
</div>

<main class="mx-auto max-w-[1080px] px-4.5 pt-2 pb-10 sm:px-7">
	{#if header.kind === 'ready'}
		<p class="mt-2 mb-1 text-sm wrap-anywhere text-muted md:hidden">{subtitle}</p>
		{#if children}
			{@render children()}
		{/if}
		<p class="mt-7 text-sm text-muted">{m.report_percent_note()}</p>
	{:else}
		<p class="mt-2 text-sm wrap-anywhere text-muted md:hidden">{subtitle}</p>
		<section class="mt-6 border-t border-ink pt-5">
			<h2 class="text-[1.1875rem] font-semibold tracking-[-0.01em] text-ink">
				{m.report_empty_title()}
			</h2>
			<p class="mt-2 text-ink">{m.report_empty_body()}</p>
		</section>
	{/if}
</main>
