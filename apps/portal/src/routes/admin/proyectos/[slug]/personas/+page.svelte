<script lang="ts">
	import { resolve } from '$app/paths';
	import ActionMessage from '#lib/components/admin/ActionMessage.svelte';
	import InviteForm from '#lib/components/admin/InviteForm.svelte';
	import PeopleList from '#lib/components/admin/PeopleList.svelte';
	import ProjectPage from '#lib/components/admin/ProjectPage.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { AdminActionResult } from '#lib/server/admin/page.js';
	import type { PageData } from './$types';

	let { data, form }: { data: PageData; form: AdminActionResult | null } = $props();

	const hasError = $derived(Boolean(form && 'ok' in form && !form.ok));
	const confirm = $derived(
		form && 'confirm' in form
			? {
					confirmation: form.confirm,
					action: form.action,
					cancelHref: resolve('/admin/proyectos/[slug]/personas', { slug: data.project.slug })
				}
			: null
	);
	const showBanner = $derived(Boolean(form && 'ok' in form));
</script>

<ProjectPage brand={data.brand} project={data.project} tab="people" {hasError} {confirm}>
	{#if showBanner}
		<div class="mt-6">
			<ActionMessage result={form} action="invitar" />
			<ActionMessage result={form} action="reenviarInvitacion" />
			<ActionMessage result={form} action="quitarMiembro" />
		</div>
	{/if}

	<div class="mt-7 grid grid-cols-1 items-start gap-6 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
		<PeopleList members={data.members} now={data.now} />

		<section class="rounded-lg border-2 border-ink bg-paper px-4.5 py-5 sm:px-6 sm:py-5.5">
			<h2 class="mb-3 text-xl leading-[1.08] font-medium tracking-[-0.03em] text-ink">
				{m.admin_people_invite_heading()}
			</h2>
			<InviteForm result={form} help={m.admin_help_invite_email()} />
		</section>
	</div>
</ProjectPage>
