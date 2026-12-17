<script lang="ts">
	import { formatPlacement, formatTimes, formatWhen, pendingNote, type Placement } from '#lib/domain/schedule.ts';
	import type { ID, Task } from '#lib/domain/types.ts';
	import { newEventWhen, store } from '#lib/stores/app.svelte.ts';
	import { ui } from '#lib/stores/ui.svelte.ts';
	import {
		addDays,
		formatLong,
		formatWeekTitle,
		fromKey,
		monthGridOf,
		spanOf,
		todayKey,
		toKey,
		weekOf,
		WEEKDAYS
	} from '#lib/utils/dates.ts';
	import { CalendarController } from './calendar/controller.svelte.ts';
	import { label, sortEntries, type SpanEntry } from './calendar/entries.ts';
	import WeekGrid from './calendar/WeekGrid.svelte';
	import WeekRow from './calendar/WeekRow.svelte';
	import CreateInSelect from './CreateInSelect.svelte';
	import Icon from './Icon.svelte';

	/**
	 * Un proyecto, un área (todos sus proyectos, sin lo personal) o, si no se da ninguno,
	 * el calendario general (todos los proyectos y lo personal).
	 */
	let { projectId = null, areaId = null }: { projectId?: ID | null; areaId?: ID | null } = $props();

	/** Muestra de qué proyecto es cada elemento (área y general). */
	let global = $derived(projectId === null);
	let areaProjects = $derived(!projectId && areaId ? store.projectsOf(areaId) : []);
	let chosen = $state<ID | null>(null);
	/** Dónde se crea lo nuevo: el proyecto; en un área, el elegido en «Crear en»; en el general, personal. */
	let createIn = $derived(
		projectId ?? (areaProjects.find((p) => p.id === chosen) ?? areaProjects[0])?.id ?? null
	);
	const ctl = new CalendarController({
		projectId: () => createIn,
		// En un proyecto (o área), seleccionar días crea una tarea; en el general, un evento personal.
		dayKind: () => (createIn === null ? 'event' : 'task')
	});

	const today = todayKey();
	const minutesNow = () => {
		const d = new Date();
		return d.getHours() * 60 + d.getMinutes();
	};
	let nowMin = $state(minutesNow());
	$effect(() => {
		const timer = setInterval(() => (nowMin = minutesNow()), 60_000);
		return () => clearInterval(timer);
	});

	// Mientras se arrastra, escuchar el mouse en toda la ventana.
	$effect(() => {
		if (!ctl.active) return;
		return ctl.listen();
	});

	let mode = $derived(ui.calendarMode);
	let cursor = $state(today);
	let weeks = $derived(mode === 'month' ? monthGridOf(cursor) : [weekOf(cursor)]);
	/** Días que «cuentan» en esta vista: los del mes, o los 7 de la semana. */
	let rangeDays = $derived(mode === 'month' ? weeks.flat().filter((d) => d.inMonth) : weeks[0]);
	let rangeStart = $derived(rangeDays[0].key);
	let rangeEnd = $derived(rangeDays[rangeDays.length - 1].key);

	let title = $derived(
		mode === 'month'
			? new Intl.DateTimeFormat('es', { month: 'long', year: 'numeric' }).format(fromKey(cursor))
			: formatWeekTitle(rangeStart, rangeEnd)
	);

	let items = $derived(
		projectId ? store.calendarItems(projectId) : areaId ? store.areaTasks(areaId) : store.calendarItems(null)
	);
	const isDone = (task: Task) => task.kind === 'task' && store.statusOf(task) === 'done';
	/** Pendiente = no se ha iniciado. */
	const isPending = (task: Task) => task.kind === 'task' && store.statusOf(task) === 'pending';
	const overlaps = (e: SpanEntry) => e.start <= rangeEnd && e.end >= rangeStart;
	let allEntries = $derived.by(() => {
		const list: SpanEntry[] = [];
		for (const task of items) {
			const p = ctl.placementFor(task);
			if (p) list.push({ item: { task, p }, start: p.start, end: p.end });
		}
		return sortEntries(list);
	});
	/** Botón «Completadas»: mostrar u ocultar las tareas completadas (se recuerda). */
	let showDone = $derived(ui.calendarShowDone);
	let doneInRange = $derived(allEntries.filter((e) => overlaps(e) && isDone(e.item.task)).length);
	/** Botón «Pendientes»: si además de la lista se dibujan en el calendario (se recuerda; empieza encendido). */
	let showPending = $derived(ui.calendarShowPending);
	let pendingInRange = $derived(allEntries.filter((e) => overlaps(e) && isPending(e.item.task)).length);
	let entries = $derived(
		allEntries.filter(({ item: { task } }) => {
			if (ctl.isDragging(task.id)) return true; // lo que se arrastra se ve aunque esté oculto
			if (!showDone && isDone(task)) return false;
			return showPending || !isPending(task);
		})
	);
	let inRange = $derived(entries.filter(overlaps).length);
	/**
	 * Lista «Pendientes»: lo que no se ha iniciado y tiene fecha, de cualquier mes (siempre a la vista),
	 * de lo que más urge a lo que menos. Lo que no tiene fecha va en «Sin fecha».
	 */
	let pendingList = $derived(
		items
			.filter((t) => isPending(t) && spanOf(t))
			.sort(
				(a, b) =>
					spanOf(a)!.start.localeCompare(spanOf(b)!.start) ||
					spanOf(a)!.end.localeCompare(spanOf(b)!.end) ||
					a.createdAt.localeCompare(b.createdAt)
			)
	);
	let undated = $derived(
		items.filter((t) => !spanOf(t) && (t.kind === 'event' || store.statusOf(t) !== 'done'))
	);
	let agenda = $derived(
		rangeDays
			.map((day) => ({ day, items: entries.filter((e) => e.start <= day.key && e.end >= day.key) }))
			.filter((entry) => entry.items.length > 0)
	);

	function shift(delta: number) {
		if (mode === 'week') {
			cursor = addDays(cursor, delta * 7);
			return;
		}
		const date = fromKey(cursor);
		cursor = toKey(new Date(date.getFullYear(), date.getMonth() + delta, 1));
	}

	function open(task: Task) {
		ui.openTaskId = task.id;
	}

	function addOn(key: string) {
		ctl.create({ kind: createIn === null ? 'event' : 'task', dueDate: key });
	}

	/** «+ Evento»: hoy a la siguiente hora (o el primer día de lo que se está viendo). */
	function addEvent() {
		const day = today >= rangeStart && today <= rangeEnd ? today : rangeStart;
		ctl.create({ kind: 'event', ...newEventWhen(day) });
	}

	function sub(task: Task, p: Placement | null) {
		const parts: string[] = [];
		if (p && p.startMin !== null) parts.push(formatTimes(p));
		else if (p && p.start !== p.end) parts.push(formatPlacement(p));
		if (global) parts.push(store.project(task.projectId)?.name || (task.projectId ? 'Sin título' : 'Personal'));
		const parent = store.task(task.parentId);
		if (parent) parts.push(label(parent));
		return parts.join(' · ');
	}
</script>

<!-- `from`: de qué lista se arrastra («Sin fecha» o «Pendientes»); `null` = no se arrastra (agenda). -->
{#snippet chip(task: Task, p: Placement | null, from: 'undated' | 'pending' | null)}
	{@const detail = sub(task, p)}
	{@const note = from === 'pending' ? pendingNote(task, today) : null}
	<div
		class="chip {task.kind === 'event' ? 'event' : store.statusOf(task)}"
		class:draggable={from !== null}
		role="button"
		tabindex="0"
		title={note ? `${label(task)} · ${formatWhen(task)}` : label(task)}
		data-kind={task.kind}
		onpointerdown={(event) => from && ctl.startMove(event, task, from)}
		onclick={() => !ctl.clickBlocked && open(task)}
		onkeydown={(event) => {
			if (event.key === 'Enter' || event.key === ' ') {
				event.preventDefault();
				open(task);
			}
		}}
	>
		{#if task.kind === 'event'}
			<span class="kind-icon"><Icon name="event" size={13} /></span>
		{:else}
			<span class="dot"></span>
		{/if}
		<span class="chip-text">
			<span class="chip-title">{label(task)}</span>
			{#if note}
				<span class="chip-sub"><span class="note {note.tone}">{note.text}</span>{detail ? ` · ${detail}` : ''}</span>
			{:else if detail}
				<span class="chip-sub">{detail}</span>
			{/if}
		</span>
	</div>
{/snippet}

<div class="layout" data-cursor={ctl.mode}>
	<div class="calendar">
		<header class="cal-head">
			<div class="title-group">
				<h3 class="month">{title}</h3>
				<span class="month-count">{inRange} {mode === 'month' ? 'con fecha este mes' : 'esta semana'}</span>
			</div>
			<div class="nav">
				<button type="button" class="icon-btn" aria-label={mode === 'month' ? 'Mes anterior' : 'Semana anterior'} onclick={() => shift(-1)}>
					<Icon name="chevronLeft" size={16} />
				</button>
				<button type="button" class="ghost-btn" onclick={() => (cursor = today)}>Hoy</button>
				<button type="button" class="icon-btn" aria-label={mode === 'month' ? 'Mes siguiente' : 'Semana siguiente'} onclick={() => shift(1)}>
					<Icon name="chevron" size={16} />
				</button>
			</div>
			<div class="segmented" role="group" aria-label="Vista del calendario">
				<button type="button" aria-pressed={mode === 'month'} onclick={() => ui.setCalendarMode('month')}>Mes</button>
				<button type="button" aria-pressed={mode === 'week'} onclick={() => ui.setCalendarMode('week')}>Semana</button>
			</div>
			{#if areaProjects.length > 0}
				<CreateInSelect projects={areaProjects} value={createIn} onChange={(id) => (chosen = id)} />
			{/if}
			<button type="button" class="new-event" onclick={addEvent}>
				<Icon name="plus" size={14} /> Evento
			</button>
		</header>
		<!-- Qué se dibuja en el calendario (se recuerda) y cómo se usa. -->
		<div class="toolbar">
			<div class="toggles" role="group" aria-label="Mostrar en el calendario">
				<button
					type="button"
					class="toggle pending"
					aria-pressed={showPending}
					aria-label="Mostrar pendientes en el calendario ({pendingInRange})"
					title={showPending
						? 'Quitar las pendientes del calendario (siguen en la lista «Pendientes»)'
						: 'Dibujar las pendientes también en el calendario'}
					onclick={() => ui.toggleCalendarPending()}
				>
					<span class="box" aria-hidden="true">
						{#if showPending}<Icon name="check" size={11} />{/if}
					</span>
					Pendientes
					<span class="toggle-count">{pendingInRange}</span>
				</button>
				<button
					type="button"
					class="toggle done"
					aria-pressed={showDone}
					aria-label="Mostrar completadas ({doneInRange})"
					title={showDone
						? 'Ocultar las tareas completadas'
						: `Mostrar las tareas completadas${doneInRange ? ` (${doneInRange} ${mode === 'month' ? 'este mes' : 'esta semana'})` : ''}`}
					onclick={() => ui.toggleCalendarDone()}
				>
					<span class="box" aria-hidden="true">
						{#if showDone}<Icon name="check" size={11} />{/if}
					</span>
					Completadas
					<span class="toggle-count">{doneInRange}</span>
				</button>
			</div>
			<p class="tips">
				{#if mode === 'month'}
					Arrastra sobre varios días para crear · arrastra una barra para moverla · estira sus bordes para cambiar
					inicio o fin · las completadas van del inicio al cierre y las en curso, hasta hoy
				{:else}
					Arrastra en un horario vacío para crear un evento (o haz clic: 1 hora) · arrastra un bloque para moverlo ·
					estira su borde inferior para cambiar la hora de fin · las completadas van del inicio al cierre y las en curso,
					hasta hoy
				{/if}
			</p>
		</div>

		<div class="grids">
			{#if mode === 'month'}
				<div class="month-grid">
					<div class="weekdays">
						{#each WEEKDAYS as weekday (weekday)}
							<div>{weekday}</div>
						{/each}
					</div>
					{#each weeks as week (week[0].key)}
						<WeekRow {ctl} days={week} {entries} keepTime showHeads {today} {nowMin} {global} onAdd={addOn} onOpen={open} />
					{/each}
				</div>
			{:else}
				<WeekGrid {ctl} days={weeks[0]} {entries} {today} {nowMin} {global} onOpen={open} />
			{/if}
		</div>

		<!-- En pantallas angostas se muestra como agenda -->
		<div class="agenda">
			{#each agenda as entry (entry.day.key)}
				<section class="agenda-day" class:today={entry.day.key === today}>
					<h4>{formatLong(entry.day.key)}</h4>
					{#each entry.items as span (span.item.task.id)}
						{@render chip(span.item.task, span.item.p, null)}
					{/each}
				</section>
			{:else}
				<p class="agenda-empty">
					No hay tareas ni eventos con fecha {mode === 'month' ? 'en este mes' : 'en esta semana'}.
				</p>
			{/each}
		</div>
	</div>

	<div class="side">
		<!-- Lo que no se ha iniciado, siempre a la vista: de cualquier mes, aunque en el calendario se vea otro. -->
		<aside class="list pending-list" aria-label="Pendientes">
			<h4>Pendientes <span class="count">{pendingList.length}</span></h4>
			<p class="hint">Lo que no se ha iniciado. Arrastra a un día{mode === 'week' ? ' o a una hora' : ''} para cambiar su fecha.</p>
			<div class="chips scroll">
				{#each pendingList as task (task.id)}
					{@render chip(task, null, 'pending')}
				{:else}
					<p class="none">Nada pendiente con fecha.</p>
				{/each}
			</div>
		</aside>

		<aside class="list undated" class:over={ctl.overUndated} aria-label="Sin fecha" {@attach ctl.zone({ kind: 'undated' })}>
			<h4>Sin fecha <span class="count">{undated.length}</span></h4>
			<p class="hint">Arrastra a un día{mode === 'week' ? ' o a una hora' : ''} para darle fecha. Suelta aquí una barra para quitarle las fechas.</p>
			<div class="chips">
				{#each undated as task (task.id)}
					{@render chip(task, null, 'undated')}
				{:else}
					<p class="none">Todo lo que falta tiene fecha.</p>
				{/each}
			</div>
		</aside>
	</div>
</div>

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 240px;
		gap: 20px;
		align-items: start;
	}

	.layout[data-cursor] {
		user-select: none;
	}

	.layout[data-cursor='moving'],
	.layout[data-cursor='moving'] :global(*) {
		cursor: grabbing !important;
	}

	.layout[data-cursor='resizing-x'],
	.layout[data-cursor='resizing-x'] :global(*) {
		cursor: ew-resize !important;
	}

	.layout[data-cursor='resizing-y'],
	.layout[data-cursor='resizing-y'] :global(*) {
		cursor: ns-resize !important;
	}

	.cal-head {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px 12px;
	}

	.title-group {
		display: flex;
		align-items: baseline;
		gap: 12px;
		margin-right: auto;
	}

	.month {
		margin: 0;
		font-size: 16px;
		font-weight: 600;
	}

	.month::first-letter {
		text-transform: uppercase;
	}

	.month-count {
		font-size: 12px;
		color: var(--text-faint);
	}

	.nav {
		display: flex;
		align-items: center;
		gap: 2px;
	}

	.toggle {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 28px;
		padding: 0 10px 0 8px;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: var(--bg-elevated);
		font-size: 13px;
		color: var(--text-muted);
	}

	.toggle:hover {
		background: var(--bg-hover);
	}

	.toggle[aria-pressed='true'] {
		color: var(--text);
	}

	.toggle .box {
		display: grid;
		place-items: center;
		width: 14px;
		height: 14px;
		border: 1.5px solid var(--border-strong);
		border-radius: 4px;
		color: #fff;
	}

	.toggle.done[aria-pressed='true'] .box {
		border-color: var(--status-done-dot);
		background: var(--status-done-dot);
	}

	.toggle.pending[aria-pressed='true'] .box {
		border-color: var(--status-pending-dot);
		background: var(--status-pending-dot);
	}

	.toggle-count {
		min-width: 18px;
		padding: 0 5px;
		border-radius: 999px;
		background: var(--bg-subtle);
		font-size: 11px;
		font-variant-numeric: tabular-nums;
		color: var(--text-muted);
		text-align: center;
	}

	.new-event {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 28px;
		padding: 0 10px;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: var(--bg-elevated);
		font-size: 13px;
		font-weight: 500;
	}

	.new-event:hover {
		background: var(--bg-hover);
	}

	.toolbar {
		display: flex;
		align-items: center;
		gap: 8px 16px;
		margin: 8px 0 10px;
	}

	.toggles {
		display: flex;
		flex: none;
		gap: 6px;
	}

	.tips {
		flex: 1;
		min-width: 0;
		margin: 0;
		font-size: 12px;
		color: var(--text-faint);
	}

	.month-grid {
		border-top: 1px solid var(--border);
		border-left: 1px solid var(--border);
	}

	.weekdays {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
	}

	.weekdays > div {
		padding: 6px 8px;
		border-right: 1px solid var(--border);
		border-bottom: 1px solid var(--border);
		font-size: 12px;
		color: var(--text-muted);
		text-align: right;
	}

	/* ── chips («Sin fecha» y agenda) ── */
	.chips {
		display: grid;
		gap: 4px;
		min-width: 0;
	}

	.chip {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		padding: 5px 8px;
		border-radius: 5px;
		background: var(--bg-elevated);
		box-shadow:
			0 0 0 1px var(--border),
			0 1px 2px rgba(15, 15, 15, 0.05);
		font-size: 12px;
		line-height: 1.35;
		cursor: pointer;
	}

	.chip.draggable {
		cursor: grab;
		touch-action: none;
	}

	.chip:hover {
		box-shadow:
			0 0 0 1px var(--border-strong),
			0 1px 3px rgba(15, 15, 15, 0.08);
	}

	.dot {
		flex: none;
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--status-pending-dot);
	}

	.in_progress .dot {
		background: var(--status-progress-dot);
	}

	.done .dot {
		background: var(--status-done-dot);
	}

	.kind-icon {
		display: grid;
		flex: none;
		color: var(--event-dot);
	}

	.chip-text {
		display: grid;
		min-width: 0;
	}

	.chip-title,
	.chip-sub {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.chip.done .chip-title {
		color: var(--text-faint);
		text-decoration: line-through;
	}

	.chip-sub {
		font-size: 11px;
		color: var(--text-faint);
		font-variant-numeric: tabular-nums;
	}

	/* «Pendientes»: qué tan urgente es. */
	.note.late {
		color: var(--danger);
	}

	.note.today {
		color: var(--accent);
	}

	/* Si hay muchas pendientes, la lista se desplaza y «Sin fecha» sigue a la vista. */
	.chips.scroll {
		max-height: min(45vh, 420px);
		overflow-y: auto;
		margin: -2px;
		padding: 2px;
	}

	/* Columna derecha: «Pendientes» y «Sin fecha», siempre a la vista. */
	.side {
		position: sticky;
		top: 16px;
		display: grid;
		gap: 12px;
		min-width: 0;
	}

	.list {
		display: grid;
		gap: 8px;
		padding: 12px;
		border-radius: 10px;
		background: var(--bg-subtle);
		outline: 2px dashed transparent;
		outline-offset: -2px;
		transition:
			background 0.12s,
			outline-color 0.12s;
	}

	.undated.over {
		background: var(--accent-soft);
		outline-color: var(--accent);
	}

	.list h4 {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 0;
		font-size: 13px;
		font-weight: 600;
	}

	.count {
		font-weight: 400;
		color: var(--text-faint);
	}

	.hint,
	.none {
		margin: 0;
		font-size: 12px;
		color: var(--text-faint);
	}

	.agenda {
		display: none;
	}

	.agenda-day {
		display: grid;
		gap: 4px;
		padding: 10px 0;
		border-bottom: 1px solid var(--border);
	}

	.agenda-day h4 {
		margin: 0 0 2px;
		font-size: 13px;
		font-weight: 600;
		color: var(--text-muted);
	}

	.agenda-day h4::first-letter {
		text-transform: uppercase;
	}

	.agenda-day.today h4 {
		color: var(--danger);
	}

	.agenda-empty {
		color: var(--text-faint);
	}

	.agenda .chip {
		padding: 7px 10px;
		font-size: 13px;
	}

	@media (max-width: 1100px) {
		.layout {
			grid-template-columns: minmax(0, 1fr);
		}

		.side {
			position: static;
		}
	}

	@media (max-width: 720px) {
		.grids,
		.tips,
		.month-count {
			display: none;
		}

		.agenda {
			display: block;
		}
	}
</style>
