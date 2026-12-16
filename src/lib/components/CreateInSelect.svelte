<script lang="ts">
	import type { ID, Project } from '#lib/domain/types.ts';
	import Icon from './Icon.svelte';

	/** En las vistas de un área: en qué proyecto se crea lo nuevo (como el selector de lista de ClickUp). */
	let { projects, value, onChange }: { projects: Project[]; value: ID | null; onChange: (id: ID) => void } =
		$props();
</script>

{#if projects.length > 0}
	<label class="create-in" title="Proyecto donde se crea lo nuevo">
		<Icon name="folder" size={14} />
		<span class="label">Crear en</span>
		<select value={value ?? ''} onchange={(event) => onChange(event.currentTarget.value)}>
			{#each projects as project (project.id)}
				<option value={project.id}>{project.name || 'Sin título'}</option>
			{/each}
		</select>
	</label>
{/if}

<style>
	.create-in {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 28px;
		padding: 0 4px 0 8px;
		border-radius: 6px;
		color: var(--text-faint);
		font-size: 13px;
	}

	.create-in:hover {
		background: var(--bg-hover);
	}

	.label {
		color: var(--text-muted);
	}

	select {
		max-width: 180px;
		padding: 2px 4px;
		border: 0;
		border-radius: 4px;
		background: transparent;
		color: var(--text);
		font-weight: 500;
		cursor: pointer;
	}
</style>
