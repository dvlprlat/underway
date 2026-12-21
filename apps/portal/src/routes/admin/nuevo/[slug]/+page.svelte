<script lang="ts">
	import { resolve } from '$app/paths';
	import ActionMessage from '#lib/components/admin/ActionMessage.svelte';
	import AdminPage from '#lib/components/admin/AdminPage.svelte';
	import Disclosure from '#lib/components/admin/Disclosure.svelte';
	import FieldError from '#lib/components/admin/FieldError.svelte';
	import FieldHelp from '#lib/components/admin/FieldHelp.svelte';
	import InviteForm from '#lib/components/admin/InviteForm.svelte';
	import RepoPicker from '#lib/components/admin/RepoPicker.svelte';
	import RepoStatus from '#lib/components/admin/RepoStatus.svelte';
	import SendKeys from '#lib/components/admin/SendKeys.svelte';
	import Stepper from '#lib/components/admin/Stepper.svelte';
	import { describedBy } from '#lib/components/admin/described-by.js';
	import { formatCount } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { AdminActionResult, TokenReveal } from '#lib/server/admin/page.js';
	import type { PageData } from './$types.js';

	let { data, form }: { data: PageData; form: AdminActionResult | null } = $props();

	const hasError = $derived(Boolean(form && 'ok' in form && !form.ok));
	const tokenReveal = $derived<TokenReveal | null>(
		form && 'ok' in form && form.ok && form.action === 'generarToken' && form.reveal
			? form.reveal
			: null
	);

	const corregirFailure = $derived(
		form && 'ok' in form && !form.ok && form.action === 'corregir' ? form : null
	);
	const corregirGeneralFailure = $derived(Boolean(corregirFailure && !corregirFailure.errors));
	const connectGeneralFailure = $derived(
		Boolean(form && 'ok' in form && !form.ok && form.action === 'conectarRepo' && !form.errors)
	);
	const rereadBanner = $derived(
		Boolean(form && 'ok' in form && form.action === 'releerRepo' && (form.ok || !form.errors))
	);
	const inviteFailure = $derived(
		form && 'ok' in form && !form.ok && form.action === 'invitar' ? form : null
	);
	const inviteGeneralFailure = $derived(Boolean(inviteFailure && !inviteFailure.errors));
	const step3EmailsChecked = $derived(
		inviteFailure?.values?.mandarCorreos !== undefined
			? inviteFailure.values.mandarCorreos === '1'
			: data.notificationsEnabled
	);

	// Reglas de contracts/rutas.md "Dentro del alta":
	// - `invitar` con éxito muestra el final (con lo que quedó pendiente); si falla desde "Invitar a alguien más" se queda en el final con el plegable abierto.
	// - `generarToken` con llave nueva mantiene visible el paso 2 para poder copiarla una sola vez.
	// - Error en `corregir` mantiene el paso 1; error en `invitar` en paso 3 mantiene el paso 3; error en acciones de repo mantiene el paso 2.
	const effectiveStep = $derived.by(() => {
		if (form && 'ok' in form) {
			if (form.action === 'corregir' && !form.ok) return 'name';
			if (form.action === 'invitar') return form.ok || data.done.client ? 'done' : 'client';
			if (form.action === 'generarToken' && tokenReveal) return 'repo';
			if (
				(form.action === 'conectarRepo' ||
					form.action === 'actualizarRepos' ||
					form.action === 'releerRepo') &&
				(!form.ok || (form.ok && form.alert))
			) {
				return 'repo';
			}
		}
		return data.step;
	});

	const stepHref = $derived(resolve('/admin/nuevo/[slug]', { slug: data.project.slug }));
	const projectHref = $derived(resolve('/admin/proyectos/[slug]', { slug: data.project.slug }));
	const clientHref = $derived(resolve('/p/[slug]', { slug: data.project.slug }));
	const stepNameHref = $derived(`${stepHref}?paso=nombre`);
	const stepRepoHref = $derived(`${stepHref}?paso=repo`);
	const stepClientHref = $derived(`${stepHref}?paso=cliente`);

	const pageHeading = $derived(
		effectiveStep === 'done' ? m.admin_onboarding_done_title() : m.admin_new_project_heading()
	);

	function stepState(target: 'name' | 'repo' | 'client'): 'done' | 'current' | 'pending' {
		if (effectiveStep === target) return 'current';
		if (target === 'name') return 'done';
		if (target === 'repo') return data.done.repo ? 'done' : 'pending';
		return data.done.client ? 'done' : 'pending';
	}

	const step2DoneDetail = $derived.by(() => {
		if (data.partsCount > 0) {
			return m.admin_onboarding_step2_done_parts({
				count: data.partsCount,
				countText: formatCount(data.partsCount)
			});
		}
		return m.admin_onboarding_step2_done_connected();
	});

	const invitedSummary = $derived(data.members.map((member) => member.email).join(', '));
	const inviteSuccessMessage = $derived(
		form && 'ok' in form && form.ok && form.action === 'invitar' ? form.message : null
	);
	const inviteSuccessAlert = $derived(
		Boolean(form && 'ok' in form && form.ok && form.action === 'invitar' && form.alert)
	);
</script>

<AdminPage brand={data.brand} section="projects" title={pageHeading} {hasError} narrow>
	{#if data.resumed}
		<div
			role="status"
			class="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-notice px-5.5 py-4 text-ink"
		>
			<p class="min-w-0 wrap-anywhere">
				{#if data.ignoredSlug}
					{m.admin_onboarding_resumed_ignored_slug({
						slug: data.project.slug,
						ignored: data.ignoredSlug
					})}
				{:else}
					{m.admin_onboarding_resumed_notice()}
				{/if}
			</p>
			{#if data.ignoredSlug && data.canChangeSlug}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- misma ruta con query -->
				<a href={stepNameHref} class="button-secondary">
					{m.admin_onboarding_resumed_change_slug()}
				</a>
			{/if}
		</div>
	{/if}

	<Stepper
		label={m.admin_step_list_label()}
		steps={[
			{
				number: 1,
				title: m.admin_onboarding_step1_title(),
				state: stepState('name'),
				body: step1Body
			},
			{
				number: 2,
				title: m.admin_onboarding_step2_title(),
				state: stepState('repo'),
				body: step2Body
			},
			{
				number: 3,
				title: m.admin_onboarding_step3_title(),
				state: stepState('client'),
				body: step3Body
			}
		]}
	/>

	{#if effectiveStep === 'done'}
		<div class="mt-2 mb-10 flex flex-wrap items-center gap-x-5 gap-y-3">
			<a href={projectHref} class="button">{m.admin_onboarding_go_to_project()}</a>
			<a href={clientHref} class="link font-semibold">{m.admin_view_as_client()}</a>
		</div>
	{/if}
</AdminPage>

{#snippet step1Body()}
	{#if effectiveStep === 'name'}
		{#if corregirGeneralFailure}
			<div class="mt-3">
				<ActionMessage result={form} action="corregir" />
			</div>
		{/if}
		<form
			method="POST"
			action="?/corregir"
			class="mt-3 rounded-lg border-2 border-ink bg-paper p-5 sm:p-6"
			novalidate
		>
			<input type="hidden" name="projectId" value={data.project.id} />
			<div>
				<label for="edit-project-name" class="mb-1.5 block font-semibold text-ink">
					{m.admin_settings_name_label()}
				</label>
				<input
					id="edit-project-name"
					name="name"
					type="text"
					maxlength={120}
					required
					value={corregirFailure?.values?.name ?? data.project.name}
					aria-invalid={corregirFailure?.errors?.name ? 'true' : undefined}
					aria-describedby={describedBy(
						corregirFailure?.errors?.name ? 'edit-project-name-err' : undefined
					)}
					class="field"
				/>
				<FieldError id="edit-project-name-err" message={corregirFailure?.errors?.name} />
			</div>

			<div class="mt-5">
				<label for="edit-project-slug" class="mb-1.5 block font-semibold text-ink">
					{m.admin_settings_slug_label()}
				</label>
				<div
					class="overflow-hidden rounded-[6px] border-[1.5px] bg-band sm:flex sm:items-center {corregirFailure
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
						id="edit-project-slug"
						name="slug"
						type="text"
						maxlength={64}
						required
						value={corregirFailure?.values?.slug ?? data.project.slug}
						aria-invalid={corregirFailure?.errors?.slug ? 'true' : undefined}
						aria-describedby={describedBy(
							corregirFailure?.errors?.slug ? 'edit-project-slug-err' : undefined,
							'edit-project-slug-help'
						)}
						class="min-h-[46px] w-full border-0 bg-white px-3.5 text-ink focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
					/>
				</div>
				<FieldError id="edit-project-slug-err" message={corregirFailure?.errors?.slug} />
				<FieldHelp
					id="edit-project-slug-help"
					text={data.canChangeSlug
						? m.admin_onboarding_step1_edit_slug_help()
						: m.admin_settings_slug_locked_help()}
				/>
			</div>

			<div class="mt-5 flex flex-wrap items-center gap-x-4.5 gap-y-3">
				<button type="submit" class="button">{m.admin_onboarding_step1_save_submit()}</button>
				<a href={stepHref} class="link font-semibold">{m.admin_confirm_cancel()}</a>
			</div>
		</form>
	{:else}
		<p class="text-ink">
			<strong class="font-semibold">{data.project.name}</strong>,
			{m.admin_onboarding_step1_summary({ client: data.project.clientName })}
		</p>
		<p class="mt-0.5 text-sm wrap-anywhere text-muted">
			{m.admin_onboarding_step1_slug_line({ url: `${data.originPrefix}${data.project.slug}` })}
			{#if data.slugFromProjectName}
				{m.admin_onboarding_step1_slug_from_name()}
			{/if}
		</p>
		{#if data.canChangeSlug && effectiveStep !== 'done'}
			<p class="mt-1 text-sm">
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- misma ruta con query -->
				<a href={stepNameHref} class="link">{m.admin_onboarding_step1_change()}</a>
			</p>
		{/if}
	{/if}
{/snippet}

{#snippet step2Body()}
	{#if effectiveStep === 'repo'}
		{#if form && 'ok' in form && form.action === 'actualizarRepos'}
			<div class="mt-3">
				<ActionMessage result={form} action="actualizarRepos" />
			</div>
		{/if}
		{#if connectGeneralFailure}
			<div class="mt-3">
				<ActionMessage result={form} action="conectarRepo" />
			</div>
		{/if}
		{#if rereadBanner}
			<div class="mt-3">
				<ActionMessage result={form} action="releerRepo" />
			</div>
		{/if}

		{#if data.github}
			{#if data.github.connection}
				<div class="mt-3 rounded-lg border-2 border-ink bg-paper p-5 sm:p-6">
					<RepoStatus
						connection={data.github.connection}
						projectSlug={data.project.slug}
						now={data.now}
						hasProgress={data.hasProgress}
						mode="wizard"
						nextHref={stepClientHref}
						nextLabel={m.admin_onboarding_next_step()}
					/>
				</div>
			{:else}
				<div class="mt-3 rounded-lg border-2 border-ink bg-paper p-5 sm:p-6">
					<RepoPicker
						available={data.github.available}
						installUrl={data.github.installUrl}
						projectName={data.project.name}
						clientName={data.project.clientName}
						result={form}
						submitLabel={m.admin_onboarding_connect_submit()}
					/>
				</div>
				<p class="mt-3.5 text-sm">
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- misma ruta con query -->
					<a href={stepClientHref} class="link">{m.admin_onboarding_do_later()}</a>
				</p>
			{/if}
		{:else}
			<div class="mt-3 rounded-lg border-2 border-ink bg-paper p-5 sm:p-6">
				<SendKeys
					tokens={data.tokens}
					projectName={data.project.name}
					projectSlug={data.project.slug}
					now={data.now}
					reveal={tokenReveal}
					result={form}
					allowRevoke={false}
					embedded
					nextHref={stepClientHref}
					nextLabel={m.admin_onboarding_next_step()}
				/>
			</div>
			{#if data.activeKeysCount === 0}
				<p class="mt-3.5 text-sm">
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- misma ruta con query -->
					<a href={stepClientHref} class="link">{m.admin_onboarding_do_later()}</a>
				</p>
			{/if}
		{/if}
	{:else if data.done.repo}
		{#if data.github?.connection}
			<p class="font-semibold wrap-anywhere text-ink">{data.github.connection.repoFullName}</p>
			<p class="mt-0.5 text-sm text-muted">{step2DoneDetail}</p>
		{:else}
			<p class="font-semibold text-ink">{m.admin_onboarding_step2_done_key()}</p>
			<p class="mt-0.5 text-sm text-muted">{m.admin_onboarding_step2_done_key_detail()}</p>
		{/if}
	{:else if data.github?.connection}
		<p class="font-semibold wrap-anywhere text-ink">{data.github.connection.repoFullName}</p>
		<p class="mt-0.5 text-sm text-muted">
			{m.admin_onboarding_step2_error_pending()}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- misma ruta con query -->
			<a href={stepRepoHref} class="link ml-1">{m.admin_onboarding_step2_fix_now()}</a>
		</p>
	{:else if effectiveStep === 'done' || effectiveStep === 'client'}
		<p class="text-sm text-muted">
			{m.admin_onboarding_step2_missing()}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- misma ruta con query -->
			<a href={stepRepoHref} class="link ml-1">{m.admin_onboarding_step2_connect_now()}</a>
		</p>
	{:else}
		<p class="text-muted">{m.admin_onboarding_step2_pending()}</p>
	{/if}
{/snippet}

{#snippet step3EmailsCheckbox()}
	<input type="hidden" name="correosPresente" value="1" />
	<label class="mt-4.5 flex cursor-pointer items-start gap-3 font-semibold text-ink">
		<input
			type="checkbox"
			name="mandarCorreos"
			value="1"
			checked={step3EmailsChecked}
			class="mt-0.5 h-5 w-5 shrink-0 accent-accent"
		/>
		<span>
			{m.admin_onboarding_emails_label()}
			<small class="mt-0.5 block text-sm font-normal text-muted">
				{m.admin_onboarding_emails_help()}
			</small>
		</span>
	</label>
{/snippet}

{#snippet step3Body()}
	{#if effectiveStep === 'client'}
		<p class="text-muted">{m.admin_onboarding_step3_pending()}</p>
		{#if inviteGeneralFailure}
			<div class="mt-3">
				<ActionMessage result={form} action="invitar" />
			</div>
		{/if}
		<div class="mt-3 rounded-lg border-2 border-ink bg-paper p-5 sm:p-6">
			<InviteForm
				result={form}
				idPrefix="onboarding-invite"
				label={m.admin_onboarding_invite_label()}
				help={m.admin_onboarding_invite_help()}
				extraFields={step3EmailsCheckbox}
			/>
		</div>
		<p class="mt-3.5 text-sm">
			<a href={projectHref} class="link">{m.admin_onboarding_do_later()}</a>
		</p>
	{:else if data.done.client}
		{#if inviteSuccessAlert && inviteSuccessMessage}
			<div role="alert" class="mt-2 rounded-lg bg-notice px-4 py-3 text-sm text-ink">
				{inviteSuccessMessage}
			</div>
		{:else}
			<p class="font-semibold wrap-anywhere text-ink">{invitedSummary}</p>
			<p class="mt-0.5 text-sm text-muted">
				{inviteSuccessMessage ?? m.admin_onboarding_step3_done_detail()}
			</p>
		{/if}
		{#if effectiveStep === 'done'}
			<p class="mt-1 text-sm text-muted">
				{data.notificationsEnabled
					? m.admin_onboarding_emails_summary_on()
					: m.admin_onboarding_emails_summary_off()}
			</p>
			<div class="mt-3 text-sm">
				<Disclosure summary={m.admin_onboarding_step3_invite_more()} open={Boolean(inviteFailure)}>
					{#if inviteGeneralFailure}
						<div class="mb-3">
							<ActionMessage result={form} action="invitar" />
						</div>
					{/if}
					<div class="mt-2 rounded-lg border-2 border-ink bg-paper p-5 sm:p-6">
						<InviteForm
							result={form}
							idPrefix="onboarding-invite-more"
							label={m.admin_onboarding_invite_label()}
							help={m.admin_onboarding_invite_help()}
						/>
					</div>
				</Disclosure>
			</div>
		{/if}
	{:else if effectiveStep === 'done'}
		<p class="text-sm text-muted">
			{m.admin_onboarding_step3_missing()}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- misma ruta con query -->
			<a href={stepClientHref} class="link ml-1">{m.admin_onboarding_step3_invite_now()}</a>
		</p>
	{:else}
		<p class="text-muted">{m.admin_onboarding_step3_pending()}</p>
	{/if}
{/snippet}
