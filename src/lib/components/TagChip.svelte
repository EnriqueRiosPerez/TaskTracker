<script lang="ts">
	import type { Tag } from '#lib/domain/types.ts';

	let { tag, onRemove }: { tag: Tag; onRemove?: () => void } = $props();
</script>

<span class="chip" style:--chip-bg="var(--tag-{tag.color}-bg)" style:--chip-fg="var(--tag-{tag.color}-fg)">
	<span class="name">{tag.name}</span>
	{#if onRemove}
		<button
			type="button"
			class="remove"
			aria-label="Quitar etiqueta {tag.name}"
			onclick={(event) => {
				event.stopPropagation();
				onRemove();
			}}>×</button
		>
	{/if}
</span>

<style>
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		max-width: 100%;
		height: 20px;
		padding: 0 6px;
		border-radius: 4px;
		background: var(--chip-bg);
		color: var(--chip-fg);
		font-size: 12px;
		line-height: 20px;
		white-space: nowrap;
	}

	.name {
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.remove {
		display: grid;
		place-items: center;
		width: 14px;
		height: 14px;
		margin-right: -2px;
		padding: 0;
		border: 0;
		border-radius: 3px;
		background: transparent;
		color: inherit;
		opacity: 0.6;
		font-size: 13px;
		line-height: 1;
	}

	.remove:hover {
		opacity: 1;
		background: rgba(0, 0, 0, 0.08);
	}
</style>
