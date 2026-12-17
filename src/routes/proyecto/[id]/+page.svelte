<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import AreaBadge from '#lib/components/AreaBadge.svelte';
	import CalendarView from '#lib/components/CalendarView.svelte';
	import EditableText from '#lib/components/EditableText.svelte';
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import KanbanBoard from '#lib/components/KanbanBoard.svelte';
	import NoteEditor from '#lib/components/NoteEditor.svelte';
	import ProgressBar from '#lib/components/ProgressBar.svelte';
	import TaskTable from '#lib/components/TaskTable.svelte';
	import { store } from '#lib/stores/app.svelte.ts';

	const VIEWS: { id: 'tabla' | 'kanban' | 'calendario' | 'notas'; label: string; icon: IconName }[] = [
		{ id: 'tabla', label: 'Tabla', icon: 'table' },
		{ id: 'kanban', label: 'Kanban', icon: 'kanban' },
		{ id: 'calendario', label: 'Calendario', icon: 'calendar' },
		{ id: 'notas', label: 'Notas', icon: 'page' }
	];

	let project = $derived(store.project(page.params.id));
	let area = $derived(store.areaOfProject(page.params.id));
	let progress = $derived(store.progressOfProject(page.params.id ?? ''));
	let counts = $derived(store.countTasks(page.params.id ?? ''));
	let view = $derived(VIEWS.find((v) => v.id === page.url.searchParams.get('vista'))?.id ?? 'tabla');

	function viewHref(projectId: string, id: (typeof VIEWS)[number]['id']) {
		const base = resolve('/proyecto/[id]', { id: projectId });
		return id === 'tabla' ? base : `${base}?vista=${id}`;
	}

	async function removeProject(id: string, name: string) {
		if (!confirm(`¿Eliminar el proyecto "${name || 'Sin título'}" y todas sus tareas?`)) return;
		await goto(area ? resolve('/area/[id]', { id: area.id }) : resolve('/'));
		await store.deleteProject(id);
	}
</script>

<svelte:head>
	<title>{project ? project.name || 'Sin título' : 'Proyecto'} · TaskTracker</title>
</svelte:head>

{#if !project}
	<div class="missing">
		<p>Este proyecto no existe o fue eliminado.</p>
		<a href={resolve('/')}>Volver al inicio</a>
	</div>
{:else}
	{@const current = project}
	<div class="page">
		<header class="head">
			<div class="crumbs">
				{#if area}
					<a class="crumb-area" href={resolve('/area/[id]', { id: area.id })}>
						<AreaBadge {area} size={16} />
						<span>{area.name || 'Sin título'}</span>
					</a>
				{:else}
					<span class="crumb-area none"><Icon name="folder" size={14} /> Sin área</span>
				{/if}
				{#if store.sortedAreas.length > 0}
					<label class="move" title="Mover el proyecto a otra área">
						Mover
						<Icon name="chevron" size={12} />
						<select
							aria-label="Área del proyecto"
							value={area?.id ?? ''}
							onchange={(event) => store.updateProject(current.id, { areaId: event.currentTarget.value || null })}
						>
							<option value="">Sin área</option>
							{#each store.sortedAreas as option (option.id)}
								<option value={option.id}>{option.name || 'Sin título'}</option>
							{/each}
						</select>
					</label>
				{/if}
			</div>
			<div class="title-row">
				<EditableText
					class="project-title"
					value={current.name}
					placeholder="Sin título"
					label="Nombre del proyecto"
					focusKey={current.id}
					onCommit={(name) => store.updateProject(current.id, { name })}
				/>
				<button type="button" class="ghost-btn danger" onclick={() => removeProject(current.id, current.name)}>
					<Icon name="trash" size={14} /> Eliminar
				</button>
			</div>
			<EditableText
				class="project-description"
				multiline
				value={current.description}
				placeholder="Agrega una descripción…"
				label="Descripción del proyecto"
				onCommit={(description) => store.updateProject(current.id, { description })}
			/>
		</header>

		<section class="summary" aria-label="Avance del proyecto">
			<div class="summary-top">
				<span class="big">{progress.percent}%</span>
				<span class="summary-count">
					{progress.done} de {progress.total} completadas
					<span class="dim">· {counts.tasks} {counts.tasks === 1 ? 'tarea' : 'tareas'}, {counts.subtasks}
						{counts.subtasks === 1 ? 'subtarea' : 'subtareas'}{#if counts.events}, {counts.events}
							{counts.events === 1 ? 'evento' : 'eventos'} (no cuentan){/if}</span>
				</span>
			</div>
			<ProgressBar {progress} size="lg" label={false} />
			<p class="rule">
				Cada subtarea cuenta como 1. Una tarea con subtareas no cuenta por sí misma; una tarea sin subtareas cuenta como 1.
			</p>
		</section>

		<nav class="views" aria-label="Vistas">
			{#each VIEWS as v (v.id)}
				<a
					class="view-tab"
					class:active={view === v.id}
					aria-current={view === v.id ? 'page' : undefined}
					href={viewHref(current.id, v.id)}
					data-sveltekit-replacestate
					data-sveltekit-reset="false"
				>
					<Icon name={v.icon} size={15} />
					{v.label}
				</a>
			{/each}
		</nav>

		{#if view === 'notas'}
			{#key current.id}
				<div class="notes-view">
					<NoteEditor
						owner={{ type: 'project', id: current.id }}
						label="Notas del proyecto"
						placeholder="Contexto, decisiones, enlaces, cómo se resolvió… Escribe / para insertar bloques"
					/>
				</div>
			{/key}
		{:else if view === 'kanban'}
			<KanbanBoard projectId={current.id} />
		{:else if view === 'calendario'}
			<CalendarView projectId={current.id} />
		{:else}
			<TaskTable projectId={current.id} />
		{/if}
	</div>
{/if}

<style>
	.page {
		max-width: 1320px;
		margin: 0 auto;
		padding: 48px 40px 96px;
	}

	.head {
		margin-bottom: 24px;
	}

	.crumbs {
		display: flex;
		align-items: center;
		gap: 4px;
		margin: 0 0 8px -6px;
		font-size: 13px;
	}

	.crumb-area {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		padding: 2px 6px;
		border-radius: 5px;
		color: var(--text-muted);
		text-decoration: none;
	}

	a.crumb-area:hover {
		background: var(--bg-hover);
		color: var(--text);
	}

	.crumb-area.none {
		color: var(--text-faint);
	}

	/* El <select> va encima, transparente: se ve «Mover ›» y se abre la lista nativa. */
	.move {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 2px;
		padding: 2px 6px;
		border-radius: 5px;
		color: var(--text-faint);
	}

	.move:hover {
		background: var(--bg-hover);
		color: var(--text);
	}

	.move:focus-within {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}

	.move select {
		position: absolute;
		inset: 0;
		width: 100%;
		opacity: 0;
		cursor: pointer;
	}

	.title-row {
		display: flex;
		align-items: flex-start;
		gap: 16px;
	}

	.title-row :global(.project-title) {
		flex: 1;
		font-size: 34px;
		font-weight: 700;
		line-height: 1.2;
		letter-spacing: -0.01em;
	}

	.title-row .ghost-btn {
		margin-top: 6px;
		opacity: 0.7;
	}

	.title-row .ghost-btn:hover {
		opacity: 1;
	}

	.head :global(.project-description) {
		margin-top: 8px;
		color: var(--text-muted);
		line-height: 1.6;
	}

	.summary {
		display: grid;
		gap: 10px;
		max-width: 640px;
		margin-bottom: 28px;
		padding: 16px 18px;
		border: 1px solid var(--border);
		border-radius: 10px;
	}

	.summary-top {
		display: flex;
		align-items: baseline;
		gap: 12px;
		flex-wrap: wrap;
	}

	.big {
		font-size: 28px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		line-height: 1;
	}

	.summary-count {
		color: var(--text-muted);
	}

	.dim {
		color: var(--text-faint);
	}

	.rule {
		margin: 0;
		font-size: 12px;
		color: var(--text-faint);
	}

	.views {
		display: flex;
		gap: 4px;
		margin-bottom: 16px;
		border-bottom: 1px solid var(--border);
	}

	.notes-view {
		max-width: 760px;
		padding: 8px 0 0;
	}

	.view-tab {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-bottom: -1px;
		padding: 6px 10px 8px;
		border-bottom: 2px solid transparent;
		color: var(--text-muted);
		font-size: 14px;
		text-decoration: none;
	}

	.view-tab:hover {
		color: var(--text);
	}

	.view-tab.active {
		border-bottom-color: var(--text);
		color: var(--text);
		font-weight: 500;
	}

	.missing {
		display: grid;
		place-items: center;
		gap: 8px;
		height: 60vh;
		color: var(--text-muted);
		text-align: center;
	}

	@media (max-width: 860px) {
		.page {
			padding: 24px 16px 80px;
		}

		.title-row :global(.project-title) {
			font-size: 26px;
		}
	}
</style>
