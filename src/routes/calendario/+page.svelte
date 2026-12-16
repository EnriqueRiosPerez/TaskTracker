<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import CalendarView from '#lib/components/CalendarView.svelte';
	import { store } from '#lib/stores/app.svelte.ts';

	/** `?area=<id>`: solo los proyectos de esa área (sin lo personal). */
	let area = $derived(store.area(page.url.searchParams.get('area')));

	function setArea(id: string) {
		const base = resolve('/calendario');
		goto(id ? `${base}?area=${id}` : base, { replace: true, reset: false });
	}
</script>

<svelte:head>
	<title>Calendario · TaskTracker</title>
</svelte:head>

<div class="page">
	<header class="head">
		<div class="title-row">
			<h1>Calendario</h1>
			{#if store.sortedAreas.length > 0}
				<select
					class="filter"
					aria-label="Filtrar el calendario por área"
					value={area?.id ?? ''}
					onchange={(event) => setArea(event.currentTarget.value)}
				>
					<option value="">Todas las áreas y lo personal</option>
					{#each store.sortedAreas as option (option.id)}
						<option value={option.id}>{option.name || 'Sin título'}</option>
					{/each}
				</select>
			{/if}
		</div>
		<p>
			{#if area}
				Tareas y eventos de los proyectos del área «{area.name || 'Sin título'}».
			{:else}
				Tus tareas de todos los proyectos y tus eventos: juntas, citas y eventos externos.
			{/if}
		</p>
	</header>
	<CalendarView areaId={area?.id ?? null} />
</div>

<style>
	.page {
		max-width: 1320px;
		margin: 0 auto;
		padding: 48px 40px 96px;
	}

	.head {
		margin-bottom: 24px;
	}

	.title-row {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px 16px;
	}

	h1 {
		margin: 0;
		font-size: 34px;
		font-weight: 700;
		line-height: 1.2;
		letter-spacing: -0.01em;
	}

	.filter {
		max-width: 260px;
		height: 30px;
		padding: 0 8px;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: var(--bg-elevated);
		color: var(--text);
		font-size: 13px;
		cursor: pointer;
	}

	.filter:hover {
		background: var(--bg-hover);
	}

	.head p {
		margin: 8px 0 0;
		color: var(--text-muted);
	}

	@media (max-width: 860px) {
		.page {
			padding: 24px 16px 80px;
		}

		h1 {
			font-size: 26px;
		}
	}
</style>
