<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Project } from '#lib/domain/types.ts';
	import { store } from '#lib/stores/app.svelte.ts';
	import Icon from './Icon.svelte';
	import ProgressBar from './ProgressBar.svelte';

	let { project }: { project: Project } = $props();

	let progress = $derived(store.progressOfProject(project.id));
	let counts = $derived(store.countTasks(project.id));
</script>

<a class="project-card" href={resolve('/proyecto/[id]', { id: project.id })}>
	<span class="title">
		<Icon name="page" size={16} />
		<span class="name">{project.name || 'Sin título'}</span>
	</span>
	<ProgressBar {progress} size="lg" />
	<span class="meta">
		{progress.done} de {progress.total} completadas · {counts.tasks}
		{counts.tasks === 1 ? 'tarea' : 'tareas'}, {counts.subtasks}
		{counts.subtasks === 1 ? 'subtarea' : 'subtareas'}
	</span>
</a>

<style>
	.project-card {
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-height: 120px;
		padding: 16px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--bg);
		color: inherit;
		text-decoration: none;
		transition:
			background 0.12s,
			border-color 0.12s;
	}

	.project-card:hover {
		border-color: var(--border-strong);
		background: var(--bg-subtle);
	}

	.title {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		font-weight: 600;
	}

	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.meta {
		margin-top: auto;
		font-size: 12px;
		color: var(--text-muted);
	}
</style>
