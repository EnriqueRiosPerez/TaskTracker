<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import AreaBadge from '#lib/components/AreaBadge.svelte';
	import Checkbox from '#lib/components/Checkbox.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ProgressBar from '#lib/components/ProgressBar.svelte';
	import ProjectCard from '#lib/components/ProjectCard.svelte';
	import StatusSelect from '#lib/components/StatusSelect.svelte';
	import TagChip from '#lib/components/TagChip.svelte';
	import { formatTimes, formatWhen, hasEnded, placementOf } from '#lib/domain/schedule.ts';
	import type { Area, ID, Task } from '#lib/domain/types.ts';
	import { newEventWhen, store } from '#lib/stores/app.svelte.ts';
	import { NO_AREA, ui } from '#lib/stores/ui.svelte.ts';
	import { formatLong, todayKey } from '#lib/utils/dates.ts';

	const todayLabel = new Intl.DateTimeFormat('es', {
		weekday: 'long',
		day: 'numeric',
		month: 'long'
	}).format(new Date());
	const today = todayKey();

	const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes();

	/** «Hoy, 10:00–10:30», «Mañana · todo el día», «sábado 28 de noviembre, 09:00–10:00». */
	function eventWhen(task: Task) {
		const p = placementOf(task);
		if (!p) return '';
		if (p.start !== p.end) return formatWhen(task);
		const day = p.start === today ? 'Hoy' : formatLong(p.start);
		return p.startMin === null ? `${day} · todo el día` : `${day}, ${formatTimes(p)}`;
	}

	/** Evento personal nuevo, hoy a la siguiente hora. */
	async function newEvent() {
		const task = await store.createTask(null, null, '', { kind: 'event', ...newEventWhen() });
		ui.openNew(task.id, { draft: true });
	}

	async function newProject(areaId: ID | null) {
		const project = await store.createProject('', areaId);
		ui.focusId = project.id;
		await goto(resolve('/proyecto/[id]', { id: project.id }));
	}

	async function newArea() {
		const area = await store.createArea();
		ui.focusId = area.id;
		await goto(resolve('/area/[id]', { id: area.id }));
	}

	/** Un bloque por área, y al final «Sin área» si hay proyectos sueltos (o aún no hay áreas). */
	let groups = $derived<{ key: string; area: Area | null }[]>([
		...store.sortedAreas.map((area) => ({ key: area.id, area })),
		...(store.projectsOf(null).length > 0 || store.areas.length === 0 ? [{ key: NO_AREA, area: null }] : [])
	]);

	/** Filtro de «Mis pendientes»: todas, un área, o `NO_AREA` (proyectos sin área y lo personal). */
	let areaFilter = $state<string>('all');
	let filter = $derived(areaFilter === NO_AREA || store.area(areaFilter) ? areaFilter : 'all');
	let myWork = $derived(
		filter === 'all'
			? store.myOpenWork
			: store.myOpenWork.filter((t) => (store.areaOfProject(t.projectId)?.id ?? NO_AREA) === filter)
	);

	/** «Área › Proyecto» o «Personal». */
	function whereOf(task: Task) {
		const project = store.project(task.projectId);
		if (!project) return ['Personal'];
		const area = store.area(project.areaId);
		return [area && (area.name || 'Sin título'), project.name || 'Sin título'].filter(Boolean);
	}
</script>

<svelte:head>
	<title>Inicio · TaskTracker</title>
</svelte:head>

<div class="page">
	<header class="hero">
		<p class="date">{todayLabel}</p>
		<h1>Hola, {store.currentUser?.name ?? 'Usuario'}</h1>
	</header>

	<section>
		<h2>
			Áreas y proyectos
			<button type="button" class="ghost-btn head-action" onclick={newArea}>
				<Icon name="plus" size={14} /> Nueva área
			</button>
		</h2>
		<div class="areas">
			{#each groups as group (group.key)}
				{@const areaId = group.area?.id ?? null}
				{@const progress = store.progressOfArea(areaId)}
				{@const stats = store.areaStats(areaId)}
				<div class="area-block">
					<header class="area-head">
						{#if group.area}
							<a class="area-name" href={resolve('/area/[id]', { id: group.area.id })}>
								<AreaBadge area={group.area} size={20} />
								<span>{group.area.name || 'Sin título'}</span>
							</a>
							<span class="area-progress"><ProgressBar {progress} /></span>
							<span class="area-meta">
								{progress.done} de {progress.total} · {stats.projects}
								{stats.projects === 1 ? 'proyecto' : 'proyectos'}
							</span>
						{:else}
							<span class="area-name none"><Icon name="folder" size={16} /> Sin área</span>
							<span class="area-meta">
								{stats.projects}
								{stats.projects === 1 ? 'proyecto' : 'proyectos'}
							</span>
						{/if}
					</header>
					<div class="grid">
						{#each store.projectsOf(areaId) as project (project.id)}
							<ProjectCard {project} />
						{/each}
						<button type="button" class="card new" onclick={() => newProject(areaId)}>
							<Icon name="plus" size={16} /> Nuevo proyecto
						</button>
					</div>
				</div>
			{/each}
		</div>
	</section>

	<section>
		<h2>
			Próximos eventos <span class="count">{store.upcomingEvents.length}</span>
			<button type="button" class="ghost-btn head-action" onclick={newEvent}>
				<Icon name="plus" size={14} /> Nuevo evento
			</button>
		</h2>
		{#if store.upcomingEvents.length === 0}
			<p class="empty">No tienes eventos en los próximos 7 días.</p>
		{:else}
			<ul class="work">
				{#each store.upcomingEvents as task (task.id)}
					{@const p = placementOf(task)}
					<li class:past={!!p && hasEnded(p, today, nowMinutes)}>
						<span class="event-icon"><Icon name="event" size={16} /></span>
						<div class="work-main">
							<button type="button" class="work-title" onclick={() => (ui.openTaskId = task.id)}>
								{task.title || 'Sin título'}
							</button>
							<span class="crumb">{whereOf(task).join(' › ')}</span>
						</div>
						<span class="tags">
							{#each store.tagsOf(task) as tag (tag.id)}<TagChip {tag} />{/each}
						</span>
						<span class="when">{eventWhen(task)}</span>
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section>
		<h2>
			Mis pendientes <span class="count">{myWork.length}</span>
			{#if store.sortedAreas.length > 0}
				<select class="filter head-action" aria-label="Filtrar pendientes por área" bind:value={areaFilter}>
					<option value="all">Todas las áreas</option>
					{#each store.sortedAreas as area (area.id)}
						<option value={area.id}>{area.name || 'Sin título'}</option>
					{/each}
					<option value={NO_AREA}>Sin área y personales</option>
				</select>
			{/if}
		</h2>
		{#if myWork.length === 0}
			<p class="empty">
				{filter === 'all' ? 'No tienes pendientes asignados.' : 'No tienes pendientes en esta área.'}
			</p>
		{:else}
			<ul class="work">
				{#each myWork as task (task.id)}
					{@const parent = store.task(task.parentId)}
					<li>
						<Checkbox checked={false} label="Marcar como completada" onToggle={() => store.toggleDone(task.id)} />
						<div class="work-main">
							<button type="button" class="work-title" onclick={() => (ui.openTaskId = task.id)}>
								{task.title || 'Sin título'}
							</button>
							<span class="crumb">
								{[...whereOf(task), parent && (parent.title || 'Sin título')].filter(Boolean).join(' › ')}
							</span>
						</div>
						<span class="tags">
							{#each store.tagsOf(task) as tag (tag.id)}<TagChip {tag} />{/each}
						</span>
						<StatusSelect {task} />
						<span class="due" class:overdue={!!task.dueDate && task.dueDate < today}>
							{formatWhen(task)}
						</span>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</div>

<style>
	.page {
		max-width: 960px;
		margin: 0 auto;
		padding: 56px 48px 80px;
	}

	.hero {
		margin-bottom: 36px;
	}

	.date {
		margin: 0 0 4px;
		color: var(--text-muted);
	}

	.date::first-letter {
		text-transform: uppercase;
	}

	h1 {
		margin: 0;
		font-size: 32px;
		font-weight: 700;
		letter-spacing: -0.01em;
	}

	section + section {
		margin-top: 40px;
	}

	h2 {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0 0 12px;
		font-size: 14px;
		font-weight: 600;
		color: var(--text-muted);
	}

	.count {
		font-weight: 400;
		color: var(--text-faint);
	}

	.head-action {
		margin-left: auto;
		font-size: 13px;
		font-weight: 400;
	}

	.event-icon {
		display: grid;
		place-items: center;
		width: 16px;
		color: var(--event-dot);
	}

	.when {
		white-space: nowrap;
		font-size: 12px;
		font-variant-numeric: tabular-nums;
		text-align: right;
		color: var(--text-muted);
	}

	.when::first-letter {
		text-transform: uppercase;
	}

	.work li.past {
		opacity: 0.55;
	}

	.filter {
		max-width: 200px;
		padding: 3px 6px;
		border: 0;
		border-radius: 5px;
		background: transparent;
		color: var(--text-muted);
		font-size: 13px;
		font-weight: 400;
		cursor: pointer;
	}

	.filter:hover {
		background: var(--bg-hover);
		color: var(--text);
	}

	.areas {
		display: grid;
		gap: 28px;
	}

	.area-head {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px 16px;
		margin-bottom: 10px;
	}

	.area-name {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		margin-left: -6px;
		padding: 2px 6px;
		border-radius: 5px;
		font-size: 15px;
		font-weight: 600;
		text-decoration: none;
	}

	a.area-name:hover {
		background: var(--bg-hover);
	}

	.area-name.none {
		color: var(--text-muted);
		font-size: 14px;
		font-weight: 500;
	}

	.area-progress {
		width: 180px;
	}

	.area-meta {
		font-size: 12px;
		font-variant-numeric: tabular-nums;
		color: var(--text-faint);
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
		gap: 12px;
	}

	.card.new {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		min-height: 120px;
		border: 1px dashed var(--border-strong);
		border-radius: 10px;
		background: transparent;
		color: var(--text-muted);
	}

	.card.new:hover {
		background: var(--bg-subtle);
		color: var(--text);
	}

	.empty {
		margin: 0;
		color: var(--text-faint);
	}

	.work {
		margin: 0;
		padding: 0;
		list-style: none;
		border-top: 1px solid var(--border);
	}

	.work li {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 48px;
		padding: 6px 4px;
		border-bottom: 1px solid var(--border);
	}

	.work-main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}

	.work-title {
		overflow: hidden;
		padding: 0;
		border: 0;
		background: none;
		font-weight: 500;
		text-align: left;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.work-title:hover {
		text-decoration: underline;
		text-decoration-color: var(--border-strong);
	}

	.crumb {
		overflow: hidden;
		font-size: 12px;
		color: var(--text-faint);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.tags {
		display: flex;
		gap: 4px;
	}

	.due {
		min-width: 72px;
		white-space: nowrap;
		font-size: 12px;
		text-align: right;
		color: var(--text-muted);
	}

	.due.overdue {
		color: var(--danger);
	}

	@media (max-width: 640px) {
		.page {
			padding: 28px 16px 64px;
		}

		.tags {
			display: none;
		}

		.when {
			white-space: normal;
			max-width: 120px;
		}
	}
</style>
