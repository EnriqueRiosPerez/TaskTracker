<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		open = $bindable(false),
		width = 260,
		label,
		trigger,
		children
	}: {
		open?: boolean;
		width?: number;
		label: string;
		trigger: Snippet;
		children: Snippet;
	} = $props();

	let root = $state<HTMLElement>();
	let panel = $state<HTMLElement>();
	let position = $state('');

	// `position: fixed` para que no lo recorte el scroll horizontal de la tabla.
	function place() {
		if (!root) return;
		const rect = root.getBoundingClientRect();
		const vw = window.innerWidth;
		const vh = window.innerHeight;
		const w = Math.min(width, vw - 16);
		const left = Math.max(8, Math.min(rect.left, vw - w - 8));
		const below = vh - rect.bottom;
		position =
			below < 280 && rect.top > below
				? `left:${left}px;bottom:${vh - rect.top + 4}px;width:${w}px;max-height:${Math.min(380, rect.top - 12)}px`
				: `left:${left}px;top:${rect.bottom + 4}px;width:${w}px;max-height:${Math.min(380, below - 12)}px`;
	}

	$effect(() => {
		if (!open) return;
		place();
		const onScroll = (event: Event) => {
			if (panel && event.target instanceof Node && panel.contains(event.target)) return;
			place();
		};
		window.addEventListener('scroll', onScroll, true);
		window.addEventListener('resize', place);
		return () => {
			window.removeEventListener('scroll', onScroll, true);
			window.removeEventListener('resize', place);
		};
	});

	function onPointerDown(event: PointerEvent) {
		if (open && root && !root.contains(event.target as Node)) open = false;
	}

	// Fase de captura: el Escape cierra primero el popover y no llega al panel lateral.
	function onKeyDownCapture(event: KeyboardEvent) {
		if (open && event.key === 'Escape') {
			event.stopPropagation();
			open = false;
		}
	}
</script>

<svelte:window onpointerdown={onPointerDown} onkeydowncapture={onKeyDownCapture} />

<div class="popover-root" bind:this={root}>
	{@render trigger()}
	{#if open}
		<div class="popover" role="dialog" aria-label={label} bind:this={panel} style={position}>
			{@render children()}
		</div>
	{/if}
</div>

<style>
	.popover-root {
		position: relative;
		min-width: 0;
	}

	.popover {
		position: fixed;
		z-index: 60;
		display: flex;
		flex-direction: column;
		overflow: auto;
		border-radius: 8px;
		background: var(--bg-elevated);
		box-shadow: var(--shadow-pop);
		animation: pop-in 0.12s ease-out;
	}

	@keyframes pop-in {
		from {
			opacity: 0;
			translate: 0 -3px;
		}
	}
</style>
