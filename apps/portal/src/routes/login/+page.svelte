<script lang="ts">
	import { resolve } from '$app/paths';
	import TopBar from '#lib/components/TopBar.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const step = $derived(form?.step ?? 'email');
	const email = $derived(form?.email ?? '');
	const redirectTo = $derived(form?.redirectTo ?? data.redirectTo);
	const error = $derived(form && 'error' in form ? form.error : null);
	const otherEmailHref = $derived(
		redirectTo === '/'
			? resolve('/login')
			: resolve(`/login?redirectTo=${encodeURIComponent(redirectTo)}`)
	);
</script>

<svelte:head>
	<title>{m.page_title({ page: m.login_title(), portal: data.brand.name })}</title>
</svelte:head>

<TopBar brand={data.brand} />

<main class="mx-auto max-w-[1080px] px-4.5 py-10 sm:px-7">
	<div class="max-w-[26rem]">
		{#if step === 'email'}
			<h1
				class="text-[1.875rem] leading-[1.08] font-medium tracking-[-0.03em] text-balance text-ink"
			>
				{m.login_title()}
			</h1>
			<p class="mt-2.5 text-ink">{m.login_intro()}</p>

			<form method="POST" action="?/solicitar" novalidate>
				<input type="hidden" name="redirectTo" value={redirectTo} />
				<div>
					<label for="email" class="mt-6 mb-1.5 block font-semibold text-ink">
						{m.login_email_label()}
					</label>
					<input
						id="email"
						name="email"
						type="email"
						autocomplete="email"
						inputmode="email"
						required
						value={email}
						aria-invalid={error === 'invalid_email'}
						aria-describedby={error ? 'email-error' : undefined}
						class="field min-h-12"
					/>
					{#if error === 'invalid_email'}
						<p id="email-error" class="error mt-2" role="alert">{m.login_email_invalid()}</p>
					{/if}
				</div>
				<button type="submit" class="button mt-4.5">{m.login_email_submit()}</button>
			</form>
		{:else}
			<h1
				class="text-[1.875rem] leading-[1.08] font-medium tracking-[-0.03em] text-balance text-ink"
			>
				{m.login_code_title()}
			</h1>
			<p class="mt-2.5 text-ink">{m.login_code_sent({ email })}</p>
			<p id="code-help" class="mt-2.5 text-sm text-muted">{m.login_code_help()}</p>
			{#if error === 'rate_limited'}
				<p class="error mt-3 text-base" role="alert">{m.login_rate_limited()}</p>
			{/if}

			<form method="POST" action="?/verificar">
				<input type="hidden" name="email" value={email} />
				<input type="hidden" name="redirectTo" value={redirectTo} />
				<div>
					<label for="code" class="mt-6 mb-1.5 block font-semibold text-ink">
						{m.login_code_label()}
					</label>
					<input
						id="code"
						name="code"
						type="text"
						inputmode="numeric"
						autocomplete="one-time-code"
						maxlength="12"
						required
						aria-invalid={error === 'invalid_code'}
						aria-describedby={error === 'invalid_code' ? 'code-error code-help' : 'code-help'}
						class="field min-h-12 py-0 text-[1.75rem] font-semibold tracking-[0.3em]"
					/>
					{#if error === 'invalid_code'}
						<p id="code-error" class="error mt-2" role="alert">{m.login_code_invalid()}</p>
					{/if}
				</div>
				<button type="submit" class="button mt-4.5">{m.login_code_submit()}</button>
			</form>

			<div class="mt-5.5 flex flex-wrap items-center gap-x-6 gap-y-2">
				<form method="POST" action="?/solicitar">
					<input type="hidden" name="email" value={email} />
					<input type="hidden" name="redirectTo" value={redirectTo} />
					<button type="submit" class="link inline-flex min-h-11 items-center">
						{m.login_code_resend()}
					</button>
				</form>
				<a href={otherEmailHref} class="link inline-flex min-h-11 items-center">
					{m.login_code_other_email()}
				</a>
			</div>
		{/if}
	</div>
</main>
