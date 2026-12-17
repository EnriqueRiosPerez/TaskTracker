<script lang="ts">
	import {
		DEFAULT_DURATION,
		durationMinutes,
		formatDuration,
		fromMinutes,
		inTimeGrid,
		nextHour,
		placementOf,
		toMinutes,
		whenWithClose
	} from '#lib/domain/schedule.ts';
	import { formatClosed } from '#lib/domain/completion.ts';
	import type { Task } from '#lib/domain/types.ts';
	import { store, type TaskPatch } from '#lib/stores/app.svelte.ts';
	import { diffDays, todayKey } from '#lib/utils/dates.ts';
	import Icon from './Icon.svelte';
	import Popover from './Popover.svelte';

	let { task, placeholder = '' }: { task: Task; placeholder?: string } = $props();

	let open = $state(false);
	let p = $derived(placementOf(task));
	/** Lo que se muestra: las fechas planeadas; sin fin y ya completada, hasta el cierre. */
	let shown = $derived(whenWithClose({ ...task, status: store.statusOf(task) }));
	let timed = $derived(task.startTime !== null);
	let days = $derived(p ? diffDays(p.start, p.end) + 1 : 0);
	let overdue = $derived(
		task.kind === 'task' && !!task.dueDate && task.dueDate < todayKey() && store.statusOf(task) !== 'done'
	);

	const update = (patch: TaskPatch) => store.updateTask(task.id, patch);

	// Siempre inicio ≤ fin: si uno se cruza con el otro, el otro lo acompaña.
	function setStart(value: string) {
		const startDate = value || null;
		const dueDate = startDate && task.dueDate && startDate > task.dueDate ? startDate : task.dueDate;
		update({ startDate, dueDate });
	}

	function setEnd(value: string) {
		const dueDate = value || null;
		const startDate = dueDate && task.startDate && dueDate < task.startDate ? dueDate : task.startDate;
		update({ startDate, dueDate });
	}

	function setStartTime(value: string) {
		if (!value) return;
		// En un solo día se conserva la duración, como en Google Calendar.
		if (p && inTimeGrid(p)) {
			update({ startTime: value, endTime: fromMinutes(toMinutes(value) + p.endMin! - p.startMin!) });
		} else {
			update({ startTime: value });
		}
	}

	function setEndTime(value: string) {
		if (value) update({ endTime: value });
	}

	function setAllDay(allDay: boolean) {
		if (allDay) {
			update({ startTime: null, endTime: null });
			return;
		}
		const day = task.dueDate ?? task.startDate ?? todayKey();
		const start = day === todayKey() ? nextHour() : 9 * 60;
		update({ dueDate: day, startTime: fromMinutes(start), endTime: fromMinutes(start + DEFAULT_DURATION) });
	}

	function clear() {
		update({ startDate: null, dueDate: null, startTime: null, endTime: null });
		open = false;
	}
</script>

<Popover bind:open label="Fechas" width={330}>
	{#snippet trigger()}
		<button
			type="button"
			class="trigger"
			class:overdue
			aria-label="Editar fechas"
			title={shown.fromClose ? 'No tenía fecha de fin: se muestra hasta que se cerró' : undefined}
			onclick={() => (open = !open)}
		>
			{#if p}
				{shown.text}
				{#if shown.fromClose}<span class="closed-mark" aria-label="hasta el cierre">✓</span>{/if}
			{:else}
				<span class="placeholder">{placeholder}</span>
			{/if}
		</button>
	{/snippet}

	<div class="editor">
		<div class="field">
			<span>Inicio</span>
			<div class="pair" class:timed>
				<input
					type="date"
					aria-label="Fecha de inicio"
					value={task.startDate ?? (timed ? task.dueDate : null) ?? ''}
					onchange={(event) => setStart(event.currentTarget.value)}
				/>
				{#if timed}
					<input
						type="time"
						step="900"
						aria-label="Hora de inicio"
						value={task.startTime}
						onchange={(event) => setStartTime(event.currentTarget.value)}
					/>
				{/if}
			</div>
		</div>
		<div class="field">
			<span>Fin {#if task.kind === 'task'}<small>· fecha límite</small>{/if}</span>
			<div class="pair" class:timed>
				<input
					type="date"
					aria-label="Fecha de fin"
					value={task.dueDate ?? ''}
					onchange={(event) => setEnd(event.currentTarget.value)}
				/>
				{#if timed}
					<input
						type="time"
						step="900"
						aria-label="Hora de fin"
						value={task.endTime}
						onchange={(event) => setEndTime(event.currentTarget.value)}
					/>
				{/if}
			</div>
		</div>

		<label class="all-day">
			<input type="checkbox" checked={!timed} onchange={(event) => setAllDay(event.currentTarget.checked)} />
			Todo el día
		</label>

		{#if shown.fromClose && task.completedAt}
			<p class="closed-note">
				Completada sin fecha de fin: en el calendario y en la tabla se ve hasta su cierre ({formatClosed(task.completedAt)}).
				La fecha de fin sigue vacía.
			</p>
		{/if}

		<p class="summary">
			{#if !p}
				Sin fechas: no aparece en el calendario.
			{:else if timed}
				{formatDuration(durationMinutes(p))}{#if inTimeGrid(p)}&nbsp;· en la vista Semana se ve en su horario{/if}
			{:else if days > 1}
				{days} días · se verá como una barra en el calendario
			{:else if !shown.fromClose}
				Un día. Agrega inicio y fin para que abarque varios días.
			{/if}
		</p>

		<button type="button" class="ghost-btn danger clear" onclick={clear} disabled={!p}>
			<Icon name="x" size={13} /> Quitar fechas
		</button>
	</div>
</Popover>

<style>
	.trigger {
		width: 100%;
		min-height: 28px;
		padding: 4px 6px;
		border: 0;
		border-radius: 4px;
		background: transparent;
		font-size: 13px;
		font-variant-numeric: tabular-nums;
		text-align: left;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.trigger:hover {
		background: var(--bg-hover);
	}

	.trigger.overdue {
		color: var(--danger);
	}

	.placeholder {
		color: var(--text-faint);
	}

	.closed-mark {
		margin-left: 4px;
		color: var(--success);
		font-size: 12px;
	}

	.closed-note {
		margin: 0;
		padding: 6px 8px;
		border-radius: 6px;
		background: var(--bg-subtle);
		font-size: 12px;
		color: var(--text-muted);
	}

	.editor {
		display: grid;
		gap: 10px;
		padding: 12px;
	}

	.field {
		display: grid;
		gap: 4px;
		font-size: 12px;
		color: var(--text-muted);
	}

	small {
		color: var(--text-faint);
		font-size: 11px;
	}

	.pair {
		display: grid;
		gap: 6px;
	}

	.pair.timed {
		grid-template-columns: minmax(0, 1fr) 124px;
	}

	.pair input {
		min-width: 0;
		padding: 5px 8px;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: var(--bg);
		font-size: 13px;
		font-variant-numeric: tabular-nums;
	}

	.all-day {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
		cursor: pointer;
	}

	.all-day input {
		margin: 0;
		accent-color: var(--accent);
	}

	.summary {
		margin: 0;
		font-size: 12px;
		color: var(--text-faint);
	}

	.clear {
		justify-self: start;
		font-size: 12px;
	}

	.clear:disabled {
		opacity: 0.4;
		pointer-events: none;
	}
</style>
