<script lang="ts">
	interface Props {
		id: string;
		message?: string;
	}

	let { id, message }: Props = $props();
</script>

{#if message}
	<p {id} class="error mt-1.5 font-semibold">{message}</p>
{/if}
