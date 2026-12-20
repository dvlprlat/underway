<script lang="ts">
	import { formatWhen } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { GithubSectionError } from '#lib/server/github/section.js';
	import Disclosure from './Disclosure.svelte';
	import { exampleAvancesYaml, githubErrorList, githubErrorText } from './github-text.js';

	interface Props {
		/** `at: null` cuando no hay una fecha que sea de este error. */
		error: Omit<GithubSectionError, 'at'> & { at: Date | null };
		projectSlug: string;
		now: Date;
		/** Muestra "Mientras tanto, tu cliente sigue viendo el avance anterior." solo si hay avance. */
		hasProgress?: boolean;
		/** En el paso 2 del alta el encabezado confirma que el repo quedó conectado. */
		wizard?: boolean;
	}

	let { error, projectSlug, now, hasProgress = false, wizard = false }: Props = $props();

	const message = $derived(githubErrorText(error.code, projectSlug, error.detail));
	const items = $derived(githubErrorList(error.detail));
	const showConfigLine = $derived(
		error.code === 'config_missing' || error.code === 'project_mismatch'
	);
	const showExample = $derived(error.code === 'config_missing');
	const heading = $derived(
		wizard
			? error.code === 'config_missing'
				? m.admin_repo_error_wizard_missing()
				: m.admin_repo_error_wizard_failed()
			: error.at
				? m.admin_repo_error_heading_at({ when: formatWhen(error.at, now) })
				: m.admin_repo_error_heading()
	);
</script>

<div
	role="alert"
	class="mt-4 rounded-lg border-2 border-danger bg-danger-soft px-4.5 py-4 text-ink"
>
	<p class="font-semibold wrap-anywhere">{heading}</p>
	<p class="mt-2 wrap-anywhere">{message}</p>

	{#if showConfigLine}
		<code
			class="mt-2 block rounded bg-band px-3.5 py-2.5 font-mono text-[0.9375rem] font-medium wrap-anywhere text-ink"
		>
			{m.admin_guide_config_line({ slug: projectSlug })}
		</code>
	{/if}

	{#if items.length > 0}
		<ul class="mt-2 list-disc space-y-1 pl-5">
			{#each items as item, idx (`${idx}-${item}`)}
				<li class="wrap-anywhere">
					<code class="rounded bg-band px-1.5 py-0.5 font-mono text-[0.9375rem] font-medium">
						{item}
					</code>
				</li>
			{/each}
		</ul>
	{/if}

	{#if showExample}
		<p class="mt-2 text-sm text-ink">{m.admin_repo_error_missing_after()}</p>
		<div class="mt-2 text-sm">
			<Disclosure summary={m.admin_repo_error_example_summary()}>
				<pre class="overflow-x-auto rounded bg-band px-3.5 py-2.5 font-mono text-sm text-ink"><code
						>{exampleAvancesYaml(projectSlug)}</code
					></pre>
			</Disclosure>
		</div>
	{/if}

	{#if hasProgress && !wizard}
		<p class="mt-2 text-ink">{m.admin_repo_error_keep_client()}</p>
	{/if}
</div>
