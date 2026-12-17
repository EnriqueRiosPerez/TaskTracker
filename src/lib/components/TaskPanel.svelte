<script lang="ts">
	import { resolve } from '$app/paths';
	import { untrack } from 'svelte';
	import { fly } from 'svelte/transition';
	import type { ID } from '#lib/domain/types.ts';
	import { store } from '#lib/stores/app.svelte.ts';
	import { ui } from '#lib/stores/ui.svelte.ts';
	import AssigneePicker from './AssigneePicker.svelte';
	import ClosedAt from './ClosedAt.svelte';
	import Checkbox from './Checkbox.svelte';
	import DateRange from './DateRange.svelte';
	import EditableText from './EditableText.svelte';
	import Icon from './Icon.svelte';
	import NoteEditor from './NoteEditor.svelte';
	import ProgressBar from './ProgressBar.svelte';
	import StatusSelect from './StatusSelect.svelte';
	import TagChip from './TagChip.svelte';
	import TagPicker from './TagPicker.svelte';

	let current = $derived(store.task(ui.openTaskId));
	let project = $derived(store.project(current?.projectId));
	let area = $derived(store.area(project?.areaId));
	let parent = $derived(store.task(current?.parentId));
	let subtasks = $derived(current ? store.subtasks(current.id) : []);
	let progress = $derived(current ? store.progressOfTask(current) : null);
	let newSubtask = $state('');
	let notes = $state<NoteEditor>();
	/** Se están arrastrando archivos sobre el panel. */
	let dropping = $state(false);

	const hasFiles = (event: DragEvent) => !!event.dataTransfer?.types.includes('Files');

	function onDragOver(event: DragEvent) {
		if (!hasFiles(event)) return;
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
		dropping = true;
	}

	function onDragLeave(event: DragEvent & { currentTarget: HTMLElement }) {
		if (!event.currentTarget.contains(event.relatedTarget as Node | null)) dropping = false;
	}

	function onDrop(event: DragEvent) {
		dropping = false;
		// Si cayó dentro de las notas, el editor ya la insertó donde se soltó.
		if (!hasFiles(event) || event.defaultPrevented) return;
		event.preventDefault();
		notes?.addFiles([...(event.dataTransfer?.files ?? [])]);
	}

	// Si la tarea abierta se elimina, se cierra el panel.
	$effect(() => {
		if (ui.openTaskId && store.status === 'ready' && !current) ui.openTaskId = null;
	});

	// Lo creado desde el calendario se descarta si se cierra sin escribir nada (como Google Calendar).
	let previousOpen: ID | null = null;
	$effect(() => {
		const id = ui.openTaskId;
		untrack(() => {
			const closed = previousOpen;
			previousOpen = id;
			if (!closed || closed === id || ui.draftId !== closed) return;
			ui.draftId = null;
			// Después de que el título pendiente (si lo hay) se guarde al desmontarse el panel.
			setTimeout(() => {
				const draft = store.task(closed);
				if (draft && !draft.title.trim() && !draft.description.trim() && store.imageCount(closed) === 0) {
					store.deleteTask(closed);
				}
			}, 0);
		});
	});

	function onWindowKeyDown(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !ui.openTaskId || event.defaultPrevented) return;
		// Dentro de un campo (o de las notas), el primer Escape solo sale del campo.
		if ((event.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
		ui.closePanel();
	}

	async function addSubtask(event: SubmitEvent) {
		event.preventDefault();
		const title = newSubtask.trim();
		if (!current || !title) return;
		newSubtask = '';
		await store.createTask(current.projectId, current.id, title);
	}

	function remove() {
		if (!current) return;
		const name = current.title || 'Sin título';
		const extra = subtasks.length ? ` y sus ${subtasks.length} subtareas` : '';
		const message = current.kind === 'event' ? `¿Eliminar el evento "${name}"?` : `¿Eliminar "${name}"${extra}?`;
		if (confirm(message)) store.deleteTask(current.id);
	}

	const dateFormat = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' });
	const formatDate = (iso: string) => dateFormat.format(new Date(iso));
</script>

<svelte:window onkeydown={onWindowKeyDown} />

{#if current}
	{@const task = current}
	{@const isEvent = task.kind === 'event'}
	{@const canBeEvent = store.canBeEvent(task)}
	<aside
		class="panel"
		class:dropping
		aria-label={isEvent ? 'Detalle del evento' : 'Detalle de la tarea'}
		transition:fly={{ x: 48, duration: 180 }}
		ondragover={onDragOver}
		ondragleave={onDragLeave}
		ondrop={onDrop}
	>
		{#if dropping}
			<div class="drop-overlay" aria-hidden="true">
				<Icon name="image" size={28} />
				<span>Suelta para agregar las imágenes a las notas</span>
			</div>
		{/if}
		<header class="panel-header">
			<nav class="crumbs" aria-label="Ubicación">
				{#if area}
					<a href={resolve('/area/[id]', { id: area.id })} onclick={() => ui.closePanel()}>
						{area.name || 'Sin título'}
					</a>
					<span class="sep">/</span>
				{/if}
				{#if project}
					<a href={resolve('/proyecto/[id]', { id: project.id })} onclick={() => ui.closePanel()}>
						{project.name || 'Sin título'}
					</a>
				{:else}
					<span class="personal">Personal</span>
				{/if}
				{#if parent}
					{@const parentTask = parent}
					<span class="sep">/</span>
					<button type="button" class="crumb-btn" onclick={() => (ui.openTaskId = parentTask.id)}>
						{parentTask.title || 'Sin título'}
					</button>
				{/if}
			</nav>
			<div class="header-actions">
				<button
					type="button"
					class="icon-btn danger"
					aria-label={isEvent ? 'Eliminar evento' : 'Eliminar tarea'}
					title="Eliminar"
					onclick={remove}
				>
					<Icon name="trash" size={15} />
				</button>
				<button type="button" class="icon-btn" aria-label="Cerrar panel" title="Cerrar (Esc)" onclick={() => ui.closePanel()}>
					<Icon name="x" size={16} />
				</button>
			</div>
		</header>

		{#key task.id}
			<div class="panel-body">
				{#if task.parentId}
					<p class="kind">Subtarea</p>
				{:else}
					<div class="segmented kind-switch" role="group" aria-label="Tipo">
						<button type="button" aria-pressed={!isEvent} onclick={() => store.setKind(task.id, 'task')}>
							<Icon name="task" size={14} /> Tarea
						</button>
						<button
							type="button"
							aria-pressed={isEvent}
							disabled={!canBeEvent}
							title={canBeEvent ? 'Junta o evento externo' : 'Una tarea con subtareas no puede ser evento'}
							onclick={() => store.setKind(task.id, 'event')}
						>
							<Icon name="event" size={14} /> Evento
						</button>
					</div>
				{/if}
				{#if isEvent}
					<p class="kind-note">Junta o evento externo: no tiene estado ni subtareas y no cuenta para el avance.</p>
				{/if}

				<EditableText
					class="panel-title"
					multiline
					enterCommits
					value={task.title}
					placeholder={isEvent ? 'Nombre del evento' : 'Sin título'}
					label="Título"
					focusKey={task.id}
					onCommit={(title) => store.updateTask(task.id, { title })}
				/>

				<dl class="props">
					{#if !isEvent}
						<div class="prop">
							<dt><Icon name="status" size={15} /> Estado</dt>
							<dd><StatusSelect {task} /></dd>
						</div>
					{/if}
					<div class="prop">
						<dt><Icon name="calendar" size={15} /> {isEvent ? 'Cuándo' : 'Fechas'}</dt>
						<dd><DateRange {task} placeholder="Vacío" /></dd>
					</div>
					{#if !isEvent && store.statusOf(task) === 'done' && task.completedAt}
						<div class="prop">
							<dt><Icon name="check" size={15} /> Cerrada</dt>
							<dd><ClosedAt {task} /></dd>
						</div>
					{/if}
					{#if !task.parentId}
						<div class="prop">
							<dt><Icon name="folder" size={15} /> Proyecto</dt>
							<dd>
								<select
									class="prop-select"
									aria-label="Proyecto"
									value={task.projectId ?? ''}
									onchange={(event) => store.moveToProject(task.id, event.currentTarget.value || null)}
								>
									<option value="">Personal (sin proyecto)</option>
									{#each store.sortedAreas as group (group.id)}
										{#if store.projectsOf(group.id).length > 0}
											<optgroup label={group.name || 'Sin título'}>
												{#each store.projectsOf(group.id) as option (option.id)}
													<option value={option.id}>{option.name || 'Sin título'}</option>
												{/each}
											</optgroup>
										{/if}
									{/each}
									{#if store.projectsOf(null).length > 0}
										<optgroup label="Sin área">
											{#each store.projectsOf(null) as option (option.id)}
												<option value={option.id}>{option.name || 'Sin título'}</option>
											{/each}
										</optgroup>
									{/if}
								</select>
							</dd>
						</div>
					{/if}
					<div class="prop">
						<dt><Icon name="tag" size={15} /> Etiquetas</dt>
						<dd><TagPicker {task} placeholder="Vacío" /></dd>
					</div>
					<div class="prop">
						<dt><Icon name="user" size={15} /> {isEvent ? 'Responsable' : 'Asignado a'}</dt>
						<dd><AssigneePicker {task} placeholder="Sin asignar" /></dd>
					</div>
					{#if progress && !isEvent}
						<div class="prop">
							<dt><Icon name="chart" size={15} /> Avance</dt>
							<dd class="progress-value">
								{#if subtasks.length}
									<ProgressBar {progress} />
									<span class="note">{progress.done} de {progress.total} subtareas</span>
								{:else}
									<span class="note">
										{task.projectId ? 'Sin subtareas: cuenta como 1 unidad del proyecto' : 'Personal: no suma a ningún proyecto'}
									</span>
								{/if}
							</dd>
						</div>
					{/if}
				</dl>

				{#if !task.parentId && !isEvent}
					<section class="block">
						<h3>
							<Icon name="subtasks" size={14} /> Subtareas
							{#if subtasks.length}<span class="badge">{progress?.done}/{progress?.total}</span>{/if}
						</h3>
						<ul class="subtasks">
							{#each subtasks as sub (sub.id)}
								<li class:done={sub.status === 'done'}>
									<Checkbox
										checked={sub.status === 'done'}
										label={sub.status === 'done' ? 'Marcar como pendiente' : 'Marcar como completada'}
										onToggle={() => store.toggleDone(sub.id)}
									/>
									<div class="sub-title">
										<EditableText
											value={sub.title}
											placeholder="Sin título"
											label="Título de la subtarea"
											onCommit={(title) => store.updateTask(sub.id, { title })}
										/>
									</div>
									<span class="sub-tags">
										{#each store.tagsOf(sub) as tag (tag.id)}<TagChip {tag} />{/each}
									</span>
									<button type="button" class="icon-btn" aria-label="Abrir subtarea" title="Abrir" onclick={() => (ui.openTaskId = sub.id)}>
										<Icon name="open" size={14} />
									</button>
								</li>
							{/each}
						</ul>
						<form class="add-sub" onsubmit={addSubtask}>
							<Icon name="plus" size={14} />
							<input bind:value={newSubtask} placeholder="Agregar subtarea y presionar Enter" aria-label="Nueva subtarea" />
						</form>
					</section>
				{/if}

				<section class="block notes-block" aria-label="Notas">
					<h3><Icon name="page" size={14} /> Notas</h3>
					<NoteEditor
						bind:this={notes}
						owner={{ type: 'task', id: task.id }}
						label={isEvent ? 'Notas del evento' : 'Notas de la tarea'}
						placeholder={isEvent
							? 'Agenda, acuerdos, enlace de la llamada… Escribe / para insertar bloques'
							: 'Qué hay que hacer, cómo se resolvió, capturas… Escribe / para insertar bloques'}
					/>
				</section>

				<p class="meta">
					Creada {formatDate(task.createdAt)} por {store.user(task.createdById)?.name ?? '—'}
					· Actualizada {formatDate(task.updatedAt)}
				</p>
			</div>
		{/key}
	</aside>
{/if}

<style>
	.panel {
		position: fixed;
		inset: 0 0 0 auto;
		z-index: 40;
		display: flex;
		flex-direction: column;
		width: min(520px, 100vw);
		background: var(--bg);
		box-shadow: var(--shadow-panel);
	}

	.drop-overlay {
		position: absolute;
		inset: 8px;
		z-index: 5;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 10px;
		border: 2px dashed var(--accent);
		border-radius: 10px;
		background: color-mix(in srgb, var(--bg) 82%, var(--accent));
		color: var(--accent);
		font-weight: 500;
		pointer-events: none;
	}

	.panel-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 10px 12px 10px 20px;
		border-bottom: 1px solid var(--border);
	}

	.crumbs {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		font-size: 13px;
		color: var(--text-muted);
	}

	.crumbs a,
	.crumb-btn,
	.personal {
		overflow: hidden;
		max-width: 200px;
		padding: 2px 4px;
		border: 0;
		border-radius: 4px;
		background: none;
		color: inherit;
		text-decoration: none;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.crumbs a:hover,
	.crumb-btn:hover {
		background: var(--bg-hover);
		color: var(--text);
	}

	.sep {
		color: var(--text-faint);
	}

	.header-actions {
		display: flex;
		gap: 4px;
	}

	.panel-body {
		flex: 1;
		overflow-y: auto;
		padding: 24px 32px 40px;
	}

	.kind {
		margin: 0 0 4px;
		font-size: 12px;
		font-weight: 500;
		color: var(--text-faint);
	}

	.kind-switch {
		margin-bottom: 10px;
	}

	.kind-switch button {
		padding: 3px 10px;
		font-size: 12px;
	}

	.kind-note {
		margin: -2px 0 10px;
		font-size: 12px;
		color: var(--text-faint);
	}

	.panel-body :global(.panel-title) {
		font-size: 26px;
		font-weight: 700;
		line-height: 1.25;
	}

	.props {
		display: grid;
		gap: 2px;
		margin: 20px 0 8px;
	}

	.prop {
		display: grid;
		grid-template-columns: 140px 1fr;
		align-items: center;
		min-height: 34px;
	}

	dt {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--text-muted);
	}

	dd {
		min-width: 0;
		margin: 0;
	}

	.prop-select {
		max-width: 100%;
		padding: 4px 6px;
		border: 0;
		border-radius: 4px;
		background: transparent;
		font-size: 14px;
		cursor: pointer;
	}

	.prop-select:hover {
		background: var(--bg-hover);
	}

	.prop-select option {
		background: var(--bg-elevated);
		color: var(--text);
	}

	.progress-value {
		display: grid;
		gap: 2px;
		padding: 4px 6px;
	}

	.note {
		font-size: 12px;
		color: var(--text-muted);
	}

	.block {
		margin-top: 24px;
		padding-top: 16px;
		border-top: 1px solid var(--border);
	}

	h3 {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0 0 10px;
		font-size: 13px;
		font-weight: 600;
		color: var(--text-muted);
	}

	.badge {
		font-weight: 400;
		font-variant-numeric: tabular-nums;
		color: var(--text-faint);
	}

	.subtasks {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.subtasks li {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 36px;
		padding: 0 4px;
		border-radius: 4px;
	}

	.subtasks li:hover {
		background: var(--bg-hover);
	}

	.sub-title {
		flex: 1;
		min-width: 0;
	}

	.subtasks li.done .sub-title {
		color: var(--text-faint);
		text-decoration: line-through;
	}

	.sub-tags {
		display: flex;
		gap: 4px;
	}

	.add-sub {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 36px;
		padding: 0 4px;
		color: var(--text-faint);
	}

	.add-sub input {
		flex: 1;
		border: 0;
		outline: 0;
		background: transparent;
	}

	.meta {
		margin: 32px 0 0;
		font-size: 12px;
		color: var(--text-faint);
	}

	@media (max-width: 560px) {
		.panel-body {
			padding: 20px 16px 32px;
		}

		.prop {
			grid-template-columns: 112px 1fr;
		}
	}
</style>
