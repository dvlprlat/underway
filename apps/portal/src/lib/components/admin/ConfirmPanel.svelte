<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { Confirmation } from '#lib/server/admin/page.js';

	interface Props {
		confirmation: Confirmation;
		action: string;
		cancelHref: string;
	}

	let { confirmation, action, cancelHref }: Props = $props();
</script>

<section
	aria-labelledby="confirm-heading"
	class="max-w-[640px] rounded-lg border-2 border-danger bg-paper px-4.5 py-5 text-ink sm:px-6 sm:py-5.5"
>
	<h2
		id="confirm-heading"
		class="text-xl leading-[1.08] font-medium tracking-[-0.03em] text-balance wrap-anywhere text-ink"
	>
		{confirmation.title}
	</h2>
	<p class="mt-3 wrap-anywhere text-ink">{confirmation.consequence}</p>

	<form
		method="POST"
		action={`?/${action}`}
		class="mt-5 flex flex-wrap items-center gap-x-4.5 gap-y-3"
	>
		{#each Object.entries(confirmation.fields) as [name, value] (name)}
			<input type="hidden" {name} {value} />
		{/each}
		<input type="hidden" name="confirmar" value="si" />

		<button
			type="submit"
			class="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full bg-danger px-5.5 py-2 font-semibold text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
		>
			{confirmation.confirmLabel}
		</button>

		<!-- eslint-disable svelte/no-navigation-without-resolve -- el enlace llega ya resuelto desde la ruta -->
		<a href={cancelHref} class="link inline-flex min-h-11 items-center">
			{m.admin_confirm_cancel()}
		</a>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	</form>
</section>
