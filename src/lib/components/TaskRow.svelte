<script lang="ts">
	import { elapsedMinutes, formatClosed, formatElapsed, timeliness } from '#lib/domain/completion.ts';
	import type { Task } from '#lib/domain/types.ts';
	import { store } from '#lib/stores/app.svelte.ts';
	import { ui } from '#lib/stores/ui.svelte.ts';
	import AssigneePicker from './AssigneePicker.svelte';
	import Checkbox from './Checkbox.svelte';
	import DateRange from './DateRange.svelte';
	import EditableText from './EditableText.svelte';
	import Icon from './Icon.svelte';
	import ProgressBar from './ProgressBar.svelte';
	import StatusSelect from './StatusSelect.svelte';
	import TagPicker from './TagPicker.svelte';

	let {
		task,
		depth = 0,
		expanded = true,
		onToggleExpand,
		onAddSubtask
	}: {
		task: Task;
		depth?: number;
		expanded?: boolean;
		onToggleExpand?: () => void;
		onAddSubtask?: () => void;
	} = $props();

	let isEvent = $derived(task.kind === 'event');
	let isParent = $derived(store.hasSubtasks(task));
	let status = $derived(store.statusOf(task));
	let progress = $derived(store.progressOfTask(task));
	let subtaskCount = $derived(store.subtasks(task.id).length);
	let imageCount = $derived(store.imageCount(task.id));

	/** Cierre: fecha, lo que tardó y si fue a tiempo (solo completadas). */
	let closed = $derived.by(() => {
		if (isEvent || status !== 'done' || !task.completedAt) return null;
		const elapsed = elapsedMinutes(task);
		const onTime = timeliness(task);
		const when = formatClosed(task.completedAt);
		// Primero si fue a tiempo (lo más importante), luego lo que tardó.
		const meta = [
			onTime?.kind === 'on_time' && 'a tiempo',
			onTime?.kind === 'late' && `${onTime.by} tarde`,
			elapsed !== null && `tardó ${formatElapsed(elapsed)}`
		]
			.filter(Boolean)
			.join(' · ');
		return {
			when,
			meta,
			late: onTime?.kind === 'late',
			edited: task.completedAtEdited,
			title: [
				`Cerrada ${when}${task.completedAtEdited ? ' (corregida a mano)' : ''}`,
				elapsed !== null && `tardó ${formatElapsed(elapsed)}`,
				onTime?.kind === 'on_time' && 'a tiempo',
				onTime?.kind === 'late' && `${onTime.by} tarde`,
				isParent ? 'fecha de su última subtarea' : 'clic para corregir'
			]
				.filter(Boolean)
				.join(' · ')
		};
	});

	function remove() {
		const message = isEvent
			? `¿Eliminar el evento "${task.title || 'Sin título'}"?`
			: isParent
			? `¿Eliminar "${task.title || 'Sin título'}" y sus ${subtaskCount} subtareas?`
			: `¿Eliminar "${task.title || 'Sin título'}"?`;
		if (confirm(message)) store.deleteTask(task.id);
	}
</script>

<div class="row" class:sub={depth > 0} class:done={!isEvent && status === 'done'} class:event={isEvent} role="row">
	<div class="cell title-cell" role="cell" style:padding-left="{4 + depth * 28}px">
		{#if depth === 0}
			<button
				type="button"
				class="icon-btn expander"
				class:invisible={!isParent}
				class:expanded
				aria-label={expanded ? 'Ocultar subtareas' : 'Mostrar subtareas'}
				aria-expanded={expanded}
				tabindex={isParent ? 0 : -1}
				onclick={onToggleExpand}
			>
				<Icon name="chevron" size={14} />
			</button>
		{/if}

		{#if isEvent}
			<span class="kind-icon" title="Evento: no cuenta para el avance"><Icon name="event" size={15} /></span>
		{:else}
		<Checkbox
			checked={status === 'done'}
			indeterminate={isParent && progress.done > 0}
			label={isParent
				? status === 'done'
					? 'Reabrir todas las subtareas'
					: 'Completar todas las subtareas'
				: status === 'done'
					? 'Marcar como pendiente'
					: 'Marcar como completada'}
			onToggle={() => store.toggleDone(task.id)}
		/>
		{/if}

		<div class="title">
			<EditableText
				value={task.title}
				placeholder={isEvent ? 'Nombre del evento' : 'Sin título'}
				label="Título de la tarea"
				focusKey={task.id}
				onCommit={(title) => store.updateTask(task.id, { title })}
			/>
		</div>

		{#if isParent}
			<span class="count" title="Subtareas completadas">{progress.done}/{progress.total}</span>
		{/if}
		{#if imageCount}
			<button
				type="button"
				class="count images"
				title="{imageCount} {imageCount === 1 ? 'imagen' : 'imágenes'} · abrir"
				aria-label="{imageCount} {imageCount === 1 ? 'imagen' : 'imágenes'}, abrir detalle"
				onclick={() => (ui.openTaskId = task.id)}
			>
				<Icon name="image" size={13} />{imageCount}
			</button>
		{/if}

		<div class="hover-actions">
			{#if depth === 0 && !isEvent}
				<button type="button" class="ghost-btn small" onclick={onAddSubtask} title="Agregar subtarea">
					<Icon name="plus" size={13} /> Subtarea
				</button>
			{/if}
			<button type="button" class="ghost-btn small" onclick={() => (ui.openTaskId = task.id)} title="Abrir detalle">
				<Icon name="open" size={13} /> Abrir
			</button>
		</div>
	</div>

	<div class="cell" role="cell"><TagPicker {task} /></div>
	<div class="cell" role="cell">
		{#if isEvent}
			<span class="event-pill"><Icon name="event" size={12} /> Evento</span>
		{:else}
			<StatusSelect {task} />
		{/if}
	</div>
	<div class="cell" role="cell">
		{#if isEvent}
			<span class="unit" title="Los eventos no cuentan para el avance del proyecto">No cuenta</span>
		{:else if isParent}
			<ProgressBar {progress} size="sm" />
		{:else}
			<span class="unit" title="Sin subtareas: cuenta como 1 unidad del proyecto">1 unidad</span>
		{/if}
	</div>
	<div class="cell" role="cell"><AssigneePicker {task} /></div>
	<div class="cell" role="cell"><DateRange {task} /></div>
	<div class="cell" role="cell">
		{#if closed}
			<button type="button" class="closed" title={closed.title} onclick={() => (ui.openTaskId = task.id)}>
				<span class="closed-when">
					{closed.when}
					{#if closed.edited}<span class="edited" aria-label="corregida a mano">editada</span>{/if}
				</span>
				{#if closed.meta}<span class="closed-meta" class:late={closed.late}>{closed.meta}</span>{/if}
			</button>
		{/if}
	</div>
	<div class="cell actions" role="cell">
		<button type="button" class="icon-btn danger" aria-label={isEvent ? 'Eliminar evento' : 'Eliminar tarea'} title="Eliminar" onclick={remove}>
			<Icon name="trash" size={14} />
		</button>
	</div>
</div>

<style>
	.row {
		display: grid;
		grid-template-columns: var(--task-cols);
		align-items: center;
		min-height: 38px;
		border-bottom: 1px solid var(--border);
	}

	.row:hover {
		background: var(--bg-subtle);
	}

	.cell {
		min-width: 0;
		padding: 3px 6px;
	}

	.title-cell {
		display: flex;
		align-items: center;
		gap: 6px;
		position: relative;
	}

	.title {
		flex: 1;
		min-width: 0;
		font-weight: 500;
	}

	.sub .title {
		font-weight: 400;
	}

	.done .title {
		color: var(--text-faint);
		text-decoration: line-through;
		text-decoration-color: var(--border-strong);
	}

	.expander {
		transition: rotate 0.15s;
	}

	.expander.expanded {
		rotate: 90deg;
	}

	.invisible {
		visibility: hidden;
	}

	.count {
		flex: none;
		font-size: 12px;
		font-variant-numeric: tabular-nums;
		color: var(--text-faint);
	}

	.count.images {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 1px 4px;
		border: 0;
		border-radius: 4px;
		background: transparent;
	}

	.count.images:hover {
		background: var(--bg-hover);
		color: var(--text);
	}

	/* Superpuestas al final del título: no le quitan espacio cuando están ocultas. */
	.hover-actions {
		position: absolute;
		right: 6px;
		top: 50%;
		translate: 0 -50%;
		display: flex;
		gap: 4px;
		padding-left: 12px;
		background: linear-gradient(to right, transparent, var(--bg) 12px);
		opacity: 0;
		pointer-events: none;
		transition: opacity 0.1s;
	}

	.row:hover .hover-actions,
	.hover-actions:focus-within {
		opacity: 1;
		pointer-events: auto;
	}

	.small {
		padding: 2px 6px;
		font-size: 12px;
		border: 1px solid var(--border);
		background: var(--bg);
	}

	.unit {
		font-size: 12px;
		color: var(--text-faint);
	}

	.closed {
		display: grid;
		justify-items: start;
		width: 100%;
		min-width: 0;
		padding: 2px 6px;
		border: 0;
		border-radius: 4px;
		background: transparent;
		text-align: left;
		line-height: 1.3;
	}

	.closed:hover {
		background: var(--bg-hover);
	}

	.closed-when {
		display: flex;
		align-items: center;
		gap: 4px;
		font-size: 12px;
		font-variant-numeric: tabular-nums;
		color: var(--text-muted);
		white-space: nowrap;
	}

	.edited {
		padding: 0 3px;
		border-radius: 3px;
		background: var(--tag-yellow-bg);
		color: var(--tag-yellow-fg);
		font-size: 10px;
	}

	.closed-meta {
		max-width: 100%;
		overflow: hidden;
		font-size: 11px;
		color: var(--text-faint);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.closed-meta.late {
		color: var(--danger);
	}

	.kind-icon {
		display: grid;
		place-items: center;
		flex: none;
		width: 16px;
		color: var(--event-dot);
	}

	.event-pill {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		height: 22px;
		padding: 0 8px;
		border-radius: 999px;
		background: var(--event-bg);
		font-size: 12px;
		white-space: nowrap;
	}

	.event-pill :global(svg) {
		color: var(--event-dot);
	}

	.actions {
		display: flex;
		justify-content: center;
		opacity: 0;
	}

	.row:hover .actions,
	.actions:focus-within {
		opacity: 1;
	}

	@media (hover: none) {
		.hover-actions,
		.actions {
			opacity: 1;
			pointer-events: auto;
		}
	}
</style>
