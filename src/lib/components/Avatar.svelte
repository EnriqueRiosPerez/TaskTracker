<script lang="ts">
	import { TAG_COLORS } from '#lib/domain/types.ts';

	let { name, size = 20 }: { name: string; size?: number } = $props();

	let initials = $derived(
		name
			.trim()
			.split(/\s+/)
			.slice(0, 2)
			.map((word) => word[0]?.toUpperCase() ?? '')
			.join('') || '?'
	);

	let color = $derived.by(() => {
		let hash = 0;
		for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
		const palette = TAG_COLORS.filter((c) => c !== 'gray');
		return palette[hash % palette.length];
	});
</script>

<span
	class="avatar"
	style:width="{size}px"
	style:height="{size}px"
	style:font-size="{Math.round(size * 0.45)}px"
	style:background="var(--tag-{color}-bg)"
	style:color="var(--tag-{color}-fg)"
	aria-hidden="true">{initials}</span
>

<style>
	.avatar {
		flex: none;
		display: inline-grid;
		place-items: center;
		border-radius: 50%;
		font-weight: 600;
		line-height: 1;
	}
</style>
