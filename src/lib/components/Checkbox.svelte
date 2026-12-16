<script lang="ts">
	let {
		checked,
		indeterminate = false,
		label,
		onToggle
	}: {
		checked: boolean;
		indeterminate?: boolean;
		label: string;
		onToggle: () => void;
	} = $props();
</script>

<input
	type="checkbox"
	aria-label={label}
	title={label}
	{checked}
	{@attach (node: HTMLInputElement) => {
		node.indeterminate = indeterminate && !checked;
	}}
	onchange={(event) => {
		// El estado real lo decide el store; devolvemos el control visual a `checked`.
		event.currentTarget.checked = checked;
		onToggle();
	}}
/>

<style>
	input {
		appearance: none;
		flex: none;
		display: grid;
		place-items: center;
		width: 16px;
		height: 16px;
		margin: 0;
		border: 1.5px solid var(--border-strong);
		border-radius: 4px;
		background: transparent;
		cursor: pointer;
		transition:
			background 0.12s,
			border-color 0.12s;
	}

	input:hover {
		border-color: var(--text-faint);
		background: var(--bg-hover);
	}

	input:checked {
		border-color: var(--accent);
		background: var(--accent)
			url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 6 9 17l-5-5'/%3E%3C/svg%3E")
			center / 11px no-repeat;
	}

	input:indeterminate {
		border-color: var(--accent);
		background: var(--accent-soft);
	}

	input:indeterminate::after {
		content: '';
		width: 8px;
		height: 2px;
		border-radius: 1px;
		background: var(--accent);
	}
</style>
