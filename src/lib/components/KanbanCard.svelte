<script lang="ts">
	import type { Task } from '#lib/domain/types.ts';
	import { store } from '#lib/stores/app.svelte.ts';
	import { ui } from '#lib/stores/ui.svelte.ts';
	import { formatWhen, whenWithClose } from '#lib/domain/schedule.ts';
	import { formatClosed, timeliness } from '#lib/domain/completion.ts';
	import Icon from './Icon.svelte';
	import { formatShort, todayKey } from '#lib/utils/dates.ts';
	import Avatar from './Avatar.svelte';
	import Checkbox from './Checkbox.svelte';
	import ProgressBar from './ProgressBar.svelte';
	import TagChip from './TagChip.svelte';

	let {
		task,
		showParent = false,
		showProject = false,
		dragging = false,
		onDragStart,
		onDragEnd
	}: {
		task: Task;
		/** Muestra la tarea padre encima del título (modo «Subtareas»). */
		showParent?: boolean;
		/** Muestra el proyecto encima del título (tablero de un área). */
		showProject?: boolean;
		dragging?: boolean;
		onDragStart: () => void;
		onDragEnd: () => void;
	} = $props();

	let isParent = $derived(store.hasSubtasks(task));
	let status = $derived(store.statusOf(task));
	let progress = $derived(store.progressOfTask(task));
	let subtasks = $derived(store.subtasks(task.id));
	let tags = $derived(store.tagsOf(task));
	let parent = $derived(showParent ? store.task(task.parentId) : undefined);
	let crumb = $derived(
		[showProject && (store.project(task.projectId)?.name || 'Sin título'), parent && (parent.title || 'Sin título')]
			.filter(Boolean)
			.join(' › ')
	);
	let assignee = $derived(store.user(task.assigneeId));
	let when = $derived(formatWhen(task));
	let overdue = $derived(!!task.dueDate && task.dueDate < todayKey() && status !== 'done');
	let imageCount = $derived(store.imageCount(task.id));
	/** Las completadas muestran cuándo se cerraron (y si fue tarde) en vez de la fecha límite. */
	let closedAt = $derived(status === 'done' && task.completedAt ? formatClosed(task.completedAt) : null);
	let late = $derived(status === 'done' ? timeliness(task) : null);
	/** Sin fecha de fin: se antepone el inicio, para ver cuánto duró («✓ 7 dic → 16 dic, 10:32»). */
	let since = $derived(
		closedAt && whenWithClose({ ...task, status }).fromClose ? `${formatShort(task.startDate!)} → ` : ''
	);

	function open() {
		ui.openTaskId = task.id;
	}
</script>

<article
	class="card"
	class:dragging
	class:done={status === 'done'}
	draggable="true"
	aria-label={task.title || 'Sin título'}
	ondragstart={(event) => {
		event.dataTransfer?.setData('text/plain', task.id);
		if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
		onDragStart();
	}}
	ondragend={onDragEnd}
>
	{#if crumb}
		<p class="crumb">{crumb}</p>
	{/if}

	<div class="title-line">
		<Checkbox
			checked={status === 'done'}
			indeterminate={isParent && progress.done > 0}
			label={isParent ? 'Completar todas las subtareas' : 'Marcar como completada'}
			onToggle={() => store.toggleDone(task.id)}
		/>
		<div
			class="title"
			role="button"
			tabindex="0"
			title="Abrir detalle"
			onclick={open}
			onkeydown={(event) => {
				if (event.key === 'Enter' || event.key === ' ') {
					event.preventDefault();
					open();
				}
			}}
		>
			{task.title || 'Sin título'}
		</div>
	</div>

	{#if tags.length}
		<div class="tags">
			{#each tags as tag (tag.id)}<TagChip {tag} />{/each}
		</div>
	{/if}

	{#if isParent}
		<div class="progress-line">
			<ProgressBar {progress} size="sm" label={false} />
			<span class="fraction">{progress.done}/{progress.total}</span>
		</div>
		<ul class="checklist">
			{#each subtasks as sub (sub.id)}
				<li class:sub-done={sub.status === 'done'}>
					<Checkbox
						checked={sub.status === 'done'}
						label={sub.status === 'done' ? 'Reabrir subtarea' : 'Completar subtarea'}
						onToggle={() => store.toggleDone(sub.id)}
					/>
					<span>{sub.title || 'Sin título'}</span>
				</li>
			{/each}
		</ul>
	{/if}

	{#if assignee || when || imageCount || closedAt}
		<footer>
			{#if assignee}
				<span class="assignee"><Avatar name={assignee.name} size={18} />{assignee.name}</span>
			{/if}
			{#if imageCount}
				<span class="images" title="{imageCount} {imageCount === 1 ? 'imagen' : 'imágenes'}">
					<Icon name="image" size={13} />{imageCount}
				</span>
			{/if}
			{#if closedAt}
				<span
					class="due closed"
					class:overdue={late?.kind === 'late'}
					title={late?.kind === 'late' ? `Cerrada ${late.by} tarde` : late?.kind === 'on_time' ? 'Cerrada a tiempo' : 'Cerrada'}
				>
					{`✓ ${since}${closedAt}${late?.kind === 'late' ? ` · ${late.by} tarde` : ''}`}
				</span>
			{:else if when}
				<span class="due" class:overdue>{when}</span>
			{/if}
		</footer>
	{/if}
</article>

<style>
	.card {
		display: grid;
		gap: 8px;
		padding: 10px 12px;
		border-radius: 8px;
		background: var(--bg-elevated);
		box-shadow:
			0 0 0 1px var(--border),
			0 1px 2px rgba(15, 15, 15, 0.06);
		cursor: grab;
		transition:
			box-shadow 0.12s,
			opacity 0.12s;
	}

	.card:hover {
		box-shadow:
			0 0 0 1px var(--border-strong),
			0 2px 6px rgba(15, 15, 15, 0.08);
	}

	.card:active {
		cursor: grabbing;
	}

	.card.dragging {
		opacity: 0.4;
	}

	.crumb {
		overflow: hidden;
		margin: 0;
		font-size: 11px;
		color: var(--text-faint);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.title-line {
		display: flex;
		align-items: flex-start;
		gap: 8px;
	}

	.title-line :global(input) {
		margin-top: 2px;
	}

	.title {
		flex: 1;
		min-width: 0;
		font-weight: 500;
		line-height: 1.4;
		overflow-wrap: anywhere;
		cursor: pointer;
	}

	.title:hover {
		text-decoration: underline;
		text-decoration-color: var(--border-strong);
	}

	.done .title {
		color: var(--text-faint);
		text-decoration: line-through;
	}

	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}

	.progress-line {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.progress-line :global(.progress) {
		flex: 1;
	}

	.fraction {
		font-size: 12px;
		font-variant-numeric: tabular-nums;
		color: var(--text-muted);
	}

	.checklist {
		display: grid;
		gap: 4px;
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: 13px;
	}

	.checklist li {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		color: var(--text-muted);
	}

	.checklist span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.sub-done span {
		color: var(--text-faint);
		text-decoration: line-through;
	}

	footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		font-size: 12px;
		color: var(--text-muted);
	}

	.assignee {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}

	.images {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		font-variant-numeric: tabular-nums;
		color: var(--text-faint);
	}

	.due {
		margin-left: auto;
		font-variant-numeric: tabular-nums;
	}

	.overdue {
		color: var(--danger);
	}
</style>
