<script lang="ts">
	import {
		elapsedMinutes,
		formatClosed,
		formatElapsed,
		fromLocalInput,
		timeliness,
		toLocalInput
	} from '#lib/domain/completion.ts';
	import type { Task } from '#lib/domain/types.ts';
	import { store } from '#lib/stores/app.svelte.ts';

	/** Fecha de cierre de una tarea completada: editable sin subtareas; AUTO con subtareas. */
	let { task }: { task: Task } = $props();

	let editable = $derived(store.canEditCompletedAt(task));
	let elapsed = $derived(elapsedMinutes(task));
	let onTime = $derived(timeliness(task));
	let error = $state<string | null>(null);
	/** Tope del campo: ahora (se recalcula al enfocarlo). */
	let max = $state(toLocalInput(new Date().toISOString()));

	async function onChange(event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget;
		const iso = fromLocalInput(input.value);
		if (!iso) {
			input.value = task.completedAt ? toLocalInput(task.completedAt) : '';
			error = 'Elige fecha y hora.';
			return;
		}
		error = await store.setCompletedAt(task.id, iso);
		if (error && task.completedAt) input.value = toLocalInput(task.completedAt);
	}
</script>

<div class="closed">
	<div class="line">
		{#if editable && task.completedAt}
			<input
				type="datetime-local"
				aria-label="Fecha y hora de cierre"
				value={toLocalInput(task.completedAt)}
				{max}
				onfocus={() => (max = toLocalInput(new Date().toISOString()))}
				onchange={onChange}
			/>
			{#if task.completedAtEdited}
				<span class="tag edited" title="Se corrigió a mano; la automática era cuando la marcaste como completada">editada</span>
			{/if}
		{:else if task.completedAt}
			<span class="value">{formatClosed(task.completedAt)}</span>
			<span class="tag" title="Es la fecha de su última subtarea cerrada">AUTO</span>
		{/if}
	</div>
	{#if error}
		<p class="error" role="alert">{error}</p>
	{:else}
		<p class="note">
			{#if elapsed !== null}<span>Tardó {formatElapsed(elapsed)}</span>{/if}
			{#if onTime?.kind === 'on_time'}
				<span class="ok">a tiempo</span>
			{:else if onTime?.kind === 'late'}
				<span class="late">{onTime.by} tarde</span>
			{/if}
			{#if !editable}<span class="hint">de su última subtarea cerrada</span>{/if}
		</p>
	{/if}
</div>

<style>
	.closed {
		display: grid;
		gap: 2px;
		padding: 2px 0;
	}

	.line {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 28px;
	}

	input {
		padding: 3px 6px;
		border: 0;
		border-radius: 4px;
		background: transparent;
		color: var(--text);
		font-size: 14px;
		font-variant-numeric: tabular-nums;
		cursor: pointer;
	}

	input:hover,
	input:focus {
		background: var(--bg-hover);
	}

	.value {
		padding: 0 6px;
		font-variant-numeric: tabular-nums;
	}

	.tag {
		padding: 0 5px;
		border-radius: 4px;
		background: var(--bg-hover);
		color: var(--text-faint);
		font-size: 10px;
		font-weight: 600;
		letter-spacing: 0.04em;
		line-height: 16px;
		text-transform: uppercase;
	}

	.tag.edited {
		background: var(--tag-yellow-bg);
		color: var(--tag-yellow-fg);
		text-transform: none;
		letter-spacing: 0;
		font-size: 11px;
	}

	.note,
	.error {
		margin: 0;
		padding: 0 6px;
		font-size: 12px;
		color: var(--text-muted);
	}

	.note {
		display: flex;
		flex-wrap: wrap;
		gap: 0 6px;
	}

	.note span + span::before {
		content: '·';
		margin-right: 6px;
		color: var(--text-faint);
	}

	.ok {
		color: var(--success);
	}

	.late,
	.error {
		color: var(--danger);
	}

	.hint {
		color: var(--text-faint);
	}
</style>
