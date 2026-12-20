<script lang="ts">
	import { formatShortDate } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { MemberRecord } from '#lib/server/admin/members.js';

	interface Props {
		members: readonly MemberRecord[];
		now: Date;
	}

	let { members, now }: Props = $props();
</script>

<section class="rounded-lg border-2 border-ink bg-paper px-4.5 py-5 sm:px-6 sm:py-5.5">
	<h2 class="mb-3 text-xl leading-[1.08] font-medium tracking-[-0.03em] text-ink">
		{m.admin_people_heading()}
	</h2>

	{#if members.length === 0}
		<p class="text-muted">{m.admin_members_empty()}</p>
	{:else}
		<ul class="divide-y divide-rule">
			{#each members as member (member.email)}
				<li
					class="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 py-3.5 first:pt-0 last:pb-0"
				>
					<div class="min-w-0 wrap-anywhere">
						<span class="font-semibold text-ink">{member.email}</span>
						{#if member.isAdmin}
							<span
								class="ml-1.5 inline-block rounded-full border border-ink px-2.5 py-0.5 text-[0.8125rem] whitespace-nowrap text-ink"
							>
								{m.admin_people_badge_admin()}
							</span>
						{/if}
						<p class="mt-0.5 text-sm text-muted">
							{#if member.verified}
								{m.admin_people_status_entered({ date: formatShortDate(member.addedAt, now) })}
							{:else}
								{m.admin_people_status_pending({ date: formatShortDate(member.addedAt, now) })}
							{/if}
						</p>
					</div>

					<div class="flex flex-wrap items-center gap-2.5">
						{#if !member.verified}
							<form method="POST" action="?/reenviarInvitacion">
								<input type="hidden" name="email" value={member.email} />
								<button type="submit" class="button-secondary px-4 text-[0.9375rem]">
									{m.admin_invite_resend_button()}<span class="sr-only">
										{` ${m.admin_sr_person({ email: member.email })}`}
									</span>
								</button>
							</form>
						{/if}
						<form method="POST" action="?/quitarMiembro">
							<input type="hidden" name="email" value={member.email} />
							<button type="submit" class="button-danger px-4 text-[0.9375rem]">
								{m.admin_member_remove()}<span class="sr-only">
									{` ${m.admin_sr_person({ email: member.email })}`}
								</span>
							</button>
						</form>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</section>
