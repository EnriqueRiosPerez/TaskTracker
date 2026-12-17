<script lang="ts">
	import {
		DAY_MINUTES,
		formatTimes,
		fromMinutes,
		hasEnded,
		inTimeGrid
	} from '#lib/domain/schedule.ts';
	import type { Task } from '#lib/domain/types.ts';
	import { store } from '#lib/stores/app.svelte.ts';
	import { layoutDay } from '#lib/utils/calendarLayout.ts';
	import { formatLong, WEEKDAYS, type CalendarDay } from '#lib/utils/dates.ts';
	import type { CalendarController } from './controller.svelte.ts';
	import { describeEntry, label, type SpanEntry } from './entries.ts';
	import WeekRow from './WeekRow.svelte';

	let {
		ctl,
		days,
		entries,
		today,
		nowMin,
		global,
		onOpen
	}: {
		ctl: CalendarController;
		days: CalendarDay[];
		entries: readonly SpanEntry[];
		today: string;
		nowMin: number;
		global: boolean;
		onOpen: (task: Task) => void;
	} = $props();

	const HOUR_PX = 48;
	/** Altura mínima de un bloque (en minutos) para que se lea el título. */
	const MIN_BLOCK = 22;
	/** Franja libre a la derecha de cada día para poder crear un evento junto a otro (como Google Calendar). */
	const FREE_STRIP = 12;
	const hours = Array.from({ length: 23 }, (_, i) => i + 1);

	let keys = $derived(days.map((d) => d.key));
	let allDay = $derived(entries.filter((e) => !inTimeGrid(e.item.p)));
	let byDay = $derived(
		keys.map((key) =>
			layoutDay(
				entries
					.filter((e) => e.start === key && inTimeGrid(e.item.p))
					.map((e) => ({ item: e.item, startMin: e.item.p.startMin!, endMin: e.item.p.endMin! })),
				MIN_BLOCK
			)
		)
	);

	const pct = (minutes: number) => `${(minutes / DAY_MINUTES) * 100}%`;

	function tooltip(task: Task, text: string) {
		const where = global ? ` · ${store.project(task.projectId)?.name || (task.projectId ? 'Sin título' : 'Personal')}` : '';
		return `${label(task)} · ${text}${where}`;
	}

	/** Al abrir, la rejilla empieza a las 7:00. */
	function scrollToMorning(el: HTMLElement) {
		el.scrollTop = 7 * HOUR_PX - 12; // deja ver la etiqueta de las 07:00
	}
</script>

<div class="week-view">
	<div class="row head-row">
		<div class="gutter"></div>
		<div class="heads">
			{#each days as day, d (day.key)}
				<div class="head" class:today={day.key === today} class:weekend={day.weekend}>
					<span class="wd">{WEEKDAYS[d]}</span>
					<span class="num">{day.day}</span>
				</div>
			{/each}
		</div>
	</div>

	<div class="row allday-row">
		<div class="gutter allday-label">Todo el día</div>
		<div class="allday">
			<WeekRow {ctl} {days} entries={allDay} keepTime={false} {today} {nowMin} {global} {onOpen} />
		</div>
	</div>

	<div class="scroll" data-scroll-clip {@attach scrollToMorning}>
		<div class="body" style:height="{24 * HOUR_PX}px">
			<div class="gutter hours" aria-hidden="true">
				{#each hours as hour (hour)}
					<span style:top="{hour * HOUR_PX}px">{fromMinutes(hour * 60)}</span>
				{/each}
			</div>

			<div class="cols" style:--hour="{HOUR_PX}px" {@attach ctl.zone({ kind: 'time', keys })}>
				{#each days as day, d (day.key)}
					{@const selection = ctl.timeSelection(day.key)}
					<div
						class="col"
						class:weekend={day.weekend}
						class:today={day.key === today}
						data-time-day={day.key}
						role="gridcell"
						tabindex="-1"
						aria-label={formatLong(day.key)}
						onpointerdown={(event) => ctl.startSelectTime(event, day.key)}
					>
						{#each byDay[d] as block (block.item.task.id)}
							{@const { task, p } = block.item}
							{@const event = task.kind === 'event'}
							{@const status = store.statusOf(task)}
							{@const duration = p.endMin! - p.startMin!}
							{@const locked = ctl.locked(task)}
							<div
								class="block {event ? 'event' : status}"
								class:compact={duration < 45}
								class:past={event && hasEnded(p, today, nowMin)}
								class:dragged={ctl.isDragging(task.id)}
								class:locked
								style:top={pct(p.startMin!)}
								style:height="calc({pct(Math.max(duration, MIN_BLOCK))} - 2px)"
								style:left="calc((100% - {FREE_STRIP}px) * {block.column / block.columns} + 2px)"
								style:width="calc((100% - {FREE_STRIP}px) / {block.columns} - 4px)"
								data-block-day={p.start}
								data-start-min={p.startMin}
								data-end-min={p.endMin}
								data-kind={task.kind}
								role="button"
								tabindex="0"
								title={tooltip(task, describeEntry(task, p, { done: locked, ongoing: false }))}
								onpointerdown={(e) => ctl.startMove(e, task, 'time')}
								onclick={() => !ctl.clickBlocked && onOpen(task)}
								onkeydown={(e) => {
									if (e.key === 'Enter' || e.key === ' ') {
										e.preventDefault();
										onOpen(task);
									}
								}}
							>
								<span class="block-title">{label(task)}</span>
								<span class="block-time">{formatTimes(p)}</span>
								{#if !locked}
									<span class="handle-y" role="presentation" onpointerdown={(e) => ctl.startResizeTime(e, task)}></span>
								{/if}
							</div>
						{/each}

						{#if selection}
							<div class="time-selection" style:top={pct(selection.startMin)} style:height={pct(selection.endMin - selection.startMin)}>
								{fromMinutes(selection.startMin)}–{fromMinutes(selection.endMin)}
							</div>
						{/if}

						{#if day.key === today}
							<div class="now" style:top={pct(nowMin)} aria-hidden="true"></div>
						{/if}
					</div>
				{/each}
			</div>
		</div>
	</div>
</div>

<style>
	.week-view {
		--gutter: 56px;
		border-top: 1px solid var(--border);
		border-left: 1px solid var(--border);
		border-bottom: 1px solid var(--border);
	}

	.row {
		display: flex;
		/* Mismo espacio para la barra de scroll que la rejilla de abajo: columnas alineadas. */
		overflow: hidden;
		scrollbar-gutter: stable;
	}

	.gutter {
		flex: none;
		width: var(--gutter);
		border-right: 1px solid var(--border);
	}

	.heads {
		flex: 1;
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		border-bottom: 1px solid var(--border);
	}

	.head {
		display: flex;
		align-items: baseline;
		justify-content: center;
		gap: 6px;
		padding: 8px 4px;
		border-right: 1px solid var(--border);
		color: var(--text-muted);
	}

	.wd {
		font-size: 12px;
	}

	.num {
		display: grid;
		place-items: center;
		min-width: 26px;
		height: 26px;
		padding: 0 4px;
		border-radius: 999px;
		font-size: 15px;
		font-variant-numeric: tabular-nums;
		color: var(--text);
	}

	.head.today .wd {
		color: var(--danger);
		font-weight: 600;
	}

	.head.today .num {
		background: var(--danger);
		color: #fff;
		font-weight: 600;
	}

	.head-row .gutter {
		border-bottom: 1px solid var(--border);
	}

	.allday-row {
		border-bottom: 1px solid var(--border-strong);
	}

	.allday-label {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		padding: 0 6px;
		font-size: 11px;
		line-height: 1.15;
		text-align: right;
		color: var(--text-faint);
	}

	.allday {
		flex: 1;
		min-width: 0;
	}

	/* La fila «Todo el día» reutiliza la fila de la vista Mes, sin su borde inferior. */
	.allday :global(.week) {
		min-height: 36px;
		border-bottom: 0;
	}

	.scroll {
		height: min(640px, 64vh);
		overflow-y: auto;
		scrollbar-gutter: stable;
	}

	.body {
		position: relative;
		display: flex;
	}

	.hours {
		position: relative;
	}

	.hours span {
		position: absolute;
		right: 8px;
		translate: 0 -50%;
		font-size: 11px;
		font-variant-numeric: tabular-nums;
		color: var(--text-faint);
	}

	.cols {
		position: relative;
		flex: 1;
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		background-image: repeating-linear-gradient(
			to bottom,
			transparent 0 calc(var(--hour) - 1px),
			var(--border) calc(var(--hour) - 1px) var(--hour)
		);
	}

	.col {
		position: relative;
		min-width: 0;
		border-right: 1px solid var(--border);
		outline: none;
		cursor: cell;
	}

	.col.weekend {
		background: var(--bg-subtle);
	}

	/* ── bloques con hora ── */
	.block {
		position: absolute;
		z-index: 2;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		padding: 3px 6px 3px 8px;
		border-radius: 6px;
		background: linear-gradient(var(--bar-bg), var(--bar-bg)), var(--bg);
		box-shadow:
			inset 3px 0 0 var(--dot),
			0 0 0 1px var(--bg);
		font-size: 12px;
		line-height: 1.3;
		cursor: grab;
		touch-action: none;
		transition:
			box-shadow 0.12s,
			opacity 0.12s;
	}

	.block:hover {
		z-index: 3;
		box-shadow:
			inset 3px 0 0 var(--dot),
			0 0 0 1px var(--bg),
			0 2px 8px rgba(15, 15, 15, 0.18);
	}

	.block.compact {
		flex-direction: row;
		align-items: baseline;
		gap: 6px;
		padding-top: 1px;
		padding-bottom: 1px;
	}

	/* En bloques cortos el título tiene prioridad: la hora se recorta primero. */
	.block.compact .block-title {
		flex: 0 1 auto;
		min-width: 0;
	}

	.block.compact .block-time {
		flex: 0 1000 auto;
		min-width: 0;
		overflow: hidden;
	}

	.block.dragged {
		z-index: 4;
		box-shadow:
			inset 3px 0 0 var(--dot),
			0 0 0 2px var(--accent),
			0 8px 20px rgba(15, 15, 15, 0.22);
	}

	.block.locked {
		cursor: pointer;
	}

	.block.past {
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

	.block-title {
		overflow: hidden;
		font-weight: 500;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.block.done .block-title {
		color: var(--text-muted);
		text-decoration: line-through;
	}

	.block-time {
		flex: none;
		color: var(--text-muted);
		font-size: 11px;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.handle-y {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		height: 7px;
		cursor: ns-resize;
	}

	.block:hover .handle-y::after {
		content: '';
		position: absolute;
		left: 50%;
		bottom: 2px;
		width: 18px;
		height: 3px;
		translate: -50% 0;
		border-radius: 2px;
		background: var(--text-faint);
	}

	.time-selection {
		position: absolute;
		left: 2px;
		right: 2px;
		z-index: 1;
		padding: 2px 6px;
		border-radius: 6px;
		background: var(--accent-soft);
		box-shadow: inset 0 0 0 2px var(--accent);
		color: var(--accent);
		font-size: 11px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		pointer-events: none;
	}

	.now {
		position: absolute;
		left: -1px;
		right: 0;
		z-index: 5;
		height: 2px;
		translate: 0 -1px;
		background: var(--danger);
		pointer-events: none;
	}

	.now::before {
		content: '';
		position: absolute;
		left: -5px;
		top: -4px;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--danger);
	}
</style>
