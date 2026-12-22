<script lang="ts">
	import { resolve } from '$app/paths';
	import TopBar from '#lib/components/TopBar.svelte';
	import ProgressBar from '#lib/components/report/ProgressBar.svelte';
	import { formatCount } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const title = $derived(data.projects.length > 0 ? m.home_title() : m.home_empty_title());
</script>

<svelte:head>
	<title>{m.page_title({ page: title, portal: data.brand.name })}</title>
</svelte:head>

<TopBar brand={data.brand} showSessionNav isAdmin={data.isAdmin} />

<main class="mx-auto max-w-[1080px] px-4.5 py-10 sm:px-7">
	<h1 class="text-[1.875rem] leading-[1.08] font-medium tracking-[-0.03em] text-balance text-ink">
		{title}
	</h1>

	{#if data.projects.length > 0}
		<ul class="mt-6 list-none border-t border-ink p-0">
			{#each data.projects as project (project.slug)}
				<li class="border-b border-rule">
					<a
						href={resolve('/p/[slug]', { slug: project.slug })}
						class="grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-1 py-3.5 text-ink no-underline md:grid-cols-[minmax(0,1fr)_200px_160px_56px]"
					>
						<span class="min-w-0">
							<strong
								class="block font-semibold wrap-anywhere text-accent underline underline-offset-2"
							>
								{project.name}
							</strong>
							<small class="block text-sm wrap-anywhere text-muted">{project.clientName}</small>
						</span>

						{#if project.progress && project.progress.percent !== null}
							<span class="row-start-2 md:row-start-auto">
								<ProgressBar percent={project.progress.percent} />
							</span>
							<span
								class="col-start-2 row-start-2 text-right text-sm text-ink md:col-start-auto md:row-start-auto md:text-left"
							>
								{m.report_tasks_count({
									done: formatCount(project.progress.done),
									total: formatCount(project.progress.total),
									totalCount: project.progress.total
								})}
								{#if project.progress.pendingSpecs > 0}
									<small class="block text-sm text-muted">
										{m.report_home_pending_parts({
											count: project.progress.pendingSpecs,
											countText: formatCount(project.progress.pendingSpecs)
										})}
									</small>
								{/if}
							</span>
							<span
								class="col-start-2 row-start-1 text-right font-semibold text-ink md:col-start-auto md:row-start-auto"
							>
								{project.progress.percent}%
							</span>
						{:else}
							<span class="col-span-full text-sm text-muted md:col-span-3">
								{project.progress ? m.report_no_tasks() : m.report_empty_title()}
							</span>
						{/if}
					</a>
				</li>
			{/each}
		</ul>
		<p class="mt-5 text-sm text-muted">{m.report_home_note()}</p>
	{:else}
		<p class="mt-2.5 max-w-[26rem] text-ink">{m.home_empty_body()}</p>
	{/if}
</main>
