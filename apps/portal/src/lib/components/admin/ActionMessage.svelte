<script lang="ts">
	import type { AdminActionResult } from '#lib/server/admin/page.js';

	interface Props {
		result: AdminActionResult | null | undefined;
		action: string;
		targetSlug?: string;
		projectHref?: string;
		projectLinkLabel?: string;
	}

	let { result, action, targetSlug, projectHref, projectLinkLabel }: Props = $props();

	const active = $derived.by(() => {
		if (!result || !('ok' in result) || result.action !== action) return null;
		if (targetSlug !== undefined && result.targetSlug !== targetSlug) return null;
		return result;
	});

	const isAlert = $derived(active !== null && (!active.ok || Boolean(active.alert)));
	const boxClass = $derived(
		active === null
			? ''
			: !active.ok
				? 'border-2 border-danger bg-danger-soft text-ink'
				: active.alert
					? 'bg-notice text-ink'
					: 'bg-done-soft text-ink'
	);
	const linkClass = $derived(
		active?.ok && active.alert
			? 'ml-2 font-semibold text-ink underline underline-offset-2'
			: 'link ml-2 font-semibold'
	);
</script>

{#if active}
	<div role={isAlert ? 'alert' : 'status'} class="rounded-lg px-5.5 py-4 wrap-anywhere {boxClass}">
		<span>{active.message}</span>
		{#if active.ok && projectHref && projectLinkLabel}
			<!-- eslint-disable svelte/no-navigation-without-resolve -- el enlace llega ya resuelto desde la ruta -->
			<a href={projectHref} class={linkClass}>{projectLinkLabel}</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		{/if}
	</div>
{/if}
