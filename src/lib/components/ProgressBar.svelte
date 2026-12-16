<script lang="ts">
	import type { Progress } from '#lib/domain/progress.ts';

	let {
		progress,
		size = 'md',
		label = true
	}: { progress: Progress; size?: 'sm' | 'md' | 'lg'; label?: boolean } = $props();

	let complete = $derived(progress.total > 0 && progress.done === progress.total);
</script>

<div class="progress {size}" class:complete>
	<div
		class="track"
		role="progressbar"
		aria-valuemin={0}
		aria-valuemax={100}
		aria-valuenow={progress.percent}
		aria-label="Avance {progress.percent} %"
	>
		<div class="fill" style:width="{progress.percent}%"></div>
	</div>
	{#if label}
		<span class="value">{progress.percent}%</span>
	{/if}
</div>

<style>
	.progress {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.track {
		flex: 1;
		min-width: 40px;
		height: 6px;
		border-radius: 999px;
		background: var(--track);
		overflow: hidden;
	}

	.sm .track {
		height: 4px;
	}

	.lg .track {
		height: 8px;
	}

	.fill {
		height: 100%;
		border-radius: inherit;
		background: var(--accent);
		transition: width 0.35s cubic-bezier(0.2, 0.8, 0.2, 1);
	}

	.complete .fill {
		background: var(--success);
	}

	.value {
		flex: none;
		min-width: 3.2ch;
		text-align: right;
		font-size: 12px;
		font-variant-numeric: tabular-nums;
		color: var(--text-muted);
	}
</style>
