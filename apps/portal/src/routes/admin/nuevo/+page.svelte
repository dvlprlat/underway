<script lang="ts">
	import { resolve } from '$app/paths';
	import AdminPage from '#lib/components/admin/AdminPage.svelte';
	import Disclosure from '#lib/components/admin/Disclosure.svelte';
	import FieldError from '#lib/components/admin/FieldError.svelte';
	import FieldHelp from '#lib/components/admin/FieldHelp.svelte';
	import Stepper from '#lib/components/admin/Stepper.svelte';
	import { describedBy } from '#lib/components/admin/described-by.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { AdminActionFailure } from '#lib/server/admin/page.js';
	import type { PageData } from './$types.js';

	let { data, form }: { data: PageData; form: AdminActionFailure | null } = $props();

	const failure = $derived(form && !form.ok && form.action === 'crear' ? form : null);
	const hasClients = $derived(data.clients.length > 0);
	const selectedMode = $derived.by(() => {
		if (!hasClients) return 'new';
		return failure?.values?.clientMode === 'new' ? 'new' : 'existing';
	});
	const selectedClientSlug = $derived(failure?.values?.clientSlug ?? data.selectedClientSlug);
	const clientNameValue = $derived(failure?.values?.clientName ?? '');
	const projectNameValue = $derived(failure?.values?.name ?? '');
	const projectSlugValue = $derived(failure?.values?.slug ?? '');
	const slugOpen = $derived(Boolean(failure?.errors?.slug || projectSlugValue));
</script>

<AdminPage
	brand={data.brand}
	section="projects"
	title={m.admin_new_project_heading()}
	hasError={Boolean(failure)}
	narrow
>
	<Stepper
		label={m.admin_step_list_label()}
		steps={[
			{
				number: 1,
				title: m.admin_onboarding_step1_title(),
				state: 'current',
				body: step1Body
			},
			{
				number: 2,
				title: m.admin_onboarding_step2_title(),
				state: 'pending',
				body: step2Body
			},
			{
				number: 3,
				title: m.admin_onboarding_step3_title(),
				state: 'pending',
				body: step3Body
			}
		]}
	/>
</AdminPage>

{#snippet step1Body()}
	{#if failure}
		<div
			role="alert"
			class="mt-4 rounded-lg border-2 border-danger bg-danger-soft px-[18px] py-4 text-ink"
		>
			<p>
				<strong class="font-semibold">{m.admin_onboarding_error_lead()}</strong>
				{m.admin_onboarding_error_body()}
			</p>
			{#if !failure.errors}
				<p class="mt-2">{failure.message}</p>
			{/if}
		</div>
	{/if}

	<form
		method="POST"
		action="?/crear"
		class="mt-3 rounded-lg border-2 border-ink bg-paper p-5 sm:p-6"
		novalidate
	>
		{#if hasClients}
			<fieldset class="client-choice border-0 p-0">
				<legend class="mb-1.5 block p-0 font-semibold text-ink">
					{m.admin_new_project_client_label()}
				</legend>

				<label class="flex cursor-pointer items-center gap-3.5 py-3 font-normal text-ink">
					<input
						type="radio"
						name="clientMode"
						value="existing"
						checked={selectedMode === 'existing'}
						class="h-5 w-5 shrink-0 accent-accent"
					/>
					<span>{m.admin_onboarding_client_existing()}</span>
				</label>

				<div class="client-existing-field pt-1 pb-3 pl-[38px]">
					<select
						id="existing-client"
						name="clientSlug"
						aria-label={m.admin_new_project_client_label()}
						aria-invalid={failure?.errors?.clientSlug ? 'true' : undefined}
						aria-describedby={describedBy(
							failure?.errors?.clientSlug ? 'existing-client-err' : undefined
						)}
						class="field"
					>
						{#each data.clients as client (client.slug)}
							<option value={client.slug} selected={client.slug === selectedClientSlug}>
								{client.name}
							</option>
						{/each}
					</select>
					<FieldError id="existing-client-err" message={failure?.errors?.clientSlug} />
				</div>

				<label
					class="flex cursor-pointer items-center gap-3.5 border-t border-rule py-3 font-normal text-ink"
				>
					<input
						type="radio"
						name="clientMode"
						value="new"
						checked={selectedMode === 'new'}
						class="h-5 w-5 shrink-0 accent-accent"
					/>
					<span>{m.admin_onboarding_client_new()}</span>
				</label>

				<div class="client-new-field pt-1 pb-3 pl-[38px]">
					<input
						id="new-client-name"
						name="clientName"
						type="text"
						maxlength={120}
						aria-label={m.admin_onboarding_client_new_label()}
						value={clientNameValue}
						aria-invalid={failure?.errors?.clientName ? 'true' : undefined}
						aria-describedby={describedBy(
							failure?.errors?.clientName ? 'new-client-name-err' : undefined
						)}
						class="field"
					/>
					<FieldError id="new-client-name-err" message={failure?.errors?.clientName} />
				</div>
			</fieldset>
		{:else}
			<input type="hidden" name="clientMode" value="new" />
			<div>
				<label for="new-client-name" class="mb-1.5 block font-semibold text-ink">
					{m.admin_clients_name_label()}
				</label>
				<input
					id="new-client-name"
					name="clientName"
					type="text"
					maxlength={120}
					value={clientNameValue}
					aria-invalid={failure?.errors?.clientName ? 'true' : undefined}
					aria-describedby={describedBy(
						failure?.errors?.clientName ? 'new-client-name-err' : undefined
					)}
					class="field"
				/>
				<FieldError id="new-client-name-err" message={failure?.errors?.clientName} />
			</div>
		{/if}

		<div class="mt-5">
			<label for="project-name" class="mb-1.5 block font-semibold text-ink">
				{m.admin_settings_name_label()}
			</label>
			<input
				id="project-name"
				name="name"
				type="text"
				maxlength={120}
				required
				value={projectNameValue}
				aria-invalid={failure?.errors?.name ? 'true' : undefined}
				aria-describedby={describedBy(
					failure?.errors?.name ? 'project-name-err' : undefined,
					'project-name-help'
				)}
				class="field"
			/>
			{#if failure?.errors?.name}
				<p id="project-name-err" class="mt-1.5 text-sm font-semibold wrap-anywhere text-danger">
					{failure.errors.name}
					{#if failure.existingProjectSlug}
						<a
							href={resolve('/admin/proyectos/[slug]', { slug: failure.existingProjectSlug })}
							class="link ml-1 font-semibold"
						>
							{m.admin_onboarding_open_existing_project()}
						</a>
					{/if}
				</p>
			{/if}
			<FieldHelp id="project-name-help" text={m.admin_onboarding_project_name_help()} />
		</div>

		<div class="mt-3.5">
			<Disclosure summary={m.admin_onboarding_choose_slug()} open={slugOpen}>
				<label for="project-slug" class="mb-1.5 block font-semibold text-ink">
					{m.admin_settings_slug_label()}
				</label>
				<div
					class="overflow-hidden rounded-[6px] border-[1.5px] bg-band sm:flex sm:items-center {failure
						?.errors?.slug
						? 'border-danger'
						: 'border-ink-2'}"
				>
					<span
						class="block px-3 pt-2 text-[0.9375rem] wrap-anywhere text-ink-2 sm:py-0 sm:pr-1 sm:pl-3 sm:whitespace-nowrap"
					>
						{data.originPrefix}
					</span>
					<input
						id="project-slug"
						name="slug"
						type="text"
						maxlength={64}
						value={projectSlugValue}
						aria-invalid={failure?.errors?.slug ? 'true' : undefined}
						aria-describedby={describedBy(
							failure?.errors?.slug ? 'project-slug-err' : undefined,
							'project-slug-help'
						)}
						class="min-h-[46px] w-full border-0 bg-white px-3.5 text-ink focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
					/>
				</div>
				<FieldError id="project-slug-err" message={failure?.errors?.slug} />
				<FieldHelp id="project-slug-help" text={m.admin_onboarding_slug_help()} />
			</Disclosure>
		</div>

		<div class="mt-5 flex flex-wrap items-center gap-3">
			<button type="submit" class="button">{m.admin_onboarding_create_submit()}</button>
		</div>
	</form>

	<p class="mt-3.5 text-sm text-muted">{m.admin_onboarding_privacy_note()}</p>
{/snippet}

{#snippet step2Body()}
	<p class="text-muted">{m.admin_onboarding_step2_pending()}</p>
{/snippet}

{#snippet step3Body()}
	<p class="text-muted">{m.admin_onboarding_step3_pending()}</p>
{/snippet}
