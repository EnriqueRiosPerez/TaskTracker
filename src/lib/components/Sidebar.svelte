<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { store } from '#lib/stores/app.svelte.ts';
	import { ui } from '#lib/stores/ui.svelte.ts';
	import Avatar from './Avatar.svelte';
	import EditableText from './EditableText.svelte';
	import Icon from './Icon.svelte';
	import ThemeSwitch from './ThemeSwitch.svelte';

	async function newProject() {
		const project = await store.createProject();
		ui.focusId = project.id;
		await goto(resolve('/proyecto/[id]', { id: project.id }));
	}
</script>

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
		<span>Proyectos</span>
		<button type="button" class="icon-btn" aria-label="Nuevo proyecto" title="Nuevo proyecto" onclick={newProject}>
			<Icon name="plus" size={15} />
		</button>
	</div>

	<ul class="projects">
		{#each store.sortedProjects as project (project.id)}
			{@const progress = store.progressOfProject(project.id)}
			<li>
				<a
					class="nav-item"
					class:active={page.params.id === project.id}
					href={resolve('/proyecto/[id]', { id: project.id })}
				>
					<Icon name="page" size={16} />
					<span class="project-name">{project.name || 'Sin título'}</span>
					<span class="pct" class:complete={progress.total > 0 && progress.done === progress.total}>
						{progress.percent}%
					</span>
				</a>
			</li>
		{:else}
			<li class="empty">Aún no hay proyectos</li>
		{/each}
	</ul>

	<button type="button" class="nav-item add" onclick={newProject}>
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
	<p class="storage">
		<Icon name="database" size={12} /> Guardado en este navegador (IndexedDB)
	</p>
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

	.projects {
		display: grid;
		gap: 1px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.project-name {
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
