<script lang="ts">
	import { formatPlacement, fromMinutes, hasEnded, inTimeGrid } from '#lib/domain/schedule.ts';
	import type { Task } from '#lib/domain/types.ts';
	import { store } from '#lib/stores/app.svelte.ts';
	import { layoutWeek } from '#lib/utils/calendarLayout.ts';
	import { formatLong, type CalendarDay } from '#lib/utils/dates.ts';
	import Icon from '../Icon.svelte';
	import type { CalendarController } from './controller.svelte.ts';
	import { label, type SpanEntry } from './entries.ts';

	let {
		ctl,
		days,
		entries,
		keepTime,
		showHeads = false,
		today,
		nowMin,
		global,
		onAdd,
		onOpen
	}: {
		ctl: CalendarController;
		days: CalendarDay[];
		entries: readonly SpanEntry[];
		/** Vista Mes: mover conserva la hora. Fila «Todo el día»: lo vuelve de todo el día. */
		keepTime: boolean;
		/** Número del día y botón «+» (vista Mes). */
		showHeads?: boolean;
		today: string;
		nowMin: number;
		/** Calendario general: el título lleva el proyecto. */
		global: boolean;
		onAdd?: (key: string) => void;
		onOpen: (task: Task) => void;
	} = $props();

	let keys = $derived(days.map((d) => d.key));
	let layout = $derived(layoutWeek(keys, entries));
	let selection = $derived(ctl.daySelection(keys));

	function tooltip(task: Task, text: string) {
		const where = global ? ` · ${store.project(task.projectId)?.name || (task.projectId ? 'Sin título' : 'Personal')}` : '';
		return `${label(task)} · ${text}${where}`;
	}
</script>

<div
	class="week"
	class:strip={!showHeads}
	style:grid-template-rows="{showHeads ? '28px' : '3px'} {layout.lanes ? `repeat(${layout.lanes}, 24px)` : ''} minmax({showHeads
		? 12
		: 10}px, 1fr)"
	{@attach ctl.zone({ kind: 'days', keys, keepTime })}
>
	{#each days as day, d (day.key)}
		<div
			class="day"
			class:out={showHeads && !day.inMonth}
			class:weekend={day.weekend}
			class:today={day.key === today}
			style:grid-column={d + 1}
			data-day={day.key}
			role="gridcell"
			tabindex="-1"
			aria-label={formatLong(day.key)}
			onpointerdown={(event) => ctl.startSelectDays(event, day.key)}
		>
			{#if showHeads}
				<div class="day-head">
					<button
						type="button"
						class="icon-btn add"
						aria-label="Nuevo el {formatLong(day.key)}"
						title="Nuevo"
						onclick={() => onAdd?.(day.key)}
					>
						<Icon name="plus" size={13} />
					</button>
					<span class="num">{day.day}</span>
				</div>
			{/if}
		</div>
	{/each}

	{#if selection}
		<div class="selection" style:grid-column="{selection.from + 1} / {selection.to + 2}"></div>
	{/if}

	{#each layout.segments as segment (segment.item.task.id)}
		{@const { task, p } = segment.item}
		{@const event = task.kind === 'event'}
		{@const status = store.statusOf(task)}
		<!-- Vista Mes: con hora y de un solo día → punto + hora, sin relleno (como Google Calendar). -->
		{@const dotted = keepTime && inTimeGrid(p)}
		<div
			class="bar {event ? 'event' : status}"
			class:dotted
			class:cont-before={segment.continuesBefore}
			class:cont-after={segment.continuesAfter}
			class:overdue={!event && !!task.dueDate && task.dueDate < today && status !== 'done'}
			class:past={event && hasEnded(p, today, nowMin)}
			class:dragged={ctl.isDragging(task.id)}
			style:grid-column="{segment.colStart + 1} / {segment.colEnd + 2}"
			style:grid-row={segment.lane + 2}
			data-start={segment.start}
			data-end={segment.end}
			data-kind={task.kind}
			role="button"
			tabindex="0"
			title={tooltip(task, formatPlacement(p))}
			onpointerdown={(event) => ctl.startMove(event, task, 'days')}
			onclick={() => !ctl.clickBlocked && onOpen(task)}
			onkeydown={(event) => {
				if (event.key === 'Enter' || event.key === ' ') {
					event.preventDefault();
					onOpen(task);
				}
			}}
		>
			{#if !dotted && !segment.continuesBefore}
				<span class="handle start" role="presentation" onpointerdown={(event) => ctl.startResizeDays(event, task, 'start')}></span>
			{/if}
			<span class="dot"></span>
			{#if p.startMin !== null && !segment.continuesBefore}
				<span class="bar-time">{fromMinutes(p.startMin)}</span>
			{/if}
			<span class="bar-title">{label(task)}</span>
			{#if !dotted && !segment.continuesAfter}
				<span class="handle end" role="presentation" onpointerdown={(event) => ctl.startResizeDays(event, task, 'end')}></span>
			{/if}
		</div>
	{/each}
</div>

<style>
	.week {
		position: relative;
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		row-gap: 2px;
		min-height: 112px;
		padding-bottom: 4px;
		border-bottom: 1px solid var(--border);
	}

	.week.strip {
		min-height: 0;
	}

	.day {
		grid-row: 1 / -1;
		min-width: 0;
		margin-bottom: -4px;
		padding: 2px 4px;
		border-right: 1px solid var(--border);
		outline: none;
	}

	.day.weekend {
		background: var(--bg-subtle);
	}

	.day-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 24px;
	}

	.num {
		display: grid;
		place-items: center;
		min-width: 24px;
		height: 24px;
		padding: 0 4px;
		border-radius: 999px;
		font-size: 13px;
		font-variant-numeric: tabular-nums;
		color: var(--text-muted);
	}

	.out .num {
		color: var(--text-faint);
	}

	.today .num {
		background: var(--danger);
		color: #fff;
		font-weight: 600;
	}

	.add {
		opacity: 0;
	}

	.day:hover .add,
	.add:focus-visible {
		opacity: 1;
	}

	.selection {
		grid-row: 1 / -1;
		z-index: 1;
		margin-bottom: -4px;
		background: var(--accent-soft);
		box-shadow: inset 0 0 0 2px var(--accent);
		pointer-events: none;
	}

	/* ── barras ── */
	.bar {
		position: relative;
		z-index: 2;
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		height: 22px;
		margin: 0 4px;
		padding: 0 8px;
		border-radius: 5px;
		/* Color sobre el fondo de la página: opaco, así no se ven las líneas de los días. */
		background: linear-gradient(var(--bar-bg), var(--bar-bg)), var(--bg);
		box-shadow: inset 0 0 0 1px var(--border);
		font-size: 12px;
		line-height: 22px;
		cursor: grab;
		touch-action: none;
		transition:
			box-shadow 0.12s,
			opacity 0.12s;
	}

	.bar:hover {
		box-shadow:
			inset 0 0 0 1px var(--border-strong),
			0 1px 4px rgba(15, 15, 15, 0.18);
	}

	.bar.dotted {
		background: transparent;
		box-shadow: none;
		padding: 0 6px;
	}

	.bar.dotted:hover {
		background: var(--bg-hover);
		box-shadow: none;
	}

	.bar.cont-before {
		margin-left: 0;
		border-top-left-radius: 0;
		border-bottom-left-radius: 0;
	}

	.bar.cont-after {
		margin-right: 0;
		border-top-right-radius: 0;
		border-bottom-right-radius: 0;
	}

	.bar.dragged {
		z-index: 3;
		box-shadow:
			0 0 0 2px var(--accent),
			0 6px 16px rgba(15, 15, 15, 0.2);
	}

	.bar.dotted.dragged {
		background: var(--bg-elevated);
	}

	.bar.past {
		opacity: 0.6;
	}

	.pending {
		--bar-bg: var(--status-pending-bg);
		--dot: var(--status-pending-dot);
	}

	.in_progress {
		--bar-bg: var(--status-progress-bg);
		--dot: var(--status-progress-dot);
	}

	.done {
		--bar-bg: var(--status-done-bg);
		--dot: var(--status-done-dot);
	}

	.event {
		--bar-bg: var(--event-bg);
		--dot: var(--event-dot);
	}

	.dot {
		flex: none;
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--dot);
	}

	.bar-time {
		flex: none;
		color: var(--text-muted);
		font-variant-numeric: tabular-nums;
	}

	.bar-title {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.bar.done .bar-title {
		color: var(--text-muted);
		text-decoration: line-through;
	}

	.bar.overdue .bar-title {
		color: var(--danger);
	}

	.handle {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 8px;
		cursor: ew-resize;
	}

	.handle.start {
		left: -2px;
	}

	.handle.end {
		right: -2px;
	}

	.bar:hover .handle::after {
		content: '';
		position: absolute;
		top: 5px;
		bottom: 5px;
		left: 3px;
		width: 2px;
		border-radius: 1px;
		background: var(--text-faint);
	}
</style>
