<script lang="ts">
	import { resolve } from '$app/paths';
	import AdminPage from '#lib/components/admin/AdminPage.svelte';
	import ProjectRow from '#lib/components/admin/ProjectRow.svelte';
	import { formatCount } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageData } from './$types.js';

	let { data }: { data: PageData } = $props();

	const hasAnyProject = $derived(
		data.attention.length > 0 || data.upToDate.length > 0 || data.finishedCount > 0
	);
	const finishedToggleHref = $derived(
		data.showFinished ? resolve('/admin') : `${resolve('/admin')}?terminados=1`
	);
	const finishedToggleLabel = $derived(
		data.showFinished
			? m.admin_home_hide_finished()
			: m.admin_home_show_finished({
					count: data.finishedCount,
					countText: formatCount(data.finishedCount)
				})
	);
</script>

<AdminPage
	brand={data.brand}
	section="projects"
	title={m.admin_nav_projects()}
	pageTitle={m.admin_home_page_title()}
>
	{#snippet actions()}
		{#if hasAnyProject}
			<a href={resolve('/admin/nuevo')} class="button">{m.admin_new_project_heading()}</a>
		{/if}
	{/snippet}

	{#if !hasAnyProject}
		<section class="max-w-[620px] rounded-lg border-2 border-ink bg-paper p-5 sm:p-6">
			<h2 class="mb-3 text-xl leading-[1.08] font-medium tracking-[-0.03em] text-ink">
				{m.admin_home_empty_heading()}
			</h2>
			<p class="text-ink">{m.admin_home_empty_body()}</p>
			<p class="mt-5">
				<a href={resolve('/admin/nuevo')} class="button">{m.admin_new_project_heading()}</a>
			</p>
		</section>
		<p class="mt-6 text-sm">
			<a href={resolve('/admin/clientes')} class="link">{m.admin_clients_title()}</a>
		</p>
	{:else}
		{#if data.attention.length > 0}
			<h2 class="pb-3 text-[1.35rem] leading-[1.08] font-medium tracking-[-0.03em] text-ink">
				{m.admin_home_attention_heading()}
			</h2>
			<div class="overflow-hidden rounded-lg border-2 border-ink bg-paper">
				{#each data.attention as item (item.facts.id)}
					<ProjectRow project={item.facts} notices={item.notices} now={data.now} />
				{/each}
			</div>
		{:else}
			<p class="rounded-lg bg-done-soft px-5.5 py-4 text-ink">
				{m.admin_home_all_clear()}
			</p>
		{/if}

		{#if data.upToDate.length > 0}
			<h2 class="pt-8 pb-3 text-[1.35rem] leading-[1.08] font-medium tracking-[-0.03em] text-ink">
				{m.admin_home_uptodate_heading()}
			</h2>
			<div class="overflow-hidden rounded-lg border-2 border-ink bg-paper">
				{#each data.upToDate as project (project.id)}
					<ProjectRow {project} now={data.now} />
				{/each}
			</div>
		{/if}

		{#if data.showFinished}
			<h2 class="pt-8 pb-3 text-[1.35rem] leading-[1.08] font-medium tracking-[-0.03em] text-ink">
				{m.admin_home_finished_heading()}
			</h2>
			{#if data.finished.length > 0}
				<div class="overflow-hidden rounded-lg border-2 border-ink bg-paper">
					{#each data.finished as project (project.id)}
						<ProjectRow {project} now={data.now} finished />
					{/each}
				</div>
			{:else}
				<p class="text-sm text-muted">{m.admin_home_finished_empty()}</p>
			{/if}
		{/if}

		<div class="mt-8 mb-4 flex flex-wrap items-center gap-x-7 gap-y-3 text-sm">
			{#if data.finishedCount > 0}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- parte de resolve('/admin') con query opcional -->
				<a href={finishedToggleHref} class="link">{finishedToggleLabel}</a>
			{/if}
			<a href={resolve('/admin/clientes')} class="link">{m.admin_clients_title()}</a>
		</div>
	{/if}
</AdminPage>
