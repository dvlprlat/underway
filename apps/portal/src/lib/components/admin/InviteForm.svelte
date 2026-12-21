<script lang="ts">
	import type { Snippet } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { AdminActionResult } from '#lib/server/admin/page.js';
	import { describedBy } from './described-by.js';
	import FieldError from './FieldError.svelte';
	import FieldHelp from './FieldHelp.svelte';

	interface Props {
		result: AdminActionResult | null | undefined;
		action?: string;
		idPrefix?: string;
		label?: string;
		help?: string;
		submitLabel?: string;
		extraFields?: Snippet;
		extraActions?: Snippet;
	}

	let {
		result,
		action = 'invitar',
		idPrefix = 'invite',
		label = m.admin_invite_email_label(),
		help,
		submitLabel = m.admin_people_invite_submit(),
		extraFields,
		extraActions
	}: Props = $props();

	const failure = $derived(
		result && 'ok' in result && !result.ok && result.action === action ? result : null
	);
	const emailError = $derived(failure?.errors?.email);
	const emailValue = $derived(failure?.values?.email ?? '');

	const inputId = $derived(`${idPrefix}-email`);
	const helpId = $derived(`${idPrefix}-email-help`);
	const errorId = $derived(`${idPrefix}-email-error`);
</script>

<form method="POST" action={`?/${action}`} novalidate>
	<div>
		<label for={inputId} class="mb-1.5 block font-semibold text-ink">{label}</label>
		<input
			id={inputId}
			name="email"
			type="email"
			autocomplete="email"
			placeholder={m.admin_invite_placeholder()}
			value={emailValue}
			aria-invalid={emailError ? 'true' : undefined}
			aria-describedby={describedBy(help ? helpId : undefined, emailError ? errorId : undefined)}
			class="field"
		/>
		{#if help}
			<FieldHelp id={helpId} text={help} />
		{/if}
		<FieldError id={errorId} message={emailError} />
	</div>

	{#if extraFields}
		{@render extraFields()}
	{/if}

	<div class="mt-4 flex flex-wrap items-center gap-x-4.5 gap-y-3">
		<button type="submit" class="button">{submitLabel}</button>
		{#if extraActions}
			{@render extraActions()}
		{/if}
	</div>
</form>
