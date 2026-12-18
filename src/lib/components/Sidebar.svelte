<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { isComplete } from '#lib/domain/progress.ts';
	import type { Area, ID } from '#lib/domain/types.ts';
	import { store } from '#lib/stores/app.svelte.ts';
	import { NO_AREA, ui } from '#lib/stores/ui.svelte.ts';
	import AreaBadge from './AreaBadge.svelte';
	import Avatar from './Avatar.svelte';
	import EditableText from './EditableText.svelte';
	import Icon from './Icon.svelte';
	import ThemeSwitch from './ThemeSwitch.svelte';

	let withoutArea = $derived(store.projectsOf(null));

	async function newArea() {
		const area = await store.createArea();
		ui.focusId = area.id;
		await goto(resolve('/area/[id]', { id: area.id }));
	}

	async function newProject(areaId: ID | null = null) {
		const project = await store.createProject('', areaId);
		const key = areaId ?? NO_AREA;
		if (ui.collapsedAreas.has(key)) ui.toggleArea(key);
		ui.focusId = project.id;
		await goto(resolve('/proyecto/[id]', { id: project.id }));
	}
</script>

{#snippet group(area: Area | null)}
	{@const key = area?.id ?? NO_AREA}
	{@const open = !ui.collapsedAreas.has(key)}
	{@const progress = store.progressOfArea(area?.id ?? null)}
	{@const projects = store.projectsOf(area?.id ?? null)}
	{@const name = area ? area.name || 'Sin título' : 'Sin área'}
	<li class="group">
		<div class="area-row" class:active={!!area && page.route.id === '/area/[id]' && page.params.id === area.id}>
			<button
				type="button"
				class="toggle"
				aria-expanded={open}
				aria-label="{open ? 'Plegar' : 'Desplegar'} {name}"
				onclick={() => ui.toggleArea(key)}
			>
				<span class="chev" class:open><Icon name="chevron" size={13} /></span>
			</button>
			{#if area}
				<a class="area-link" href={resolve('/area/[id]', { id: area.id })}>
					<AreaBadge {area} size={18} />
					<span class="name">{name}</span>
				</a>
			{:else}
				<span class="area-link no-area">
					<Icon name="folder" size={16} />
					<span class="name">{name}</span>
				</span>
			{/if}
			<button
				type="button"
				class="icon-btn add-in"
				aria-label="Nuevo proyecto en {name}"
				title="Nuevo proyecto en {name}"
				onclick={() => newProject(area?.id ?? null)}
			>
				<Icon name="plus" size={14} />
			</button>
			{#if area}
				<span class="pct" class:complete={isComplete(progress)} title="Avance del área">{progress.percent}%</span>
			{/if}
		</div>

		{#if open}
			<ul class="projects">
				{#each projects as project (project.id)}
					{@const projectProgress = store.progressOfProject(project.id)}
					<li>
						<a
							class="nav-item project"
							class:active={page.route.id === '/proyecto/[id]' && page.params.id === project.id}
							href={resolve('/proyecto/[id]', { id: project.id })}
						>
							<Icon name="page" size={15} />
							<span class="name">{project.name || 'Sin título'}</span>
							<span class="pct" class:complete={isComplete(projectProgress)}>{projectProgress.percent}%</span>
						</a>
					</li>
				{:else}
					<li class="empty nested">Sin proyectos</li>
				{/each}
			</ul>
		{/if}
	</li>
{/snippet}

<nav class="sidebar" class:open={ui.sidebarOpen} aria-label="Navegación">
	<div class="brand">
		<span class="logo"><Icon name="check" size={14} /></span>
		<span class="brand-name">TaskTracker</span>
	</div>

	<a class="nav-item" class:active={page.route.id === '/'} href={resolve('/')}>
		<Icon name="home" size={16} /> Inicio
	</a>
	<a class="nav-item" class:active={page.route.id === '/calendario'} href={resolve('/calendario')}>
		<Icon name="calendar" size={16} /> Calendario
	</a>

	<div class="section-head">
		<span>Áreas</span>
		<button type="button" class="icon-btn" aria-label="Nueva área" title="Nueva área" onclick={newArea}>
			<Icon name="plus" size={15} />
		</button>
	</div>

	<ul class="groups">
		{#each store.sortedAreas as area (area.id)}
			{@render group(area)}
		{:else}
			<li class="empty">Crea un área para agrupar tus proyectos.</li>
		{/each}
		{#if withoutArea.length > 0}
			{@render group(null)}
		{/if}
	</ul>

	<button type="button" class="nav-item add" onclick={newArea}>
		<Icon name="plus" size={16} /> Nueva área
	</button>
	<button type="button" class="nav-item add" onclick={() => newProject()}>
		<Icon name="plus" size={16} /> Nuevo proyecto
	</button>

	<div class="spacer"></div>

	<ThemeSwitch />

	{#if store.currentUser}
		{@const me = store.currentUser}
		<div class="me">
			<Avatar name={me.name} size={24} />
			<div class="me-name">
				<EditableText
					value={me.name}
					label="Tu nombre"
					placeholder="Tu nombre"
					onCommit={(name) => name && store.updateUser(me.id, { name })}
				/>
			</div>
			<span class="me-tag">tú</span>
		</div>
	{/if}
	{#if store.storage === 'cloud'}
		<div class="storage">
			<Icon name="cloud" size={12} />
			<span class="account" title="Guardado en Supabase · {store.account ?? ''}">Supabase · {store.account}</span>
			<button type="button" class="ghost-btn signout" title="Cerrar sesión" onclick={() => store.signOut()}>
				<Icon name="logout" size={12} /> Salir
			</button>
		</div>
	{:else}
		<p class="storage">
			<Icon name="database" size={12} /> Guardado en este navegador (IndexedDB)
		</p>
	{/if}
</nav>

<style>
	.sidebar {
		display: flex;
		flex-direction: column;
		gap: 1px;
		width: 248px;
		height: 100dvh;
		padding: 10px 8px 12px;
		overflow-y: auto;
		background: var(--bg-sidebar);
		border-right: 1px solid var(--border);
		color: var(--text-muted);
	}

	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 6px 8px 14px;
		color: var(--text);
	}

	.logo {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 6px;
		background: var(--text);
		color: var(--bg);
	}

	.brand-name {
		font-weight: 600;
	}

	.nav-item {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		min-height: 30px;
		padding: 4px 8px;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: inherit;
		text-align: left;
		text-decoration: none;
	}

	.nav-item:hover {
		background: var(--bg-hover);
		color: var(--text);
	}

	.nav-item.active {
		background: var(--bg-active);
		color: var(--text);
		font-weight: 500;
	}

	.section-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-top: 18px;
		padding: 0 4px 4px 8px;
		font-size: 12px;
		font-weight: 600;
		color: var(--text-faint);
	}

	.groups,
	.projects {
		display: grid;
		gap: 1px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.groups {
		margin-bottom: 6px;
	}

	.area-row {
		display: flex;
		align-items: center;
		gap: 2px;
		min-height: 30px;
		padding-right: 8px;
		border-radius: 6px;
	}

	.area-row:hover {
		background: var(--bg-hover);
		color: var(--text);
	}

	.area-row.active {
		background: var(--bg-active);
		color: var(--text);
	}

	.toggle {
		display: grid;
		flex: none;
		place-items: center;
		width: 20px;
		height: 24px;
		margin-left: 2px;
		padding: 0;
		border: 0;
		border-radius: 4px;
		background: transparent;
		color: var(--text-faint);
	}

	.toggle:hover {
		color: var(--text);
	}

	.chev {
		display: grid;
		transition: rotate 0.15s ease;
	}

	.chev.open {
		rotate: 90deg;
	}

	.area-link {
		display: flex;
		flex: 1;
		align-items: center;
		gap: 8px;
		min-width: 0;
		padding: 4px 4px 4px 2px;
		color: inherit;
		font-weight: 500;
		text-decoration: none;
	}

	.area-link.no-area {
		color: var(--text-faint);
		font-weight: 400;
	}

	.add-in {
		width: 22px;
		height: 22px;
	}

	/* En pantallas con mouse, «+» aparece al pasar por el área. */
	@media (hover: hover) {
		.add-in {
			opacity: 0;
		}

		.area-row:hover .add-in,
		.add-in:focus-visible {
			opacity: 1;
		}
	}

	.nav-item.project {
		min-height: 28px;
		padding-left: 30px;
	}

	.name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.pct {
		font-size: 11px;
		font-variant-numeric: tabular-nums;
		color: var(--text-faint);
	}

	.pct.complete {
		color: var(--success);
	}

	.empty {
		padding: 4px 8px;
		font-size: 13px;
		color: var(--text-faint);
	}

	.empty.nested {
		padding-left: 52px;
		font-size: 12px;
	}

	.add {
		color: var(--text-faint);
	}

	.spacer {
		flex: 1;
		min-height: 24px;
	}

	.me {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px 8px;
		border-radius: 6px;
		color: var(--text);
	}

	.me:hover {
		background: var(--bg-hover);
	}

	.me-name {
		flex: 1;
		min-width: 0;
		font-weight: 500;
	}

	.me-tag {
		font-size: 11px;
		color: var(--text-faint);
	}

	.storage {
		display: flex;
		align-items: center;
		gap: 6px;
		margin: 6px 8px 0;
		font-size: 11px;
		color: var(--text-faint);
	}

	.account {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.signout {
		flex: none;
		gap: 4px;
		margin-right: -6px;
		padding: 2px 6px;
		font-size: 11px;
		color: var(--text-faint);
	}

	@media (max-width: 860px) {
		.sidebar {
			position: fixed;
			inset: 0 auto 0 0;
			z-index: 50;
			translate: -100% 0;
			transition: translate 0.2s ease;
			box-shadow: var(--shadow-panel);
		}

		.sidebar.open {
			translate: 0 0;
		}
	}
</style>
