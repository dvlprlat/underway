<script lang="ts">
	import AdminPage from '#lib/components/admin/AdminPage.svelte';
	import Disclosure from '#lib/components/admin/Disclosure.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageData } from './$types.js';

	let { data }: { data: PageData } = $props();
</script>

<AdminPage brand={data.brand} section="admins" title={m.admin_admins_heading()}>
	<div class="grid max-w-[720px] gap-6 pb-12">
		<section class="rounded-lg border-2 border-ink bg-paper p-5 sm:p-6">
			<p class="mb-4 text-ink-2">{m.admin_admins_intro()}</p>
			<ul class="divide-y divide-rule">
				{#each data.admins as entry (entry.email)}
					<li class="py-3.5 first:pt-0 last:pb-0">
						<div class="flex flex-wrap items-center gap-2">
							<span class="font-semibold break-words text-ink">{entry.email}</span>
							{#if entry.email === data.currentEmail}
								<span
									class="inline-block rounded-full border border-ink px-2.5 py-0.5 text-[0.8125rem] whitespace-nowrap text-ink"
								>
									{m.admin_admins_your_account()}
								</span>
							{/if}
						</div>
						<p class="mt-0.5 text-sm text-muted">
							{entry.verified ? m.admin_admins_entered() : m.admin_admins_pending()}
						</p>
					</li>
				{/each}
			</ul>
		</section>

		<Disclosure summary={m.admin_admins_cli_toggle()}>
			<section class="mt-3 space-y-3 rounded-lg border-2 border-ink bg-paper p-5 sm:p-6">
				<p class="text-ink-2">
					{m.admin_admins_cli_note()}
					<code
						class="rounded bg-band px-1.5 py-0.5 font-mono text-[0.9375rem] font-medium wrap-anywhere text-ink"
					>
						{m.admin_admins_cli_variable()}
					</code>:
				</p>
				<!-- Cada palabra entera: en pantallas angostas el comando baja en los espacios. La primera
				     lleva la dirección del portal y, si no cabe, también se parte tras el «=». -->
				<code
					class="block rounded bg-band px-3.5 py-2.5 font-mono text-[0.9375rem] font-medium break-words text-ink"
				>
					{#each m
						.admin_admins_cli_command({ origin: data.portalOrigin })
						.split(' ') as word, index (index)}{index > 0 ? ' ' : ''}{#if index === 0}<span
								class="wrap-anywhere"
							>
								{word.slice(0, word.indexOf('=') + 1)}<wbr />{word.slice(word.indexOf('=') + 1)}
							</span>{:else}<span class="whitespace-nowrap">{word}</span>{/if}{/each}
				</code>
				<p class="text-sm text-muted">
					{m.admin_admins_cli_remove_before()}
					<code class="rounded bg-band px-1.5 py-0.5 font-mono whitespace-nowrap text-ink">
						{m.admin_admins_cli_flag()}
					</code>
					{m.admin_admins_cli_remove_after()}
				</p>
			</section>
		</Disclosure>
	</div>
</AdminPage>
