<script lang="ts">
	import { STATUS_LABEL, TASK_STATUSES, type ID, type Task, type TaskStatus } from '#lib/domain/types.ts';
	import { store } from '#lib/stores/app.svelte.ts';
	import { ui } from '#lib/stores/ui.svelte.ts';
	import CreateInSelect from './CreateInSelect.svelte';
	import Icon from './Icon.svelte';
	import KanbanCard from './KanbanCard.svelte';
	import StatusBadge from './StatusBadge.svelte';

	/** Un proyecto, o un área (las tarjetas de todos sus proyectos). */
	let { projectId, areaId }: { projectId?: ID; areaId?: ID } = $props();

	let areaProjects = $derived(areaId ? store.projectsOf(areaId) : []);
	let chosen = $state<ID | null>(null);
	/** Dónde se crean las tarjetas nuevas: el proyecto, o el elegido en «Crear en» (vista de área). */
	let createIn = $derived(
		projectId ?? (areaProjects.find((p) => p.id === chosen) ?? areaProjects[0])?.id ?? null
	);

	/**
	 * tasks: una tarjeta por tarea (las subtareas van dentro como checklist).
	 * units: una tarjeta por unidad de trabajo (subtareas y tareas sin subtareas).
	 */
	let mode = $state<'tasks' | 'units'>('tasks');
	// Los eventos no tienen estado: no van en el tablero.
	let cards = $derived.by(() => {
		if (mode === 'units') return areaId ? store.areaWorkUnits(areaId) : store.workUnits(projectId ?? '');
		const roots = areaId ? store.areaRootTasks(areaId) : store.rootTasks(projectId ?? '');
		return roots.filter((t) => t.kind === 'task');
	});
	let columns = $derived(
		TASK_STATUSES.map((status) => ({
			status,
			cards: cards.filter((task) => store.statusOf(task) === status)
		}))
	);

	let dragging = $state<Task | null>(null);
	let over = $state<TaskStatus | null>(null);

	function allowed(status: TaskStatus) {
		return !!dragging && store.canMoveToStatus(dragging, status);
	}

	function onDragOver(event: DragEvent, status: TaskStatus) {
		if (!allowed(status)) return; // sin preventDefault → el navegador muestra «no permitido»
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
		over = status;
	}

	function onDragLeave(event: DragEvent & { currentTarget: HTMLElement }) {
		if (!event.currentTarget.contains(event.relatedTarget as Node | null)) over = null;
	}

	async function onDrop(event: DragEvent, status: TaskStatus) {
		event.preventDefault();
		const task = dragging;
		dragging = null;
		over = null;
		if (!task || store.statusOf(task) === status) return;

		if (status === 'pending' && store.hasSubtasks(task)) {
			const { done } = store.progressOfTask(task);
			if (done > 0 && !confirm(`Se reabrirán ${done} subtarea(s) completada(s) de "${task.title || 'Sin título'}". ¿Continuar?`)) {
				return;
			}
		}
		await store.moveToStatus(task.id, status);
	}

	async function addCard(status: TaskStatus) {
		if (!createIn) return;
		const task = await store.createTask(createIn, null, '', { status });
		ui.focusId = task.id;
		ui.openTaskId = task.id;
	}
</script>

<div class="toolbar">
	<div class="segmented" role="group" aria-label="Tarjetas del tablero">
		<button type="button" aria-pressed={mode === 'tasks'} onclick={() => (mode = 'tasks')}>Tareas</button>
		<button type="button" aria-pressed={mode === 'units'} onclick={() => (mode = 'units')}>Subtareas</button>
	</div>
	<p class="hint">
		{#if mode === 'tasks'}
			Una tarea con subtareas cambia de columna sola al cerrar sus subtareas.
		{:else}
			Cada tarjeta es una unidad de trabajo: subtareas y tareas sin subtareas.
		{/if}
	</p>
	{#if areaId}
		<div class="toolbar-end">
			<CreateInSelect projects={areaProjects} value={createIn} onChange={(id) => (chosen = id)} />
		</div>
	{/if}
</div>

<div class="board">
	{#each columns as column (column.status)}
		<section
			class="column"
			class:over={over === column.status}
			class:blocked={!!dragging && !allowed(column.status)}
			aria-label="Columna {STATUS_LABEL[column.status]}"
			ondragover={(event) => onDragOver(event, column.status)}
			ondragleave={onDragLeave}
			ondrop={(event) => onDrop(event, column.status)}
		>
			<header class="column-head">
				<StatusBadge status={column.status} />
				<span class="count">{column.cards.length}</span>
			</header>

			{#if !!dragging && !allowed(column.status)}
				<p class="blocked-note">Las tareas con subtareas pasan a «En progreso» solas.</p>
			{/if}

			<div class="cards">
				{#each column.cards as task (task.id)}
					<KanbanCard
						{task}
						showParent={mode === 'units'}
						showProject={!!areaId}
						dragging={dragging?.id === task.id}
						onDragStart={() => (dragging = task)}
						onDragEnd={() => {
							dragging = null;
							over = null;
						}}
					/>
				{/each}
			</div>

			{#if createIn}
				<button type="button" class="add" onclick={() => addCard(column.status)}>
					<Icon name="plus" size={14} /> Nueva tarea
				</button>
			{/if}
		</section>
	{/each}
</div>

<style>
	.toolbar {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px 16px;
		margin-bottom: 14px;
	}

	.hint {
		margin: 0;
		font-size: 12px;
		color: var(--text-faint);
	}

	.toolbar-end {
		margin-left: auto;
	}

	.board {
		display: grid;
		grid-template-columns: repeat(3, minmax(260px, 1fr));
		gap: 12px;
		overflow-x: auto;
		margin: 0 -8px;
		padding: 0 8px 8px;
	}

	.column {
		display: flex;
		flex-direction: column;
		gap: 8px;
		min-height: 220px;
		padding: 8px;
		border-radius: 10px;
		background: var(--bg-subtle);
		outline: 2px dashed transparent;
		outline-offset: -2px;
		transition:
			background 0.12s,
			outline-color 0.12s,
			opacity 0.12s;
	}

	.column.over {
		background: var(--accent-soft);
		outline-color: var(--accent);
	}

	.column.blocked {
		opacity: 0.55;
	}

	.column-head {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 2px 4px 4px;
	}

	.count {
		font-size: 12px;
		font-variant-numeric: tabular-nums;
		color: var(--text-faint);
	}

	.blocked-note {
		margin: 0 4px;
		font-size: 12px;
		color: var(--text-muted);
	}

	.cards {
		display: grid;
		gap: 8px;
	}

	.add {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 6px 8px;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: var(--text-faint);
		font-size: 13px;
		text-align: left;
	}

	.add:hover {
		background: var(--bg-hover);
		color: var(--text-muted);
	}
</style>
