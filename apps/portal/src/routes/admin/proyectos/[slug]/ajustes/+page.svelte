<script lang="ts">
	import type { SpecStatus } from '@avances/core';
	import { resolve } from '$app/paths';
	import ActionMessage from '#lib/components/admin/ActionMessage.svelte';
	import { describedBy } from '#lib/components/admin/described-by.js';
	import Disclosure from '#lib/components/admin/Disclosure.svelte';
	import FieldError from '#lib/components/admin/FieldError.svelte';
	import FieldHelp from '#lib/components/admin/FieldHelp.svelte';
	import ProjectPage from '#lib/components/admin/ProjectPage.svelte';
	import { formatCount, formatDate, formatWhen } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { AdminActionResult } from '#lib/server/admin/page.js';
	import type { PageData } from './$types';

	let { data, form }: { data: PageData; form: AdminActionResult | null } = $props();

	const hasError = $derived(Boolean(form && 'ok' in form && !form.ok));
	const confirm = $derived(
		form && 'confirm' in form
			? {
					confirmation: form.confirm,
					action: form.action,
					cancelHref: resolve('/admin/proyectos/[slug]/ajustes', { slug: data.project.slug })
				}
			: null
	);

	const renameFailure = $derived(
		form && 'ok' in form && !form.ok && form.action === 'renombrarProyecto' ? form : null
	);
	const nameValue = $derived(renameFailure?.values?.name ?? data.project.name);
	const nameError = $derived(renameFailure?.errors?.name);

	const slugFailure = $derived(
		form && 'ok' in form && !form.ok && form.action === 'cambiarDireccion' ? form : null
	);
	const slugValue = $derived(slugFailure?.values?.slug ?? data.project.slug);
	const slugError = $derived(slugFailure?.errors?.slug);

	const specsOpen = $derived(Boolean(form && 'ok' in form && form.action === 'reiniciarSpec'));
	const showNotifyBanner = $derived(
		Boolean(
			form &&
			'ok' in form &&
			(form.action === 'correos-encender' || form.action === 'correos-apagar')
		)
	);
	const clientsHref = $derived(`${resolve('/admin')}/clientes`);

	function statusLabel(status: SpecStatus): string {
		switch (status) {
			case 'defining':
				return m.project_spec_status_defining();
			case 'planned':
				return m.project_spec_status_planned();
			case 'in_progress':
				return m.project_spec_status_in_progress();
			case 'done':
				return m.project_spec_status_done();
			case 'not_started':
				return m.project_spec_status_not_started();
		}
	}
</script>

<ProjectPage brand={data.brand} project={data.project} tab="settings" {hasError} {confirm}>
	{#if showNotifyBanner}
		<div class="mt-6">
			<ActionMessage result={form} action="correos-encender" />
			<ActionMessage result={form} action="correos-apagar" />
		</div>
	{/if}

	<div class="mt-7 grid max-w-[720px] gap-6">
		<section class="rounded-lg border-2 border-ink bg-paper px-4.5 py-5 sm:px-6 sm:py-5.5">
			<h2 class="mb-3 text-xl leading-[1.08] font-medium tracking-[-0.03em] text-ink">
				{m.admin_settings_name_heading()}
			</h2>
			<div class="mb-3">
				<ActionMessage result={form} action="renombrarProyecto" />
			</div>
			<form method="POST" action="?/renombrarProyecto">
				<label for="settings-name" class="mb-1.5 block font-semibold text-ink">
					{m.admin_settings_name_label()}
				</label>
				<input
					id="settings-name"
					name="name"
					type="text"
					value={nameValue}
					aria-invalid={nameError ? 'true' : undefined}
					aria-describedby={describedBy(
						'settings-name-help',
						nameError ? 'settings-name-error' : undefined
					)}
					class="field"
				/>
				<FieldHelp id="settings-name-help" text={m.admin_help_name()} />
				<FieldError id="settings-name-error" message={nameError} />
				<div class="mt-5">
					<button type="submit" class="button">{m.admin_rename_submit()}</button>
				</div>
			</form>
		</section>

		<section class="rounded-lg border-2 border-ink bg-paper px-4.5 py-5 sm:px-6 sm:py-5.5">
			<h2 class="mb-3 text-xl leading-[1.08] font-medium tracking-[-0.03em] text-ink">
				{m.admin_settings_slug_heading()}
			</h2>
			<div class="mb-3">
				<ActionMessage result={form} action="cambiarDireccion" />
			</div>
			{#if data.isUntouched}
				<form method="POST" action="?/cambiarDireccion">
					<input type="hidden" name="projectId" value={data.project.id} />
					<label for="settings-slug" class="mb-1.5 block font-semibold text-ink">
						{m.admin_settings_slug_label()}
					</label>
					<div
						class="flex flex-col overflow-hidden rounded-md border-[1.5px] bg-band sm:flex-row sm:items-center {slugError
							? 'border-danger'
							: 'border-ink-2'}"
					>
						<span
							class="px-3 pt-2 text-[0.9375rem] wrap-anywhere text-ink-2 sm:py-0 sm:pr-1 sm:pl-3 sm:whitespace-nowrap"
						>
							{data.originHost}/p/
						</span>
						<input
							id="settings-slug"
							name="slug"
							type="text"
							value={slugValue}
							aria-invalid={slugError ? 'true' : undefined}
							aria-describedby={describedBy(
								'settings-slug-help',
								slugError ? 'settings-slug-error' : undefined
							)}
							class="min-h-11 w-full border-0 bg-white px-3.5 py-2 text-base text-ink focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
						/>
					</div>
					<FieldHelp id="settings-slug-help" text={m.admin_settings_slug_editable_help()} />
					<FieldError id="settings-slug-error" message={slugError} />
					<div class="mt-5">
						<button type="submit" class="button-secondary">{m.admin_settings_slug_submit()}</button>
					</div>
				</form>
			{:else}
				<code
					class="block rounded bg-band px-3.5 py-2.5 font-mono text-[0.9375rem] font-medium wrap-anywhere text-ink"
				>
					{data.originHost}/p/{data.project.slug}
				</code>
				<p class="mt-1.5 text-sm text-muted">{m.admin_settings_slug_locked_help()}</p>
			{/if}
		</section>

		<section class="rounded-lg border-2 border-ink bg-paper px-4.5 py-5 sm:px-6 sm:py-5.5">
			<h2 class="mb-3 text-xl leading-[1.08] font-medium tracking-[-0.03em] text-ink">
				{m.admin_settings_client_heading()}
			</h2>
			<p class="wrap-anywhere text-ink">{data.project.clientName}</p>
			<p class="mt-1.5 text-sm">
				<!-- eslint-disable svelte/no-navigation-without-resolve -- la ruta parte de resolve('/admin') -->
				<a href={clientsHref} class="link">{m.admin_settings_client_rename_link()}</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			</p>
		</section>

		<section class="rounded-lg border-2 border-ink bg-paper px-4.5 py-5 sm:px-6 sm:py-5.5">
			<h2 class="mb-3 text-xl leading-[1.08] font-medium tracking-[-0.03em] text-ink">
				{m.admin_notify_heading()}
			</h2>
			{#if data.notificationsEnabled}
				<p class="text-ink">
					<strong class="font-semibold">{m.admin_notify_on_label()}</strong>
					{` ${m.admin_notify_on_body()}`}
				</p>
				<p class="mt-1.5 text-sm text-muted">{m.admin_notify_on_help()}</p>
				<form method="POST" action="?/correos-apagar" class="mt-5">
					<button type="submit" class="button-secondary">{m.admin_notify_turn_off()}</button>
				</form>
			{:else}
				<p class="text-ink">
					<strong class="font-semibold">{m.admin_notify_off_label()}</strong>
					{` ${m.admin_notify_off_body()}`}
				</p>
				<p class="mt-1.5 text-sm text-muted">{m.admin_notify_off_help()}</p>
				<form method="POST" action="?/correos-encender" class="mt-5">
					<button type="submit" class="button">{m.admin_notify_turn_on()}</button>
				</form>
			{/if}
		</section>

		<section class="rounded-lg border-2 border-ink bg-paper px-4.5 py-5 sm:px-6 sm:py-5.5">
			<div class="mb-3">
				<ActionMessage result={form} action="cambiarEstado" />
			</div>
			{#if data.project.status === 'active'}
				<h2 class="mb-3 text-xl leading-[1.08] font-medium tracking-[-0.03em] text-ink">
					{m.admin_settings_finish_heading()}
				</h2>
				<p class="text-ink">{m.admin_settings_finish_body()}</p>
				<form method="POST" action="?/cambiarEstado" class="mt-5">
					<input type="hidden" name="status" value="finished" />
					<button type="submit" class="button-secondary">{m.admin_project_mark_finished()}</button>
				</form>
			{:else}
				<h2 class="mb-3 text-xl leading-[1.08] font-medium tracking-[-0.03em] text-ink">
					{m.admin_settings_finished_heading()}
				</h2>
				<p class="text-ink">
					{#if data.project.closedAt}
						{m.admin_settings_finished_body({ date: formatDate(data.project.closedAt) })}
					{:else}
						{m.admin_settings_finished_body_nodate()}
					{/if}
				</p>
				<form method="POST" action="?/cambiarEstado" class="mt-5">
					<input type="hidden" name="status" value="active" />
					<button type="submit" class="button-secondary">{m.admin_project_reopen()}</button>
				</form>
			{/if}
		</section>

		<Disclosure summary={m.admin_settings_specs_summary()} open={specsOpen}>
			<section class="rounded-lg border-2 border-ink bg-paper px-4.5 py-5 sm:px-6 sm:py-5.5">
				<div class="mb-3">
					<ActionMessage result={form} action="reiniciarSpec" />
				</div>
				<p class="text-ink">{m.admin_settings_specs_intro()}</p>
				{#if data.specs.length === 0}
					<p class="mt-3 text-sm text-muted">{m.admin_specs_empty()}</p>
				{:else}
					<ul class="mt-4.5 divide-y divide-rule">
						{#each data.specs as spec (spec.specId)}
							{@const tasks = m.admin_spec_tasks({
								done: formatCount(spec.tasksDone),
								total: formatCount(spec.tasksTotal),
								totalCount: spec.tasksTotal
							})}
							{@const status = statusLabel(spec.status)}
							{@const when = formatWhen(spec.updatedAt, data.now)}
							<li
								class="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 py-3.5 first:pt-0 last:pb-0"
							>
								<div class="min-w-0 wrap-anywhere">
									<span class="font-semibold text-ink">{spec.title}</span>
									<p class="mt-0.5 text-sm text-muted">
										{#if spec.branch}
											{m.admin_settings_spec_meta_branch({
												specId: spec.specId,
												status,
												branch: spec.branch,
												tasks,
												when
											})}
										{:else}
											{m.admin_settings_spec_meta({ specId: spec.specId, status, tasks, when })}
										{/if}
									</p>
								</div>

								<form method="POST" action="?/reiniciarSpec">
									<input type="hidden" name="specId" value={spec.specId} />
									<button type="submit" class="button-danger px-4 text-[0.9375rem]">
										{m.admin_settings_spec_delete()}<span class="sr-only">
											{` ${m.admin_sr_spec({ title: spec.title })}`}
										</span>
									</button>
								</form>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		</Disclosure>
	</div>
</ProjectPage>
