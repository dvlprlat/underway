<script lang="ts">
	import { formatShortDate, formatWhen } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type {
		AdminActionResult,
		TokenReveal as TokenRevealData
	} from '#lib/server/admin/page.js';
	import type { TokenRecord } from '#lib/server/admin/tokens.js';
	import ActionMessage from './ActionMessage.svelte';
	import Disclosure from './Disclosure.svelte';
	import TokenReveal from './TokenReveal.svelte';

	interface Props {
		tokens: readonly TokenRecord[];
		projectName: string;
		projectSlug: string;
		now: Date;
		reveal: TokenRevealData | null;
		result: AdminActionResult | null | undefined;
		/** En el alta guiada no hay revocación ni tarjeta doble. */
		allowRevoke?: boolean;
		embedded?: boolean;
		nextHref?: string;
		nextLabel?: string;
	}

	let {
		tokens,
		projectName,
		projectSlug,
		now,
		reveal,
		result,
		allowRevoke = true,
		embedded = false,
		nextHref,
		nextLabel
	}: Props = $props();

	const hasActive = $derived(tokens.some((token) => token.revokedAt === null));
	const generateFailed = $derived(
		Boolean(result && 'ok' in result && !result.ok && result.action === 'generarToken')
	);
</script>

<section
	class={embedded ? '' : 'rounded-lg border-2 border-ink bg-paper px-4.5 py-5 sm:px-6 sm:py-5.5'}
>
	{#if embedded}
		<h3 class="mb-2 text-lg font-semibold text-ink">{m.admin_keys_heading()}</h3>
	{:else}
		<h2 class="mb-3 text-xl leading-[1.08] font-medium tracking-[-0.03em] text-ink">
			{m.admin_keys_heading()}
		</h2>
	{/if}
	<p class="text-ink">{m.admin_keys_intro()}</p>
	<p class="mt-2 text-sm text-muted">{m.admin_keys_failure_note()}</p>
	{#if hasActive}
		<p class="mt-1 text-sm text-muted">{m.admin_keys_rotate_note()}</p>
	{/if}

	<div class="mt-4 space-y-3">
		{#if generateFailed}
			<ActionMessage {result} action="generarToken" />
		{/if}
		<ActionMessage {result} action="revocarToken" />
	</div>

	{#if reveal}
		<div class="mt-4">
			<TokenReveal {reveal} {projectName} />
		</div>
	{/if}

	{#if tokens.length > 0}
		<ul class="mt-5 divide-y divide-rule">
			{#each tokens as token (token.id)}
				<li
					class="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 py-3.5 first:pt-0 last:pb-0"
				>
					<div class="min-w-0 wrap-anywhere">
						<span class="font-mono font-semibold text-ink">{token.prefix}…</span>
						<p class="mt-0.5 text-sm text-muted">
							{#if token.revokedAt === null}
								{m.admin_keys_status_active({
									created: formatWhen(token.createdAt, now),
									lastUsed: token.lastUsedAt
										? m.admin_keys_last_used({ when: formatWhen(token.lastUsedAt, now) })
										: m.admin_keys_never_used()
								})}
							{:else}
								{m.admin_keys_status_revoked({
									date: formatShortDate(token.revokedAt, now),
									created: formatWhen(token.createdAt, now),
									lastUsed: token.lastUsedAt
										? m.admin_keys_last_used({ when: formatWhen(token.lastUsedAt, now) })
										: m.admin_keys_never_used()
								})}
							{/if}
						</p>
					</div>

					{#if allowRevoke && token.revokedAt === null}
						<form method="POST" action="?/revocarToken">
							<input type="hidden" name="tokenId" value={token.id} />
							<button type="submit" class="button-danger px-4 text-[0.9375rem]">
								{m.admin_token_revoke()}<span class="sr-only">
									{` ${m.admin_sr_key({ prefix: token.prefix })}`}
								</span>
							</button>
						</form>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	<div class="mt-5 flex flex-wrap items-center gap-x-4.5 gap-y-3">
		{#if hasActive && nextHref && nextLabel}
			<!-- eslint-disable svelte/no-navigation-without-resolve -- el enlace llega ya resuelto desde la ruta -->
			<a href={nextHref} class="button">{nextLabel}</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		{/if}
		<form method="POST" action="?/generarToken">
			<button type="submit" class={hasActive ? 'button-secondary' : 'button'}>
				{hasActive ? m.admin_keys_generate_another() : m.admin_keys_generate()}
			</button>
		</form>
	</div>

	<div class="mt-4">
		<Disclosure summary={m.admin_keys_steps_summary()}>
			<ol class="list-decimal space-y-2.5 pl-5 text-sm text-ink">
				<li>
					<p>{m.admin_guide_step_files()}</p>
					<ul class="mt-1.5 list-disc space-y-1 pl-5 font-mono text-xs sm:text-sm">
						<li class="wrap-anywhere">{m.admin_guide_file_cli()}</li>
						<li class="wrap-anywhere">{m.admin_guide_file_workflow()}</li>
						<li class="wrap-anywhere">{m.admin_guide_file_config()}</li>
					</ul>
				</li>
				<li>
					<p>{m.admin_guide_step_config()}</p>
					<code
						class="mt-1.5 block rounded bg-band px-3 py-2 font-mono text-sm font-medium wrap-anywhere text-ink"
					>
						{m.admin_guide_config_line({ slug: projectSlug })}
					</code>
				</li>
				<li>{m.admin_guide_step_token()}</li>
				<li>{m.admin_guide_step_first_push()}</li>
			</ol>
			<p class="mt-3 text-sm text-muted">{m.admin_guide_more()}</p>
		</Disclosure>
	</div>
</section>
