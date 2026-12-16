<script lang="ts">
	import type { ID, Task } from '#lib/domain/types.ts';
	import { store } from '#lib/stores/app.svelte.ts';
	import Avatar from './Avatar.svelte';
	import Icon from './Icon.svelte';
	import Popover from './Popover.svelte';

	let { task, placeholder = '' }: { task: Task; placeholder?: string } = $props();

	let open = $state(false);
	let newName = $state('');
	let assignee = $derived(store.user(task.assigneeId));

	async function assign(id: ID | null) {
		await store.updateTask(task.id, { assigneeId: id });
		open = false;
	}

	async function addPerson(event: SubmitEvent) {
		event.preventDefault();
		const name = newName.trim();
		if (!name) return;
		const user = await store.createUser(name);
		newName = '';
		await assign(user.id);
	}
</script>

<Popover bind:open label="Asignar a" width={240}>
	{#snippet trigger()}
		<button type="button" class="trigger" aria-label="Cambiar asignado" onclick={() => (open = !open)}>
			{#if assignee}
				<Avatar name={assignee.name} />
				<span class="name">{assignee.name}</span>
			{:else}
				<span class="placeholder">{placeholder}</span>
			{/if}
		</button>
	{/snippet}

	<ul class="options">
		{#each store.users as user (user.id)}
			<li>
				<button type="button" class="option" onclick={() => assign(user.id)}>
					<Avatar name={user.name} />
					<span class="name">{user.name}</span>
					{#if user.id === store.currentUserId}<span class="you">tú</span>{/if}
					{#if user.id === task.assigneeId}<span class="check"><Icon name="check" size={14} /></span>{/if}
				</button>
			</li>
		{/each}
		<li>
			<button type="button" class="option muted" onclick={() => assign(null)}>
				<Icon name="user" size={16} /> Sin asignar
				{#if !task.assigneeId}<span class="check"><Icon name="check" size={14} /></span>{/if}
			</button>
		</li>
	</ul>

	<form class="add" onsubmit={addPerson}>
		<Icon name="plus" size={14} />
		<input bind:value={newName} placeholder="Agregar persona y Enter" aria-label="Nombre de la nueva persona" />
	</form>
</Popover>

<style>
	.trigger {
		display: flex;
		align-items: center;
		gap: 6px;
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

	.name {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.placeholder {
		color: var(--text-faint);
	}

	.options {
		margin: 0;
		padding: 4px;
		list-style: none;
	}

	.option {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		padding: 6px 8px;
		border: 0;
		border-radius: 4px;
		background: transparent;
		text-align: left;
	}

	.option:hover {
		background: var(--bg-hover);
	}

	.muted {
		color: var(--text-muted);
	}

	.you {
		font-size: 11px;
		color: var(--text-faint);
	}

	.check {
		margin-left: auto;
		color: var(--text-muted);
	}

	.add {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px 12px;
		border-top: 1px solid var(--border);
		color: var(--text-faint);
	}

	.add input {
		flex: 1;
		min-width: 0;
		border: 0;
		outline: 0;
		background: transparent;
	}
</style>
