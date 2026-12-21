<script lang="ts">
	import { resolve } from '$app/paths';
	import Logo from '#lib/components/Logo.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { BrandView } from '#lib/server/brand.js';

	interface Props {
		brand: BrandView;
		showSessionNav?: boolean;
		showProjectsLink?: boolean;
		isAdmin?: boolean;
		printHref?: string;
		/** Marca el enlace "Correos" como la página actual. */
		emailsCurrent?: boolean;
		/** Con él, la barra es la de la administración: Proyectos, Administradores, Correos y Cerrar sesión. */
		adminSection?: 'projects' | 'admins';
	}

	let {
		brand,
		showSessionNav = false,
		showProjectsLink = false,
		isAdmin = false,
		printHref,
		emailsCurrent = false,
		adminSection
	}: Props = $props();

	const adminLinks = $derived([
		{ section: 'projects', label: m.admin_nav_projects(), href: resolve('/admin') },
		{
			section: 'admins',
			label: m.admin_nav_admins(),
			href: `${resolve('/admin')}/administradores`
		}
	]);
</script>

<header class="border-b border-ink bg-ground print:hidden">
	<div
		class="mx-auto flex min-h-17 max-w-[1080px] flex-wrap items-center gap-x-4 gap-y-0.5 px-4.5 py-2 sm:gap-x-7 sm:px-7"
	>
		<a href={resolve('/')} class="inline-flex min-h-11 items-center text-ink no-underline">
			<Logo {brand} />
		</a>
		{#if showSessionNav || adminSection}
			<nav
				aria-label={m.report_nav_label()}
				class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm sm:ml-auto sm:gap-x-6 sm:text-base"
			>
				{#if adminSection}
					<!-- eslint-disable svelte/no-navigation-without-resolve -- las rutas se resuelven arriba con resolve('/admin') -->
					{#each adminLinks as link (link.section)}
						<a
							href={link.href}
							aria-current={link.section === adminSection ? 'page' : undefined}
							class={link.section === adminSection
								? 'inline-flex min-h-11 items-center whitespace-nowrap text-ink no-underline shadow-[inset_0_-2px_0_0_var(--color-accent)]'
								: 'inline-flex min-h-11 items-center whitespace-nowrap text-ink no-underline hover:underline'}
						>
							{link.label}
						</a>
					{/each}
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				{:else}{#if showProjectsLink}
						<a
							href={resolve('/')}
							class="inline-flex min-h-11 items-center whitespace-nowrap text-ink no-underline hover:underline"
						>
							{m.report_projects_link()}
						</a>
					{/if}
					{#if isAdmin}
						<a
							href={resolve('/admin')}
							class="inline-flex min-h-11 items-center whitespace-nowrap text-ink no-underline hover:underline"
						>
							{m.admin_title()}
						</a>
					{/if}
					{#if printHref}
						<!-- eslint-disable svelte/no-navigation-without-resolve -- el enlace llega ya resuelto desde la ruta -->
						<a
							href={printHref}
							class="inline-flex min-h-11 items-center whitespace-nowrap text-ink no-underline hover:underline"
						>
							<span>
								{m.report_print_short()}
								<span class="hidden sm:inline">{m.report_print_full_suffix()}</span>
							</span>
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					{/if}{/if}
				<a
					href={resolve('/correos')}
					aria-current={emailsCurrent ? 'page' : undefined}
					class={emailsCurrent
						? 'inline-flex min-h-11 items-center whitespace-nowrap text-ink no-underline shadow-[inset_0_-2px_0_0_var(--color-accent)]'
						: 'inline-flex min-h-11 items-center whitespace-nowrap text-ink no-underline hover:underline'}
				>
					{m.nav_emails()}
				</a>
				<!-- Solo POST: un GET a /logout responde 405 y no cierra nada (decisión T38). -->
				<form method="POST" action="/logout" class="inline-flex">
					<button
						type="submit"
						class="inline-flex min-h-11 cursor-pointer items-center whitespace-nowrap text-ink hover:underline"
					>
						{m.logout()}
					</button>
				</form>
			</nav>
		{/if}
	</div>
</header>
