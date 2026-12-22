<script lang="ts">
	import type { SpecStatus } from '@avances/core';
	import { resolve } from '$app/paths';
	import ActionMessage from '#lib/components/admin/ActionMessage.svelte';
	import InviteForm from '#lib/components/admin/InviteForm.svelte';
	import { noticeCopy, noticeHref } from '#lib/components/admin/notice-text.js';
	import NoticeBanner from '#lib/components/admin/NoticeBanner.svelte';
	import ProjectPage from '#lib/components/admin/ProjectPage.svelte';
	import ProgressBar from '#lib/components/report/ProgressBar.svelte';
	import { calendarDay, calendarDaysSince, formatCount, formatWhen } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { AdminActionResult } from '#lib/server/admin/page.js';
	import type { PageData } from './$types';

	let { data, form }: { data: PageData; form: AdminActionResult | null } = $props();

	const hasError = $derived(Boolean(form && 'ok' in form && !form.ok));
	const showBanner = $derived(Boolean(form && 'ok' in form));
	const baseHref = $derived(resolve('/admin/proyectos/[slug]', { slug: data.project.slug }));
	const hasProgress = $derived(data.overview.kind === 'ready');
	const unverifiedClients = $derived(
		data.members.filter((member) => !member.isAdmin && !member.verified)
	);

	function statusLabel(status: SpecStatus): string {
		switch (status) {
			case 'defining':
				return m.project_spec_status_defining();
			case 'planned':
				return m.project_spec_status_planned();
			case 'in_progress':
				return m.project_spec_status_in_progress();
			case 'done':
				return m.project_spec_status_done();
			case 'not_started':
				return m.project_spec_status_not_started();
		}
	}

	function memberSubline(verified: boolean, addedAt: Date): string {
		if (verified) return m.admin_summary_person_entered();
		const days = calendarDaysSince(calendarDay(addedAt), data.now);
		if (days === 0) return m.admin_summary_person_pending_today();
		return m.admin_summary_person_pending_days({ days, daysText: formatCount(days) });
	}
</script>

<ProjectPage brand={data.brand} project={data.project} tab="summary" {hasError}>
	{#if showBanner}
		<div class="mt-6">
			<ActionMessage result={form} action="invitar" />
			<ActionMessage result={form} action="reenviarInvitacion" />
		</div>
	{/if}

	{#if data.notices.length > 0}
		<div class="mt-6 space-y-2.5">
			{#each data.notices as notice (notice.kind)}
				{@const copy = noticeCopy(notice, {
					hasProgress,
					unverifiedClients: unverifiedClients.length,
					now: data.now
				})}
				{#if notice.kind === 'not_entered' && unverifiedClients.length === 1}
					<NoticeBanner title={copy.title} detail={copy.detail}>
						{#snippet action()}
							<form method="POST" action="?/reenviarInvitacion">
								<input type="hidden" name="email" value={unverifiedClients[0].email} />
								<button type="submit" class="button-secondary">
									{m.admin_invite_resend_button()}
								</button>
							</form>
						{/snippet}
					</NoticeBanner>
				{:else}
					<NoticeBanner
						title={copy.title}
						detail={copy.detail}
						href={noticeHref(baseHref, notice.kind)}
						actionLabel={copy.actionLabel}
					/>
				{/if}
			{/each}
		</div>
	{/if}

	<div class="mt-7 grid grid-cols-1 items-start gap-6 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
		<section class="rounded-lg border-2 border-ink bg-paper px-4.5 py-5 sm:px-6 sm:py-5.5">
			{#if data.overview.kind === 'empty'}
				<h2 class="mb-3 text-xl leading-[1.08] font-medium tracking-[-0.03em] text-ink">
					{m.admin_summary_progress_heading_plain()}
				</h2>
				<p class="text-ink">{m.admin_summary_empty_body()}</p>
				{#if data.notices.some((n) => n.kind === 'no_source' || n.kind === 'no_people')}
					<p class="mt-5">
						<a href={resolve('/admin/nuevo/[slug]', { slug: data.project.slug })} class="button">
							{m.admin_onboarding_continue()}
						</a>
					</p>
				{/if}
			{:else}
				<h2 class="mb-3 text-xl leading-[1.08] font-medium tracking-[-0.03em] text-ink">
					{#if data.overview.progress.percent !== null}
						{m.admin_summary_progress_heading({
							percent: formatCount(data.overview.progress.percent),
							done: formatCount(data.overview.progress.done),
							total: formatCount(data.overview.progress.total),
							totalCount: data.overview.progress.total
						})}
					{:else}
						{m.admin_summary_progress_no_tasks()}
					{/if}
				</h2>

				{#if data.overview.condensed}
					<p class="mb-3 text-sm text-muted">
						{m.admin_summary_condensed_counts({
							inProgress: formatCount(data.overview.counts.inProgress),
							done: formatCount(data.overview.counts.done),
							pending: formatCount(data.overview.counts.pending)
						})}
						<a href={resolve('/p/[slug]/etapas', { slug: data.project.slug })} class="link">
							{m.admin_summary_condensed_link({ total: formatCount(data.overview.totalParts) })}
						</a>
					</p>
				{/if}

				{#if data.overview.parts.length === 0}
					<p class="text-sm text-muted">{m.report_working_empty()}</p>
				{:else}
					<ul class="divide-y divide-rule border-t border-rule">
						{#each data.overview.parts as part (part.id)}
							<li
								class="grid grid-cols-[minmax(0,1fr)_84px] items-center gap-4.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_170px_84px]"
							>
								<span class="min-w-0 wrap-anywhere text-ink">{part.title}</span>
								<div class="hidden sm:block">
									<ProgressBar percent={part.percent ?? 0} complete={part.status === 'done'} />
								</div>
								<span class="text-right text-sm text-ink">
									{#if part.status === 'done' || part.status === 'in_progress'}
										{m.report_working_count({
											done: formatCount(part.done),
											total: formatCount(part.total)
										})}
									{:else}
										{statusLabel(part.status)}
									{/if}
								</span>
							</li>
						{/each}
					</ul>
				{/if}
			{/if}
		</section>

		<div class="grid gap-6">
			<section class="rounded-lg border-2 border-ink bg-paper px-4.5 py-5 sm:px-6 sm:py-5.5">
				<h2 class="mb-3 text-xl leading-[1.08] font-medium tracking-[-0.03em] text-ink">
					{m.admin_summary_repo_heading()}
				</h2>
				{#if data.facts?.connection}
					<p class="font-semibold wrap-anywhere text-ink">{data.facts.connection.repoFullName}</p>
					<p class="mt-1 text-sm text-muted">
						{#if data.facts.connection.status === 'no_access'}
							{m.admin_summary_repo_no_access()}
						{:else if data.facts.connection.error}
							{m.admin_summary_repo_error({
								when: formatWhen(data.facts.connection.error.at, data.now)
							})}
						{:else if data.facts.connection.lastReadAt}
							{m.admin_summary_repo_ok({
								when: formatWhen(data.facts.connection.lastReadAt, data.now)
							})}
						{:else}
							{m.admin_summary_repo_never()}
						{/if}
					</p>
				{:else if data.facts && data.facts.activeKeys.count > 0}
					<p class="font-semibold text-ink">
						{m.admin_summary_repo_keys({
							count: data.facts.activeKeys.count,
							countText: formatCount(data.facts.activeKeys.count)
						})}
					</p>
					<p class="mt-1 text-sm text-muted">{m.admin_summary_repo_keys_note()}</p>
				{:else}
					<p class="text-muted">{m.admin_summary_repo_none()}</p>
				{/if}
			</section>

			<section class="rounded-lg border-2 border-ink bg-paper px-4.5 py-5 sm:px-6 sm:py-5.5">
				<h2 class="mb-3 text-xl leading-[1.08] font-medium tracking-[-0.03em] text-ink">
					{m.admin_summary_people_heading()}
				</h2>
				{#if data.members.length === 0}
					<p class="text-muted">{m.admin_summary_people_empty()}</p>
				{:else}
					<ul class="space-y-3">
						{#each data.members as member (member.email)}
							<li class="min-w-0 wrap-anywhere">
								<p class="text-ink">{member.email}</p>
								<p class="text-sm text-muted">{memberSubline(member.verified, member.addedAt)}</p>
							</li>
						{/each}
					</ul>
				{/if}

				<div class="mt-4.5">
					<InviteForm
						result={form}
						idPrefix="summary-invite"
						label={data.members.length > 0
							? m.admin_summary_invite_more()
							: m.admin_invite_email_label()}
					/>
				</div>
			</section>
		</div>
	</div>
</ProjectPage>
