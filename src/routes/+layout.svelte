<script lang="ts">
	import '../app.css';
	import { afterNavigate } from '$app/navigation';
	import { onMount } from 'svelte';
	import favicon from '#lib/assets/favicon.svg';
	import Icon from '#lib/components/Icon.svelte';
	import Sidebar from '#lib/components/Sidebar.svelte';
	import TaskPanel from '#lib/components/TaskPanel.svelte';
	import { store } from '#lib/stores/app.svelte.ts';
	import { ui } from '#lib/stores/ui.svelte.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	onMount(() => {
		store.init();
	});

	afterNavigate(() => {
		ui.sidebarOpen = false;
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{#if store.status === 'loading'}
	<div class="splash">Cargando…</div>
{:else if store.status === 'error'}
	<div class="splash error" role="alert">{store.error}</div>
{:else}
	<div class="app">
		<Sidebar />
		{#if ui.sidebarOpen}
			<button type="button" class="scrim" aria-label="Cerrar menú" onclick={() => (ui.sidebarOpen = false)}></button>
		{/if}

		<div class="main-col">
			<header class="topbar">
				<button type="button" class="icon-btn" aria-label="Abrir menú" onclick={() => (ui.sidebarOpen = true)}>
					<Icon name="menu" size={18} />
				</button>
				<span>TaskTracker</span>
			</header>
			<main>
				{@render children()}
			</main>
		</div>

		<TaskPanel />

		{#if store.error}
			<div class="toast" role="alert">
				<span>{store.error}</span>
				<button type="button" class="icon-btn" aria-label="Cerrar aviso" onclick={() => (store.error = null)}>
					<Icon name="x" size={14} />
				</button>
			</div>
		{/if}
	</div>
{/if}

<style>
	.app {
		display: flex;
		height: 100dvh;
		overflow: hidden;
	}

	.main-col {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}

	main {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
	}

	.topbar {
		display: none;
		align-items: center;
		gap: 8px;
		height: 44px;
		padding: 0 10px;
		border-bottom: 1px solid var(--border);
		font-weight: 600;
	}

	.scrim {
		position: fixed;
		inset: 0;
		z-index: 45;
		border: 0;
		background: rgba(15, 15, 15, 0.35);
	}

	.splash {
		display: grid;
		place-items: center;
		height: 100dvh;
		padding: 16px;
		color: var(--text-muted);
	}

	.splash.error {
		color: var(--danger);
	}

	.toast {
		position: fixed;
		bottom: 16px;
		left: 50%;
		z-index: 80;
		display: flex;
		align-items: center;
		gap: 10px;
		max-width: calc(100vw - 32px);
		padding: 8px 8px 8px 14px;
		translate: -50% 0;
		border-radius: 8px;
		background: var(--bg-elevated);
		box-shadow: var(--shadow-pop);
		color: var(--danger);
	}

	@media (max-width: 860px) {
		.topbar {
			display: flex;
		}
	}
</style>
