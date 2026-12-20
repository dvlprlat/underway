<script lang="ts">
	import { resolve } from '$app/paths';
	import ActionMessage from '#lib/components/admin/ActionMessage.svelte';
	import AdminPage from '#lib/components/admin/AdminPage.svelte';
	import Disclosure from '#lib/components/admin/Disclosure.svelte';
	import FieldError from '#lib/components/admin/FieldError.svelte';
	import FieldHelp from '#lib/components/admin/FieldHelp.svelte';
	import { describedBy } from '#lib/components/admin/described-by.js';
	import { formatCount, formatDate } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { AdminActionResult } from '#lib/server/admin/page.js';
	import type { PageData } from './$types.js';

	let { data, form }: { data: PageData; form: AdminActionResult | null } = $props();

	const hasError = $derived(Boolean(form && 'ok' in form && !form.ok));
	const createFailure = $derived(
		form && 'ok' in form && !form.ok && form.action === 'crearCliente' ? form : null
	);
	const renameFailure = $derived(
		form && 'ok' in form && !form.ok && form.action === 'renombrarCliente' ? form : null
	);
	const bannerResult = $derived(form && 'ok' in form && form.ok ? form : null);

	function renameErrorFor(slug: string): string | undefined {
		if (!renameFailure || renameFailure.targetSlug !== slug) return undefined;
		return renameFailure.errors?.name ?? renameFailure.message;
	}

	function renameValueFor(client: PageData['clients'][number]): string {
		if (renameFailure && renameFailure.targetSlug === client.slug) {
			return renameFailure.values?.name ?? client.name;
		}
		return client.name;
	}

	function renameHelpFor(projectCount: number): string {
		if (projectCount === 0) return m.admin_clients_rename_help_none();
		return m.admin_clients_rename_help_projects({
			count: projectCount,
			countText: formatCount(projectCount)
		});
	}

	function newProjectHref(clientSlug: string): string {
		return `${resolve('/admin/nuevo')}?cliente=${encodeURIComponent(clientSlug)}`;
	}
</script>

<AdminPage brand={data.brand} section="projects" title={m.admin_clients_title()} {hasError}>
	{#snippet eyebrow()}
		<a href={resolve('/admin')} class="link">{m.admin_nav_projects()}</a>
	{/snippet}

	{#if bannerResult}
		<div class="mb-6">
			<ActionMessage result={bannerResult} action={bannerResult.action} />
		</div>
	{:else if renameFailure && !data.clients.some((c) => c.slug === renameFailure.targetSlug)}
		<div class="mb-6">
			<ActionMessage result={renameFailure} action="renombrarCliente" />
		</div>
	{/if}

	<div class="overflow-hidden rounded-lg border-2 border-ink bg-paper">
		{#if data.clients.length === 0}
			<p class="px-[22px] py-5 text-sm text-muted">{m.admin_clients_empty()}</p>
		{:else}
			{#each data.clients as client (client.slug)}
				{@const err = renameErrorFor(client.slug)}
				{@const inputId = `client-name-${client.slug}`}
				{@const errId = `${inputId}-err`}
				{@const helpId = `${inputId}-help`}
				<div class="border-t border-rule px-[22px] py-4 first:border-t-0">
					<p class="font-semibold break-words text-ink">{client.name}</p>
					<p class="mt-0.5 text-sm wrap-anywhere text-muted">
						{m.admin_clients_meta({ slug: client.slug, date: formatDate(client.createdAt) })}
					</p>
					<p class="mt-0.5 text-sm text-muted">
						{#if client.projects.length === 0}
							{m.admin_clients_no_projects_inline()}
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- el enlace sale de resolve('/admin/nuevo') con query -->
							<a href={newProjectHref(client.slug)} class="text-accent underline">
								{m.admin_clients_create_one()}
							</a>
						{:else}
							{#each client.projects as project, index (project.slug)}{#if index > 0}<span
										class="mr-1"
									>
										,
									</span>{/if}<a
									href={resolve('/admin/proyectos/[slug]', { slug: project.slug })}
									class="text-accent underline"
								>
									{project.name}
								</a>{/each}
						{/if}
					</p>

					<div class="mt-3 text-sm">
						<Disclosure
							summary={m.admin_rename_toggle()}
							srSuffix={m.admin_sr_client({ name: client.name })}
							open={Boolean(err)}
						>
							<form method="POST" action="?/renombrarCliente" class="mt-3 max-w-[420px]" novalidate>
								<input type="hidden" name="slug" value={client.slug} />
								<label for={inputId} class="mb-1.5 block font-semibold text-ink">
									{m.admin_clients_name_label()}
								</label>
								<input
									id={inputId}
									name="name"
									type="text"
									maxlength={120}
									required
									value={renameValueFor(client)}
									aria-invalid={err ? 'true' : undefined}
									aria-describedby={describedBy(err ? errId : undefined, helpId)}
									class="min-h-[46px] w-full rounded-[6px] border-[1.5px] bg-white px-3.5 text-ink {err
										? 'border-danger'
										: 'border-ink-2'}"
								/>
								<FieldError id={errId} message={err} />
								<FieldHelp id={helpId} text={renameHelpFor(client.projects.length)} />
								<div class="mt-4">
									<button type="submit" class="button px-4 text-[0.9375rem]">
										{m.admin_rename_submit()}
									</button>
								</div>
							</form>
						</Disclosure>
					</div>
				</div>
			{/each}
		{/if}
	</div>

	<div class="mt-6 mb-12">
		<Disclosure summary={m.admin_clients_add_without_project()} open={Boolean(createFailure)}>
			<div class="mt-3 max-w-[540px] rounded-lg border-2 border-ink bg-paper p-5 sm:p-6">
				{#if createFailure && !createFailure.errors}
					<div class="mb-4">
						<ActionMessage result={createFailure} action="crearCliente" />
					</div>
				{/if}
				<form method="POST" action="?/crearCliente" class="space-y-5" novalidate>
					<div>
						<label for="new-client-name" class="mb-1.5 block font-semibold text-ink">
							{m.admin_clients_name_label()}
						</label>
						<input
							id="new-client-name"
							name="name"
							type="text"
							maxlength={120}
							required
							value={createFailure?.values?.name ?? ''}
							aria-invalid={createFailure?.errors?.name ? 'true' : undefined}
							aria-describedby={describedBy(
								createFailure?.errors?.name ? 'new-client-name-err' : undefined
							)}
							class="min-h-[46px] w-full rounded-[6px] border-[1.5px] bg-white px-3.5 text-ink {createFailure
								?.errors?.name
								? 'border-danger'
								: 'border-ink-2'}"
						/>
						<FieldError id="new-client-name-err" message={createFailure?.errors?.name} />
					</div>

					<Disclosure
						summary={m.admin_clients_custom_slug_toggle()}
						open={Boolean(createFailure?.errors?.slug || createFailure?.values?.slug)}
					>
						<div class="mt-3">
							<label for="new-client-slug" class="mb-1.5 block font-semibold text-ink">
								{m.admin_slug_label()}
							</label>
							<input
								id="new-client-slug"
								name="slug"
								type="text"
								maxlength={64}
								value={createFailure?.values?.slug ?? ''}
								aria-invalid={createFailure?.errors?.slug ? 'true' : undefined}
								aria-describedby={describedBy(
									createFailure?.errors?.slug ? 'new-client-slug-err' : undefined,
									'new-client-slug-help'
								)}
								class="min-h-[46px] w-full rounded-[6px] border-[1.5px] bg-white px-3.5 text-ink {createFailure
									?.errors?.slug
									? 'border-danger'
									: 'border-ink-2'}"
							/>
							<FieldError id="new-client-slug-err" message={createFailure?.errors?.slug} />
							<FieldHelp id="new-client-slug-help" text={m.admin_help_client_slug()} />
						</div>
					</Disclosure>

					<div>
						<button type="submit" class="button px-5 text-[0.9375rem]">
							{m.admin_new_client_submit()}
						</button>
					</div>
				</form>
			</div>
		</Disclosure>
	</div>
</AdminPage>
