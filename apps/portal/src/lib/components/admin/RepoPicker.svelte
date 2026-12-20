<script lang="ts">
	import { formatCount } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { AdminActionResult } from '#lib/server/admin/page.js';
	import Disclosure from './Disclosure.svelte';
	import FieldError from './FieldError.svelte';
	import { orderAvailableRepos, repoShortName, type RepoOption } from './github-text.js';

	interface Props {
		available: readonly RepoOption[];
		installUrl: string;
		projectName: string;
		clientName: string;
		result: AdminActionResult | null | undefined;
		submitLabel?: string;
		/** En Paso 2 el aviso vacío va como `<h3>` dentro de la tarjeta del paso; en Repositorio puede ir como `<h2>`. */
		emptyHeadingLevel?: 'h2' | 'h3';
	}

	let {
		available,
		installUrl,
		projectName,
		clientName,
		result,
		submitLabel = m.admin_github_connect(),
		emptyHeadingLevel = 'h3'
	}: Props = $props();

	const ordered = $derived(orderAvailableRepos(available, projectName, clientName));
	const failure = $derived(
		result && 'ok' in result && !result.ok && result.action === 'conectarRepo' ? result : null
	);
	const repoError = $derived(failure?.errors?.repoId);
	const selectedId = $derived(failure?.values?.repoId ?? '');
	const overflowHasSelected = $derived(
		selectedId !== '' && ordered.overflow.some((repo) => String(repo.id) === selectedId)
	);
	const moreSummary = $derived(
		m.admin_repo_picker_more({
			count: ordered.overflow.length,
			countText: formatCount(ordered.overflow.length)
		})
	);
</script>

{#snippet accessSteps()}
	<ol class="list-decimal space-y-2.5 pl-5 text-ink">
		<li>
			{m.admin_repo_empty_step_1_before()}
			<!-- eslint-disable svelte/no-navigation-without-resolve -- enlace externo a GitHub -->
			<a href={installUrl} target="_blank" rel="noopener noreferrer" class="link">
				{m.admin_repo_empty_step_1_link()}
			</a>{m.admin_repo_empty_step_1_after()}
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</li>
		<li>{m.admin_repo_empty_step_2()}</li>
	</ol>
	<form method="POST" action="?/actualizarRepos" class="mt-4">
		<button type="submit" class="button-secondary px-4 text-[0.9375rem]">
			{m.admin_github_refresh()}
		</button>
	</form>
{/snippet}

{#if available.length === 0}
	{#if emptyHeadingLevel === 'h2'}
		<h2 class="text-xl leading-[1.08] font-medium tracking-[-0.03em] text-ink">
			{m.admin_repo_empty_heading()}
		</h2>
	{:else}
		<h3 class="text-lg font-semibold text-ink">{m.admin_repo_empty_heading()}</h3>
	{/if}
	<p class="mt-1.5 mb-3.5 text-ink">{m.admin_repo_empty_body()}</p>
	{@render accessSteps()}
{:else}
	<form method="POST" action="?/conectarRepo">
		<fieldset aria-describedby={repoError ? 'repo-picker-error' : undefined} class="border-0 p-0">
			<legend class="mb-1.5 block font-semibold text-ink">{m.admin_repo_picker_legend()}</legend>
			{#each ordered.visible as repo, index (repo.id)}
				<label
					class="flex cursor-pointer items-center gap-3.5 border-t border-rule px-1 py-3.5 font-normal text-ink first-of-type:border-t-0"
				>
					<input
						type="radio"
						name="repoId"
						value={String(repo.id)}
						required={index === 0}
						checked={selectedId === String(repo.id)}
						class="h-5 w-5 flex-none accent-accent"
					/>
					<span class="min-w-0 wrap-anywhere">
						<strong class="font-semibold">{repoShortName(repo.fullName)}</strong>
						<span class="text-muted">{repo.account}</span>
					</span>
				</label>
			{/each}

			{#if ordered.overflow.length > 0}
				<div class="mt-2">
					<Disclosure summary={moreSummary} open={overflowHasSelected}>
						{#each ordered.overflow as repo (repo.id)}
							<label
								class="flex cursor-pointer items-center gap-3.5 border-t border-rule px-1 py-3.5 font-normal text-ink first-of-type:border-t-0"
							>
								<input
									type="radio"
									name="repoId"
									value={String(repo.id)}
									checked={selectedId === String(repo.id)}
									class="h-5 w-5 flex-none accent-accent"
								/>
								<span class="min-w-0 wrap-anywhere">
									<strong class="font-semibold">{repoShortName(repo.fullName)}</strong>
									<span class="text-muted">{repo.account}</span>
								</span>
							</label>
						{/each}
					</Disclosure>
				</div>
			{/if}
		</fieldset>

		<FieldError id="repo-picker-error" message={repoError} />

		<div class="mt-5 flex flex-wrap items-center gap-x-4.5 gap-y-3">
			<button type="submit" class="button">{submitLabel}</button>
		</div>
	</form>

	<div class="mt-3.5">
		<Disclosure summary={m.admin_repo_not_listed_summary()}>
			{@render accessSteps()}
		</Disclosure>
	</div>
{/if}
