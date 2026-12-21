<script lang="ts">
	import { resolve } from '$app/paths';
	import TopBar from '#lib/components/TopBar.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const pageTitle = $derived(form?.done ? m.unsubscribe_done_title() : m.unsubscribe_page_title());
</script>

<svelte:head>
	<title>{m.page_title({ page: pageTitle, portal: data.brand.name })}</title>
</svelte:head>

<div class="min-h-screen bg-ground text-ink">
	<TopBar brand={data.brand} />

	<main class="mx-auto max-w-[1080px] px-4.5 py-14 sm:px-7">
		{#if form?.done}
			<div
				class="mx-auto max-w-[600px] rounded-lg border-2 border-ink bg-paper px-4.5 py-5 sm:px-6 sm:py-5.5"
				role="status"
			>
				<h1 class="mb-3.5 text-[2rem] leading-[1.12] font-medium tracking-[-0.03em] text-ink">
					{m.unsubscribe_done_title()}
				</h1>
				<p class="text-ink">
					{form.done === 'all'
						? m.unsubscribe_done_all()
						: m.unsubscribe_done_project({ project: form.projectName })}
				</p>
				<p class="mt-3 text-muted">{m.unsubscribe_done_hint()}</p>
				<p class="mt-5">
					<a href={resolve('/correos')} class="link inline-flex min-h-11 items-center">
						{m.unsubscribe_done_link()}
					</a>
				</p>
			</div>
		{:else}
			<div
				class="mx-auto max-w-[600px] rounded-lg border-2 border-ink bg-paper px-4.5 py-5 sm:px-6 sm:py-5.5"
			>
				<h1 class="mb-3.5 text-[2rem] leading-[1.12] font-medium tracking-[-0.03em] text-ink">
					{m.unsubscribe_heading({ project: data.projectName })}
				</h1>
				<p class="text-ink">{m.unsubscribe_body({ portal: data.brand.name })}</p>
				<form method="POST" action="?/proyecto" class="mt-5.5 grid justify-items-start gap-3">
					<button type="submit" class="button">{m.unsubscribe_submit_project()}</button>
					<button type="submit" formaction="?/todos" class="button-secondary">
						{m.unsubscribe_submit_all()}
					</button>
				</form>
			</div>
		{/if}
	</main>
</div>
