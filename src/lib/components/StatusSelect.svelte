<script lang="ts">
	import { STATUS_LABEL, TASK_STATUSES, type Task, type TaskStatus } from '#lib/domain/types.ts';
	import { store } from '#lib/stores/app.svelte.ts';

	let { task }: { task: Task } = $props();

	let status = $derived(store.statusOf(task));
	let automatic = $derived(store.hasSubtasks(task));
</script>

{#if automatic}
	<span class="pill {status}" title="Se calcula automáticamente a partir de sus subtareas">
		<span class="dot"></span>
		{STATUS_LABEL[status]}
		<span class="auto">auto</span>
	</span>
{:else}
	<label class="pill {status} selectable">
		<span class="dot"></span>
		<span class="sr-only">Estado</span>
		<select
			value={status}
			onchange={(event) => store.setStatus(task.id, event.currentTarget.value as TaskStatus)}
		>
			{#each TASK_STATUSES as option (option)}
				<option value={option}>{STATUS_LABEL[option]}</option>
			{/each}
		</select>
	</label>
{/if}

<style>
	.pill {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 22px;
		padding: 0 8px;
		border-radius: 999px;
		font-size: 12px;
		white-space: nowrap;
		background: var(--pill-bg);
		--dot: var(--pill-dot);
	}

	.pending {
		--pill-bg: var(--status-pending-bg);
		--pill-dot: var(--status-pending-dot);
	}

	.in_progress {
		--pill-bg: var(--status-progress-bg);
		--pill-dot: var(--status-progress-dot);
	}

	.done {
		--pill-bg: var(--status-done-bg);
		--pill-dot: var(--status-done-dot);
	}

	.dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--dot);
	}

	.auto {
		margin-left: 2px;
		padding: 0 4px;
		border-radius: 3px;
		background: var(--bg-hover);
		color: var(--text-muted);
		font-size: 10px;
		letter-spacing: 0.02em;
		text-transform: uppercase;
	}

	.selectable {
		cursor: pointer;
	}

	.selectable:hover {
		filter: brightness(0.96);
	}

	select {
		appearance: none;
		margin: 0;
		padding: 0;
		border: 0;
		outline: 0;
		background: transparent;
		font-size: 12px;
		cursor: pointer;
	}

	.selectable:focus-within {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}

	option {
		background: var(--bg-elevated);
		color: var(--text);
	}
</style>
