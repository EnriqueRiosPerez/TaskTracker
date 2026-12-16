<script lang="ts">
	import { STATUS_LABEL, type TaskStatus } from '#lib/domain/types.ts';

	let { status }: { status: TaskStatus } = $props();
</script>

<span class="badge {status}"><span class="dot"></span>{STATUS_LABEL[status]}</span>

<style>
	.badge {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 22px;
		padding: 0 8px;
		border-radius: 999px;
		background: var(--badge-bg);
		font-size: 12px;
		font-weight: 500;
		white-space: nowrap;
	}

	.dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--badge-dot);
	}

	.pending {
		--badge-bg: var(--status-pending-bg);
		--badge-dot: var(--status-pending-dot);
	}

	.in_progress {
		--badge-bg: var(--status-progress-bg);
		--badge-dot: var(--status-progress-dot);
	}

	.done {
		--badge-bg: var(--status-done-bg);
		--badge-dot: var(--status-done-dot);
	}
</style>
