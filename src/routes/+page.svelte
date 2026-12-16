<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Checkbox from '#lib/components/Checkbox.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import ProgressBar from '#lib/components/ProgressBar.svelte';
	import StatusSelect from '#lib/components/StatusSelect.svelte';
	import TagChip from '#lib/components/TagChip.svelte';
	import { formatTimes, formatWhen, hasEnded, placementOf } from '#lib/domain/schedule.ts';
	import type { Task } from '#lib/domain/types.ts';
	import { newEventWhen, store } from '#lib/stores/app.svelte.ts';
	import { ui } from '#lib/stores/ui.svelte.ts';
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

	async function newProject() {
		const project = await store.createProject();
		ui.focusId = project.id;
		await goto(resolve('/proyecto/[id]', { id: project.id }));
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
		<h2>Proyectos</h2>
		<div class="grid">
			{#each store.sortedProjects as project (project.id)}
				{@const progress = store.progressOfProject(project.id)}
				{@const counts = store.countTasks(project.id)}
				<a class="card" href={resolve('/proyecto/[id]', { id: project.id })}>
					<span class="card-title">
						<Icon name="page" size={16} />
						{project.name || 'Sin título'}
					</span>
					<ProgressBar {progress} size="lg" />
					<span class="card-meta">
						{progress.done} de {progress.total} completadas · {counts.tasks}
						{counts.tasks === 1 ? 'tarea' : 'tareas'}, {counts.subtasks}
						{counts.subtasks === 1 ? 'subtarea' : 'subtareas'}
					</span>
				</a>
			{/each}
			<button type="button" class="card new" onclick={newProject}>
				<Icon name="plus" size={16} /> Nuevo proyecto
			</button>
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
					{@const project = store.project(task.projectId)}
					{@const p = placementOf(task)}
					<li class:past={!!p && hasEnded(p, today, nowMinutes)}>
						<span class="event-icon"><Icon name="event" size={16} /></span>
						<div class="work-main">
							<button type="button" class="work-title" onclick={() => (ui.openTaskId = task.id)}>
								{task.title || 'Sin título'}
							</button>
							<span class="crumb">{project ? project.name || 'Sin título' : 'Personal'}</span>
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
		<h2>Mis pendientes <span class="count">{store.myOpenWork.length}</span></h2>
		{#if store.myOpenWork.length === 0}
			<p class="empty">No tienes pendientes asignados.</p>
		{:else}
			<ul class="work">
				{#each store.myOpenWork as task (task.id)}
					{@const parent = store.task(task.parentId)}
					{@const project = store.project(task.projectId)}
					<li>
						<Checkbox checked={false} label="Marcar como completada" onToggle={() => store.toggleDone(task.id)} />
						<div class="work-main">
							<button type="button" class="work-title" onclick={() => (ui.openTaskId = task.id)}>
								{task.title || 'Sin título'}
							</button>
							<span class="crumb">
								{[project ? project.name || 'Sin título' : 'Personal', parent && (parent.title || 'Sin título')]
									.filter(Boolean)
									.join(' › ')}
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

	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
		gap: 12px;
	}

	.card {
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

	.card:hover {
		border-color: var(--border-strong);
		background: var(--bg-subtle);
	}

	.card-title {
		display: flex;
		align-items: center;
		gap: 8px;
		font-weight: 600;
	}

	.card-meta {
		margin-top: auto;
		font-size: 12px;
		color: var(--text-muted);
	}

	.card.new {
		align-items: center;
		justify-content: center;
		flex-direction: row;
		gap: 6px;
		border-style: dashed;
		color: var(--text-muted);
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
