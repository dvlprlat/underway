<script lang="ts">
	import './layout.css';
	import dmSansUrl from '#lib/brand/fonts/dm-sans-latin.woff2?url';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="preload" href={dmSansUrl} as="font" type="font/woff2" crossorigin="anonymous" />
</svelte:head>

{@render children()}
