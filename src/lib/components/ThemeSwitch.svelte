<script lang="ts">
	import { ui, type ThemeChoice } from '#lib/stores/ui.svelte.ts';
	import Icon, { type IconName } from './Icon.svelte';

	const OPTIONS: { id: ThemeChoice; label: string; icon: IconName }[] = [
		{ id: 'system', label: 'Como el sistema', icon: 'monitor' },
		{ id: 'light', label: 'Claro', icon: 'sun' },
		{ id: 'dark', label: 'Oscuro', icon: 'moon' }
	];
</script>

<div class="theme">
	<span class="label" id="theme-label">Tema</span>
	<div class="segmented" role="group" aria-labelledby="theme-label">
		{#each OPTIONS as option (option.id)}
			<button
				type="button"
				aria-pressed={ui.theme === option.id}
				aria-label={option.label}
				title={option.label}
				onclick={() => ui.setTheme(option.id)}
			>
				<Icon name={option.icon} size={14} />
			</button>
		{/each}
	</div>
</div>

<style>
	.theme {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 4px 4px 4px 8px;
	}

	.label {
		font-size: 12px;
		color: var(--text-faint);
	}

	.segmented button {
		padding: 3px 9px;
	}
</style>
