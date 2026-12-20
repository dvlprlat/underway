<script lang="ts">
	import { formatWhen } from '#lib/format.js';
	import { m } from '#lib/paraglide/messages.js';
	import type { GithubSectionConnection, GithubSectionError } from '#lib/server/github/section.js';
	import RepoError from './RepoError.svelte';

	interface Props {
		connection: GithubSectionConnection;
		projectSlug: string;
		now: Date;
		hasProgress?: boolean;
		/** En Repositorio muestra "Volver a leer" y "Desconectar"; en el paso 2, "Seguir" y "Volver a leer". */
		mode?: 'settings' | 'wizard';
		/** Enlace de "Seguir" cuando `mode === 'wizard'`. */
		nextHref?: string;
		nextLabel?: string;
	}

	let {
		connection,
		projectSlug,
		now,
		hasProgress = false,
		mode = 'settings',
		nextHref,
		nextLabel
	}: Props = $props();

	// Sin fecha propia (el acceso se perdió sin una lectura que lo anotara) no se muestra ninguna.
	type DisplayError = Omit<GithubSectionError, 'at'> & { at: Date | null };

	const displayError: DisplayError | null = $derived.by(() => {
		if (connection.status === 'no_access') {
			const sameReason =
				connection.lastError?.code === 'no_access' ||
				connection.lastError?.code === 'owner_changed';
			const code = connection.lastError?.code === 'owner_changed' ? 'owner_changed' : 'no_access';
			return {
				code,
				detail: sameReason ? (connection.lastError?.detail ?? null) : null,
				at: sameReason && connection.lastError ? connection.lastError.at : null
			};
		}
		return connection.lastError;
	});

	const readSummary = $derived.by(() => {
		if (!connection.lastReadAt || !connection.lastReadBranch || !connection.lastReadCommit) {
			return m.admin_repo_status_connected_never();
		}
		const args = {
			when: formatWhen(connection.lastReadAt, now),
			branch: connection.lastReadBranch,
			commit: connection.lastReadCommit
		};
		return displayError
			? m.admin_repo_status_connected_ok(args)
			: m.admin_repo_status_connected_read(args);
	});
</script>

{#if mode === 'wizard'}
	<p class="font-semibold wrap-anywhere text-ink">{connection.repoFullName}</p>
{:else}
	<h2 class="mb-1.5 text-xl leading-[1.08] font-medium tracking-[-0.03em] wrap-anywhere text-ink">
		{connection.repoFullName}
	</h2>
	<p class="text-sm text-muted">{readSummary}</p>
{/if}

{#if displayError}
	<RepoError error={displayError} {projectSlug} {now} {hasProgress} wizard={mode === 'wizard'} />
{/if}

<div class="mt-5 flex flex-wrap items-center gap-x-4.5 gap-y-3">
	{#if mode === 'wizard'}
		{#if nextHref && nextLabel}
			<!-- eslint-disable svelte/no-navigation-without-resolve -- el enlace llega ya resuelto desde la ruta -->
			<a href={nextHref} class="button">{nextLabel}</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		{/if}
		{#if connection.status === 'active'}
			<form method="POST" action="?/releerRepo">
				<button type="submit" class="button-secondary">{m.admin_repo_reread_short()}</button>
			</form>
		{/if}
	{:else}
		{#if connection.status === 'active'}
			<form method="POST" action="?/releerRepo">
				<button type="submit" class="button">{m.admin_repo_reread_short()}</button>
			</form>
		{/if}
		<form method="POST" action="?/desconectarRepo">
			<button type="submit" class="button-danger">{m.admin_github_disconnect()}</button>
		</form>
	{/if}
</div>
