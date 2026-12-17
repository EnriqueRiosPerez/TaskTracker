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
	import Popover from '#lib/components/Popover.svelte';
	import ProgressBar from '#lib/components/ProgressBar.svelte';
	import ProjectCard from '#lib/components/ProjectCard.svelte';
	import TaskTable from '#lib/components/TaskTable.svelte';
	import { TAG_COLORS, type Area, type ID, type TagColor } from '#lib/domain/types.ts';
	import { store } from '#lib/stores/app.svelte.ts';
	import { ui } from '#lib/stores/ui.svelte.ts';

	const VIEWS: { id: 'tabla' | 'kanban' | 'calendario' | 'notas'; label: string; icon: IconName }[] = [
		{ id: 'tabla', label: 'Tabla', icon: 'table' },
		{ id: 'kanban', label: 'Kanban', icon: 'kanban' },
		{ id: 'calendario', label: 'Calendario', icon: 'calendar' },
		{ id: 'notas', label: 'Notas', icon: 'page' }
	];

	const COLOR_LABEL: Record<TagColor, string> = {
		gray: 'Gris',
		brown: 'Café',
		orange: 'Naranja',
		yellow: 'Amarillo',
		green: 'Verde',
		blue: 'Azul',
		purple: 'Morado',
		pink: 'Rosa',
		red: 'Rojo'
	};

	let area = $derived(store.area(page.params.id));
	let projects = $derived(area ? store.projectsOf(area.id) : []);
	let progress = $derived(store.progressOfArea(area?.id ?? null));
	let stats = $derived(area ? store.areaStats(area.id) : { projects: 0, completed: 0 });
	let view = $derived(VIEWS.find((v) => v.id === page.url.searchParams.get('vista'))?.id ?? 'tabla');
	/** Sin proyectos solo hay notas. */
	let shownView = $derived(projects.length > 0 ? view : 'notas');
	let tabs = $derived(projects.length > 0 ? VIEWS : VIEWS.filter((v) => v.id === 'notas'));
	let colorOpen = $state(false);

	function viewHref(areaId: ID, id: (typeof VIEWS)[number]['id']) {
		const base = resolve('/area/[id]', { id: areaId });
		return id === 'tabla' ? base : `${base}?vista=${id}`;
	}

	function setColor(areaId: ID, color: TagColor) {
		store.updateArea(areaId, { color });
		colorOpen = false;
	}

	async function newProject(areaId: ID) {
		const project = await store.createProject('', areaId);
		ui.focusId = project.id;
		await goto(resolve('/proyecto/[id]', { id: project.id }));
	}

	async function removeArea(current: Area) {
		const count = store.projectsOf(current.id).length;
		const detail =
			count === 0
				? ''
				: `\n\n${count === 1 ? 'Su proyecto pasará' : `Sus ${count} proyectos pasarán`} a «Sin área»; no se borra ningún proyecto ni tarea.`;
		if (!confirm(`¿Eliminar el área "${current.name || 'Sin título'}"?${detail}`)) return;
		await goto(resolve('/'));
		await store.deleteArea(current.id);
	}
</script>

<svelte:head>
	<title>{area ? area.name || 'Sin título' : 'Área'} · TaskTracker</title>
</svelte:head>

{#if !area}
	<div class="missing">
		<p>Esta área no existe o fue eliminada.</p>
		<a href={resolve('/')}>Volver al inicio</a>
	</div>
{:else}
	{@const current = area}
	<div class="page">
		<header class="head">
			<p class="kicker">Área de trabajo</p>
			<div class="title-row">
				<Popover bind:open={colorOpen} label="Color del área" width={196}>
					{#snippet trigger()}
						<button
							type="button"
							class="badge-btn"
							aria-label="Cambiar el color del área"
							title="Cambiar color"
							onclick={() => (colorOpen = !colorOpen)}
						>
							<AreaBadge area={current} size={34} />
						</button>
					{/snippet}
					<div class="swatches">
						{#each TAG_COLORS as color (color)}
							<button
								type="button"
								class="swatch"
								aria-label={COLOR_LABEL[color]}
								aria-pressed={current.color === color}
								title={COLOR_LABEL[color]}
								style:--sw-bg="var(--tag-{color}-bg)"
								style:--sw-fg="var(--tag-{color}-fg)"
								onclick={() => setColor(current.id, color)}
							>
								{#if current.color === color}<Icon name="check" size={14} />{/if}
							</button>
						{/each}
					</div>
				</Popover>
				<EditableText
					class="area-title"
					value={current.name}
					placeholder="Sin título"
					label="Nombre del área"
					focusKey={current.id}
					onCommit={(name) => store.updateArea(current.id, { name })}
				/>
				<button type="button" class="ghost-btn danger" onclick={() => removeArea(current)}>
					<Icon name="trash" size={14} /> Eliminar
				</button>
			</div>
			<EditableText
				class="area-description"
				multiline
				value={current.description}
				placeholder="Agrega una descripción…"
				label="Descripción del área"
				onCommit={(description) => store.updateArea(current.id, { description })}
			/>
		</header>

		<section class="summary" aria-label="Avance del área">
			<div class="summary-top">
				<span class="big">{progress.percent}%</span>
				<span class="summary-count">
					{progress.done} de {progress.total} completadas
					<span class="dim"
						>· {stats.projects} {stats.projects === 1 ? 'proyecto' : 'proyectos'}{#if stats.projects > 0}, {stats.completed}
							{stats.completed === 1 ? 'completado' : 'completados'}{/if}</span
					>
				</span>
			</div>
			<ProgressBar {progress} size="lg" label={false} />
			<p class="rule">
				Suma las unidades de trabajo de todos sus proyectos (no promedia porcentajes): un proyecto con más subtareas pesa más.
			</p>
		</section>

		<section class="projects" aria-label="Proyectos del área">
			<h2>Proyectos <span class="count">{projects.length}</span></h2>
			<div class="grid">
				{#each projects as project (project.id)}
					<ProjectCard {project} />
				{/each}
				<button type="button" class="card-new" onclick={() => newProject(current.id)}>
					<Icon name="plus" size={16} /> Nuevo proyecto
				</button>
			</div>
		</section>

		<nav class="views" aria-label="Vistas">
			{#each tabs as v (v.id)}
				<a
					class="view-tab"
					class:active={shownView === v.id}
					aria-current={shownView === v.id ? 'page' : undefined}
					href={viewHref(current.id, v.id)}
					data-sveltekit-replacestate
					data-sveltekit-reset="false"
				>
					<Icon name={v.icon} size={15} />
					{v.label}
				</a>
			{/each}
		</nav>

		{#if shownView === 'notas'}
			{#key current.id}
				<div class="notes-view">
					<NoteEditor
						owner={{ type: 'area', id: current.id }}
						label="Notas del área"
						placeholder="Objetivos, acuerdos, referencias del área… Escribe / para insertar bloques"
					/>
				</div>
			{/key}
		{:else}
			{#if shownView === 'kanban'}
				<KanbanBoard areaId={current.id} />
			{:else if shownView === 'calendario'}
				<CalendarView areaId={current.id} />
			{:else}
				<div class="tables">
					{#each projects as project (project.id)}
						<section class="project-block" aria-label={project.name || 'Sin título'}>
							<header class="block-head">
								<a class="block-title" href={resolve('/proyecto/[id]', { id: project.id })}>
									<Icon name="page" size={15} />
									<span>{project.name || 'Sin título'}</span>
								</a>
								<span class="block-progress">
									<ProgressBar progress={store.progressOfProject(project.id)} size="sm" />
								</span>
							</header>
							<TaskTable projectId={project.id} />
						</section>
					{/each}
				</div>
			{/if}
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

	.kicker {
		margin: 0 0 8px;
		font-size: 12px;
		font-weight: 500;
		color: var(--text-faint);
	}

	.title-row {
		display: flex;
		align-items: center;
		gap: 12px;
	}

	.badge-btn {
		display: grid;
		padding: 2px;
		border: 0;
		border-radius: 10px;
		background: transparent;
	}

	.badge-btn:hover {
		background: var(--bg-hover);
	}

	.title-row :global(.area-title) {
		flex: 1;
		font-size: 34px;
		font-weight: 700;
		line-height: 1.2;
		letter-spacing: -0.01em;
	}

	.title-row .ghost-btn {
		opacity: 0.7;
	}

	.title-row .ghost-btn:hover {
		opacity: 1;
	}

	.head :global(.area-description) {
		margin-top: 8px;
		color: var(--text-muted);
		line-height: 1.6;
	}

	.swatches {
		display: grid;
		grid-template-columns: repeat(5, 28px);
		gap: 8px;
		padding: 12px;
	}

	.swatch {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		padding: 0;
		border: 0;
		border-radius: 7px;
		background: var(--sw-bg);
		color: var(--sw-fg);
	}

	.swatch:hover,
	.swatch[aria-pressed='true'] {
		box-shadow: 0 0 0 2px var(--bg-elevated), 0 0 0 4px var(--border-strong);
	}

	.summary {
		display: grid;
		gap: 10px;
		max-width: 640px;
		margin-bottom: 32px;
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

	.projects {
		margin-bottom: 36px;
	}

	h2 {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0 0 12px;
		font-size: 14px;
		font-weight: 600;
		color: var(--text-muted);
	}

	.count {
		font-weight: 400;
		color: var(--text-faint);
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
		gap: 12px;
	}

	.card-new {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		min-height: 120px;
		border: 1px dashed var(--border-strong);
		border-radius: 10px;
		background: transparent;
		color: var(--text-muted);
	}

	.card-new:hover {
		background: var(--bg-subtle);
		color: var(--text);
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

	.tables {
		display: grid;
		gap: 32px;
	}

	.block-head {
		display: flex;
		align-items: center;
		gap: 16px;
		margin-bottom: 4px;
	}

	.block-title {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		padding: 2px 6px;
		margin-left: -6px;
		border-radius: 5px;
		font-weight: 600;
		text-decoration: none;
	}

	.block-title:hover {
		background: var(--bg-hover);
	}

	.block-title span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.block-progress {
		width: 160px;
		flex: none;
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

		.title-row :global(.area-title) {
			font-size: 26px;
		}
	}
</style>
