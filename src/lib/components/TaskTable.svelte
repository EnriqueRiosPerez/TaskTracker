<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import type { ID } from '#lib/domain/types.ts';
	import { newEventWhen, store } from '#lib/stores/app.svelte.ts';
	import { ui } from '#lib/stores/ui.svelte.ts';
	import Icon from './Icon.svelte';
	import TaskRow from './TaskRow.svelte';

	let { projectId }: { projectId: ID } = $props();

	let roots = $derived(store.rootTasks(projectId));
	const collapsed = new SvelteSet<string>();

	async function addTask() {
		const task = await store.createTask(projectId);
		ui.focusId = task.id;
	}

	/** Junta o evento externo: hoy a la siguiente hora; no cuenta para el avance. */
	async function addEvent() {
		const task = await store.createTask(projectId, null, '', { kind: 'event', ...newEventWhen() });
		ui.focusId = task.id;
	}

	async function addSubtask(parentId: ID) {
		collapsed.delete(parentId);
		const subtask = await store.createTask(projectId, parentId);
		ui.focusId = subtask.id;
	}

	function toggle(taskId: ID) {
		if (collapsed.has(taskId)) collapsed.delete(taskId);
		else collapsed.add(taskId);
	}
</script>

<div class="table-wrap">
	<div class="table" role="table" aria-label="Tareas del proyecto">
		<div class="row head-row" role="row">
			<span role="columnheader" class="first-col">Nombre</span>
			<span role="columnheader">Etiquetas</span>
			<span role="columnheader">Estado</span>
			<span role="columnheader">Avance</span>
			<span role="columnheader">Asignado</span>
			<span role="columnheader">Fechas</span>
			<span role="columnheader">Cerrada</span>
			<span role="columnheader"><span class="sr-only">Acciones</span></span>
		</div>

		{#each roots as task (task.id)}
			{@const expanded = !collapsed.has(task.id)}
			{@const subtasks = store.subtasks(task.id)}
			<TaskRow {task} {expanded} onToggleExpand={() => toggle(task.id)} onAddSubtask={() => addSubtask(task.id)} />
			{#if expanded && subtasks.length > 0}
				{#each subtasks as subtask (subtask.id)}
					<TaskRow task={subtask} depth={1} />
				{/each}
				<button type="button" class="add-row sub" onclick={() => addSubtask(task.id)}>
					<Icon name="plus" size={14} /> Nueva subtarea
				</button>
			{/if}
		{:else}
			<p class="no-tasks">Este proyecto aún no tiene tareas.</p>
		{/each}

		<div class="add-bar">
			<button type="button" class="add-row" onclick={addTask}>
				<Icon name="plus" size={14} /> Nueva tarea
			</button>
			<button type="button" class="add-row" onclick={addEvent} title="Junta o evento externo: no cuenta para el avance">
				<Icon name="event" size={14} /> Nuevo evento
			</button>
		</div>
	</div>
</div>

<style>
	.table-wrap {
		--task-cols: minmax(260px, 1fr) 170px 144px 130px 150px 176px 176px 36px;
		overflow-x: auto;
		margin: 0 -8px;
		padding: 0 8px;
	}

	.table {
		min-width: 1242px;
	}

	.row {
		display: grid;
		grid-template-columns: var(--task-cols);
		align-items: center;
	}

	.head-row {
		min-height: 34px;
		border-bottom: 1px solid var(--border);
		font-size: 12px;
		color: var(--text-muted);
	}

	.head-row > span {
		padding: 0 12px;
	}

	.head-row > .first-col {
		padding-left: 62px;
	}

	.add-row {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		min-height: 36px;
		padding: 0 12px;
		border: 0;
		border-bottom: 1px solid var(--border);
		background: transparent;
		color: var(--text-faint);
		text-align: left;
	}

	.add-row:hover {
		background: var(--bg-hover);
		color: var(--text-muted);
	}

	.add-bar {
		display: flex;
		border-bottom: 1px solid var(--border);
	}

	.add-bar .add-row {
		width: auto;
		border-bottom: 0;
	}

	.add-row.sub {
		padding-left: 62px;
		min-height: 32px;
		font-size: 13px;
	}

	.no-tasks {
		margin: 0;
		padding: 16px 12px;
		border-bottom: 1px solid var(--border);
		color: var(--text-faint);
	}
</style>
