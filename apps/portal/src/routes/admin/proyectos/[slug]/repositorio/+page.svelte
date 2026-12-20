<script lang="ts">
	import { resolve } from '$app/paths';
	import ActionMessage from '#lib/components/admin/ActionMessage.svelte';
	import Disclosure from '#lib/components/admin/Disclosure.svelte';
	import ProjectPage from '#lib/components/admin/ProjectPage.svelte';
	import RepoPicker from '#lib/components/admin/RepoPicker.svelte';
	import RepoStatus from '#lib/components/admin/RepoStatus.svelte';
	import SendKeys from '#lib/components/admin/SendKeys.svelte';
	import { formatCount } from '#lib/format.js';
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
					cancelHref: resolve('/admin/proyectos/[slug]/repositorio', { slug: data.project.slug })
				}
			: null
	);
	const reveal = $derived(form && 'ok' in form && form.ok ? (form.reveal ?? null) : null);
	const hasActiveKeys = $derived(data.tokens.some((token) => token.revokedAt === null));
	const isKeyAction = $derived(
		Boolean(
			form && 'ok' in form && (form.action === 'generarToken' || form.action === 'revocarToken')
		)
	);
	const keysOpen = $derived(hasActiveKeys || reveal !== null || isKeyAction);

	const repoActionBanner = $derived(
		Boolean(
			form &&
			'ok' in form &&
			['conectarRepo', 'actualizarRepos', 'releerRepo', 'desconectarRepo'].includes(form.action)
		)
	);
</script>

<ProjectPage brand={data.brand} project={data.project} tab="repo" {hasError} {confirm}>
	{#if repoActionBanner}
		<div class="mt-6">
			<ActionMessage result={form} action="conectarRepo" />
			<ActionMessage result={form} action="actualizarRepos" />
			<ActionMessage result={form} action="releerRepo" />
			<ActionMessage result={form} action="desconectarRepo" />
		</div>
	{/if}

	<div class="mt-7 grid max-w-[720px] grid-cols-1 gap-6">
		{#if data.github}
			{#if data.github.connection && data.github.activeTokens > 0}
				<div role="status" class="rounded-lg bg-notice px-5.5 py-4 text-ink">
					{m.admin_keys_two_paths({
						count: data.github.activeTokens,
						countText: formatCount(data.github.activeTokens)
					})}
				</div>
			{/if}

			<section class="rounded-lg border-2 border-ink bg-paper px-4.5 py-5 sm:px-6 sm:py-5.5">
				{#if data.github.connection}
					<RepoStatus
						connection={data.github.connection}
						projectSlug={data.project.slug}
						now={data.now}
						hasProgress={data.hasProgress}
					/>
				{:else}
					<h2 class="mb-1.5 text-xl leading-[1.08] font-medium tracking-[-0.03em] text-ink">
						{m.admin_repo_connect_heading()}
					</h2>
					<p class="mb-3.5 text-muted">{m.admin_repo_connect_subtitle()}</p>
					<RepoPicker
						available={data.github.available}
						installUrl={data.github.installUrl}
						projectName={data.project.name}
						clientName={data.project.clientName}
						result={form}
					/>
				{/if}
			</section>

			<Disclosure summary={m.admin_keys_disclosure_summary()} open={keysOpen}>
				<SendKeys
					tokens={data.tokens}
					projectName={data.project.name}
					projectSlug={data.project.slug}
					now={data.now}
					{reveal}
					result={form}
				/>
			</Disclosure>
		{:else}
			<SendKeys
				tokens={data.tokens}
				projectName={data.project.name}
				projectSlug={data.project.slug}
				now={data.now}
				{reveal}
				result={form}
			/>
		{/if}
	</div>
</ProjectPage>
