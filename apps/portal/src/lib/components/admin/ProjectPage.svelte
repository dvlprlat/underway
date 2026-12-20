<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { m } from '#lib/paraglide/messages.js';
	import type { Confirmation } from '#lib/server/admin/page.js';
	import type { BrandView } from '#lib/server/brand.js';
	import AdminPage from './AdminPage.svelte';
	import ConfirmPanel from './ConfirmPanel.svelte';

	export type ProjectTab = 'summary' | 'people' | 'repo' | 'settings';

	interface Props {
		brand: BrandView;
		project: { slug: string; name: string; clientName: string };
		tab: ProjectTab;
		/** Antepone "Error:" al título de la pestaña tras un envío fallido (research R9). */
		hasError?: boolean;
		/** Si hay confirmación pendiente (T81), reemplaza las pestañas por el panel de confirmación. */
		confirm?: { confirmation: Confirmation; action: string; cancelHref: string } | null;
		children: Snippet;
	}

	let { brand, project, tab, hasError = false, confirm = null, children }: Props = $props();

	const baseHref = $derived(resolve('/admin/proyectos/[slug]', { slug: project.slug }));

	const tabs = $derived([
		{ id: 'summary' as const, label: m.admin_project_tab_summary(), href: baseHref },
		{ id: 'people' as const, label: m.admin_project_tab_people(), href: `${baseHref}/personas` },
		{ id: 'repo' as const, label: m.admin_project_tab_repo(), href: `${baseHref}/repositorio` },
		{ id: 'settings' as const, label: m.admin_project_tab_settings(), href: `${baseHref}/ajustes` }
	]);

	const activeTabLabel = $derived(tabs.find((item) => item.id === tab)?.label ?? '');

	const pageTitle = $derived(
		confirm
			? confirm.confirmation.title
			: m.admin_project_tab_title({ project: project.name, tab: activeTabLabel })
	);
</script>

{#snippet eyebrow()}
	<a href={resolve('/admin')} class="link">{m.admin_nav_projects()}</a> / {project.clientName}
{/snippet}

{#snippet viewAsClient()}
	<a href={resolve('/p/[slug]', { slug: project.slug })} class="button-secondary">
		{m.admin_view_as_client()}
	</a>
{/snippet}

<AdminPage
	{brand}
	section="projects"
	title={project.name}
	{pageTitle}
	{hasError}
	{eyebrow}
	actions={confirm ? undefined : viewAsClient}
>
	{#if confirm}
		<ConfirmPanel
			confirmation={confirm.confirmation}
			action={confirm.action}
			cancelHref={confirm.cancelHref}
		/>
	{:else}
		<nav
			aria-label={m.admin_project_tabs_label()}
			class="-mt-2 flex justify-between gap-4 overflow-x-auto border-b-2 border-ink text-[0.9375rem] sm:justify-start sm:gap-7 sm:text-base"
		>
			<!-- eslint-disable svelte/no-navigation-without-resolve -- las rutas parten de resolve('/admin/proyectos/[slug]') -->
			{#each tabs as item (item.id)}
				<a
					href={item.href}
					aria-current={item.id === tab ? 'page' : undefined}
					class={item.id === tab
						? 'inline-flex min-h-11 items-center py-2.5 font-semibold whitespace-nowrap text-ink no-underline shadow-[inset_0_-4px_0_0_var(--color-progress)]'
						: 'inline-flex min-h-11 items-center py-2.5 whitespace-nowrap text-ink no-underline hover:underline'}
				>
					{item.label}
				</a>
			{/each}
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</nav>
		{@render children()}
	{/if}
</AdminPage>
