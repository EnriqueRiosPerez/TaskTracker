<script lang="ts">
	import type { Tag, Task } from '#lib/domain/types.ts';
	import { store } from '#lib/stores/app.svelte.ts';
	import Icon from './Icon.svelte';
	import Popover from './Popover.svelte';
	import TagChip from './TagChip.svelte';

	let { task, placeholder = '' }: { task: Task; placeholder?: string } = $props();

	let open = $state(false);
	let query = $state('');
	let active = $state(0);

	let selected = $derived(store.tagsOf(task));
	let trimmed = $derived(query.trim());
	let matches = $derived(
		store.tags
			.filter((t) => t.name.toLowerCase().includes(trimmed.toLowerCase()))
			.toSorted((a, b) => a.name.localeCompare(b.name))
	);
	let canCreate = $derived(trimmed !== '' && !store.findTagByName(trimmed));

	type Option = { kind: 'create'; name: string } | { kind: 'tag'; tag: Tag };
	let options = $derived<Option[]>([
		...(canCreate ? [{ kind: 'create' as const, name: trimmed }] : []),
		...matches.map((tag) => ({ kind: 'tag' as const, tag }))
	]);

	$effect(() => {
		// Al abrir o escribir, el primer resultado queda resaltado.
		void query;
		void open;
		active = 0;
	});

	async function choose(option: Option) {
		if (option.kind === 'create') {
			const tag = await store.createTag(option.name);
			if (!task.tagIds.includes(tag.id)) await store.toggleTaskTag(task.id, tag.id);
		} else {
			await store.toggleTaskTag(task.id, option.tag.id);
		}
		query = '';
	}

	function onKeyDown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			active = Math.min(active + 1, options.length - 1);
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			active = Math.max(active - 1, 0);
		} else if (event.key === 'Enter') {
			event.preventDefault();
			const option = options[active];
			if (option) choose(option);
		} else if (event.key === 'Backspace' && query === '' && selected.length > 0) {
			store.toggleTaskTag(task.id, selected[selected.length - 1].id);
		}
	}

	async function removeTagEverywhere(tag: Tag) {
		if (confirm(`¿Eliminar la etiqueta "${tag.name}"? Se quitará de todas las tareas.`)) {
			await store.deleteTag(tag.id);
		}
	}
</script>

<Popover bind:open label="Etiquetas" width={280}>
	{#snippet trigger()}
		<button
			type="button"
			class="trigger"
			class:empty={selected.length === 0}
			aria-label="Editar etiquetas"
			onclick={() => (open = !open)}
		>
			{#each selected as tag (tag.id)}
				<TagChip {tag} />
			{:else}
				<span class="placeholder">{placeholder}</span>
			{/each}
		</button>
	{/snippet}

	<div class="editor">
		{#each selected as tag (tag.id)}
			<TagChip {tag} onRemove={() => store.toggleTaskTag(task.id, tag.id)} />
		{/each}
		<input
			bind:value={query}
			onkeydown={onKeyDown}
			placeholder={selected.length ? '' : 'Busca o crea una etiqueta…'}
			aria-label="Buscar o crear etiqueta"
			{@attach (node) => node.focus()}
		/>
	</div>

	<p class="hint">Selecciona una opción o crea una nueva</p>

	<ul class="options">
		{#each options as option, i (option.kind === 'tag' ? option.tag.id : 'create')}
			<li class:active={i === active}>
				{#if option.kind === 'create'}
					<button type="button" class="option" onclick={() => choose(option)} onpointerenter={() => (active = i)}>
						<span class="create-label">Crear</span>
						<TagChip tag={{ id: '', name: option.name, color: 'gray', createdAt: '' }} />
					</button>
				{:else}
					<button type="button" class="option" onclick={() => choose(option)} onpointerenter={() => (active = i)}>
						<TagChip tag={option.tag} />
						{#if task.tagIds.includes(option.tag.id)}
							<span class="check"><Icon name="check" size={14} /></span>
						{/if}
					</button>
					<button
						type="button"
						class="icon-btn danger delete"
						aria-label="Eliminar etiqueta {option.tag.name}"
						title="Eliminar etiqueta"
						onclick={() => removeTagEverywhere(option.tag)}
					>
						<Icon name="trash" size={13} />
					</button>
				{/if}
			</li>
		{:else}
			<li class="none">Escribe para crear la primera etiqueta</li>
		{/each}
	</ul>
</Popover>

<style>
	.trigger {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
		width: 100%;
		min-height: 28px;
		padding: 4px 6px;
		border: 0;
		border-radius: 4px;
		background: transparent;
		text-align: left;
	}

	.trigger:hover {
		background: var(--bg-hover);
	}

	.placeholder {
		color: var(--text-faint);
	}

	.editor {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
		padding: 8px;
		border-bottom: 1px solid var(--border);
		background: var(--bg-subtle);
	}

	.editor input {
		flex: 1;
		min-width: 80px;
		padding: 2px;
		border: 0;
		outline: 0;
		background: transparent;
	}

	.hint {
		margin: 0;
		padding: 8px 12px 4px;
		font-size: 12px;
		color: var(--text-muted);
	}

	.options {
		margin: 0;
		padding: 0 4px 6px;
		list-style: none;
	}

	li {
		display: flex;
		align-items: center;
		border-radius: 4px;
	}

	li.active {
		background: var(--bg-hover);
	}

	.option {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		padding: 5px 8px;
		border: 0;
		background: transparent;
		text-align: left;
	}

	.create-label {
		color: var(--text-muted);
	}

	.check {
		margin-left: auto;
		color: var(--text-muted);
	}

	.delete {
		margin-right: 4px;
		opacity: 0;
	}

	li:hover .delete,
	.delete:focus-visible {
		opacity: 1;
	}

	.none {
		padding: 6px 8px;
		color: var(--text-faint);
	}
</style>
