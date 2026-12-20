<script lang="ts">
	import { resolve } from '$app/paths';
	import ProgressBar from '#lib/components/report/ProgressBar.svelte';
	import { formatCount, formatShortDate, formatWhen } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { Notice } from '#lib/server/admin/attention.js';
	import type { ProjectFacts } from '#lib/server/admin/facts.js';
	import { noticeHref, noticeTitle } from './notice-text.js';

	interface Props {
		project: ProjectFacts;
		now: Date;
		notices?: readonly Notice[];
		finished?: boolean;
	}

	let { project, now, notices = [], finished = false }: Props = $props();

	const projectHref = $derived(resolve('/admin/proyectos/[slug]', { slug: project.slug }));
	const primaryNotice = $derived(notices[0] ?? null);
	const extraNotices = $derived(notices.length > 1 ? notices.length - 1 : 0);

	const whenText = $derived.by(() => {
		if (finished) {
			return project.closedAt
				? m.admin_home_finished_on({ date: formatShortDate(project.closedAt, now) })
				: m.admin_home_finished_label();
		}
		return project.lastUpdatedAt ? formatWhen(project.lastUpdatedAt, now) : m.admin_when_never();
	});

	const peopleText = $derived(
		m.admin_home_people_access({
			count: project.people.total,
			countText: formatCount(project.people.total)
		})
	);
</script>

<div
	class="grid grid-cols-1 gap-2 border-t border-rule px-[22px] py-4 first:border-t-0 hover:bg-band md:grid-cols-[1.3fr_1fr_130px_1.4fr] md:items-center md:gap-6"
>
	<div class="min-w-0">
		<a href={projectHref} class="font-semibold wrap-anywhere text-ink no-underline hover:underline">
			{project.name}
		</a>
		<span class="block text-sm wrap-anywhere text-muted">{project.clientName}</span>
	</div>

	<div>
		{#if project.progress !== null && project.progress.percent !== null}
			<div class="flex items-center gap-3">
				<div class="min-w-[60px] flex-1">
					<ProgressBar
						percent={project.progress.percent}
						complete={project.progress.percent === 100}
					/>
				</div>
				<span class="text-sm text-ink">{project.progress.percent}%</span>
			</div>
		{:else if project.progress !== null}
			<span class="text-sm text-muted">{m.admin_home_no_tasks_yet()}</span>
		{:else}
			<span class="text-sm text-muted">{m.admin_home_no_progress_yet()}</span>
		{/if}
	</div>

	<div class="text-sm text-ink">{whenText}</div>

	<div>
		{#if primaryNotice}
			<!-- eslint-disable svelte/no-navigation-without-resolve -- noticeHref parte de projectHref ya resuelto -->
			<a
				href={noticeHref(projectHref, primaryNotice.kind)}
				class="inline-block rounded-md bg-notice px-3 py-2 font-semibold text-ink no-underline hover:underline"
			>
				{noticeTitle(primaryNotice.kind)}
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{#if extraNotices > 0}
				<small class="mt-0.5 block text-[0.8125rem] text-muted">
					{m.admin_home_more_notices({
						count: extraNotices,
						countText: formatCount(extraNotices)
					})}
				</small>
			{/if}
		{:else}
			<span class="text-sm text-ink">{peopleText}</span>
		{/if}
	</div>
</div>
