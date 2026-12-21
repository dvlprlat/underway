<script lang="ts">
	import TopBar from '#lib/components/TopBar.svelte';
	import { formatShortDate } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<svelte:head>
	<title>{m.page_title({ page: m.prefs_title(), portal: data.brand.name })}</title>
</svelte:head>

<div class="min-h-screen bg-ground text-ink">
	<TopBar
		brand={data.brand}
		showSessionNav
		showProjectsLink
		isAdmin={Boolean(data.isAdmin)}
		emailsCurrent
	/>

	<main class="mx-auto max-w-[1080px] px-4.5 pt-10 pb-12 sm:px-7">
		<div class="mb-6">
			<h1
				class="text-[2rem] leading-[1.08] font-medium tracking-[-0.03em] text-balance wrap-anywhere text-ink sm:text-[2.4rem]"
			>
				{m.prefs_title()}
			</h1>
		</div>

		<p class="max-w-[640px] text-ink">{m.prefs_intro()}</p>

		{#if form?.changed}
			<div class="mt-6 max-w-[720px] rounded-lg bg-done-soft px-5.5 py-4 text-ink" role="status">
				{#if form.changed === 'left'}
					{m.prefs_status_left({ project: form.projectName })}
				{:else if form.changed === 'resumed'}
					{m.prefs_status_resumed({ project: form.projectName })}
				{:else}
					{m.prefs_status_resumed_all()}
				{/if}
			</div>
		{/if}

		{#if data.globalOptOutAt}
			<div
				class="mt-6 flex max-w-[720px] flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-lg bg-notice px-5.5 py-4 text-ink"
			>
				<p class="min-w-0 flex-1 basis-24 wrap-anywhere">
					<strong class="font-semibold">{m.prefs_global_title()}</strong>
					{` ${m.prefs_global_since({ date: formatShortDate(data.globalOptOutAt, data.now) })}`}
				</p>
				<form method="POST" action="?/volver-todos" class="shrink-0">
					<button type="submit" class="button px-4 text-[0.9375rem]">
						{m.prefs_enable_all()}
					</button>
				</form>
			</div>
		{/if}

		<div class="mt-7 grid max-w-[720px] gap-6">
			<section class="rounded-lg border-2 border-ink bg-paper px-4.5 py-5 sm:px-6 sm:py-5.5">
				{#if data.projects.length === 0}
					<p class="text-muted">{m.prefs_empty()}</p>
				{:else}
					<ul class="divide-y divide-rule">
						{#each data.projects as project (project.slug)}
							<li
								class="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 py-3.5 first:pt-0 last:pb-0"
							>
								<div class="min-w-0 wrap-anywhere">
									<p class="font-semibold text-ink">
										{project.name}
										<span class="font-normal text-muted">{` · ${project.clientName}`}</span>
									</p>
									<p class="mt-0.5 text-sm text-muted">
										{#if !project.notificationsEnabled}
											{m.prefs_project_disabled()}
										{:else if data.globalOptOutAt}
											{m.prefs_project_not_receiving()}
										{:else if project.optedOutAt}
											{m.prefs_project_not_receiving_since({
												date: formatShortDate(project.optedOutAt, data.now)
											})}
										{:else}
											{m.prefs_project_receiving()}
										{/if}
									</p>
								</div>

								{#if project.notificationsEnabled}
									<div class="flex flex-wrap items-center gap-2.5">
										{#if data.globalOptOutAt || project.optedOutAt}
											<form method="POST" action="?/volver">
												<input type="hidden" name="proyecto" value={project.slug} />
												<button type="submit" class="button px-4 text-[0.9375rem]">
													{m.prefs_enable_project()}<span class="sr-only">
														{` ${m.prefs_sr_project({ project: project.name })}`}
													</span>
												</button>
											</form>
										{:else}
											<form method="POST" action="?/dejar">
												<input type="hidden" name="proyecto" value={project.slug} />
												<button type="submit" class="button-secondary px-4 text-[0.9375rem]">
													{m.prefs_disable_project()}<span class="sr-only">
														{` ${m.prefs_sr_project({ project: project.name })}`}
													</span>
												</button>
											</form>
										{/if}
									</div>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		</div>
	</main>
</div>
