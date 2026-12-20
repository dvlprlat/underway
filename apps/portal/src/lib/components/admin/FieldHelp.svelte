<script lang="ts">
	interface Props {
		id: string;
		text: string;
	}

	let { id, text }: Props = $props();
</script>

<p {id} class="mt-1.5 text-sm wrap-anywhere text-muted">{text}</p>
