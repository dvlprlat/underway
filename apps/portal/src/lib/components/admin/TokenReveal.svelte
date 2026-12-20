<script lang="ts">
	import { formatCount } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { TokenReveal } from '#lib/server/admin/page.js';

	interface Props {
		reveal: TokenReveal;
		projectName: string;
	}

	let { reveal, projectName }: Props = $props();

	const otherActiveText = $derived(
		reveal.otherActive === 0
			? m.admin_token_reveal_other_active_none()
			: m.admin_token_reveal_other_active({
					count: reveal.otherActive,
					countText: formatCount(reveal.otherActive)
				})
	);
</script>

<section
	aria-labelledby="token-reveal-heading"
	role="status"
	class="rounded-lg bg-notice px-5.5 py-4 text-ink"
>
	<h2 id="token-reveal-heading" class="text-base font-semibold wrap-anywhere text-ink">
		{m.admin_token_reveal_title({ project: projectName })}
	</h2>
	<p class="mt-1 font-semibold text-ink">{m.admin_token_reveal_copy_warning()}</p>
	<p class="mt-2">
		<code
			class="block rounded bg-white px-3.5 py-2.5 font-mono text-[0.9375rem] font-medium wrap-anywhere text-ink select-all"
		>
			{reveal.token}
		</code>
	</p>
	<p class="mt-2 text-sm text-ink">{m.admin_token_reveal_secret_help()}</p>
	<p class="mt-2 text-sm text-ink">{otherActiveText}</p>
	<p class="mt-2 text-sm text-ink-2">{m.admin_token_reveal_reload_note()}</p>
</section>
