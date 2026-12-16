<script lang="ts">
	import type { Area } from '#lib/domain/types.ts';

	/** Cuadro de color con la inicial del área (sin área → gris con «·»). */
	let { area, size = 18 }: { area: Area | null | undefined; size?: number } = $props();

	let color = $derived(area?.color ?? 'gray');
	let initial = $derived(area ? (area.name.trim()[0] ?? '·').toUpperCase() : '·');
</script>

<span
	class="badge"
	aria-hidden="true"
	style:--size="{size}px"
	style:--badge-bg="var(--tag-{color}-bg)"
	style:--badge-fg="var(--tag-{color}-fg)"
>
	{initial}
</span>

<style>
	.badge {
		display: inline-grid;
		flex: none;
		place-items: center;
		width: var(--size);
		height: var(--size);
		border-radius: calc(var(--size) * 0.28);
		background: var(--badge-bg);
		color: var(--badge-fg);
		font-size: calc(var(--size) * 0.56);
		font-weight: 600;
		line-height: 1;
	}
</style>
