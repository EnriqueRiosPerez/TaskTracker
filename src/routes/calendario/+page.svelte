<script lang="ts">
	import CalendarView from '#lib/components/CalendarView.svelte';
</script>

<svelte:head>
	<title>Calendario · TaskTracker</title>
</svelte:head>

<div class="page">
	<header class="head">
		<h1>Calendario</h1>
		<p>Tus tareas de todos los proyectos y tus eventos: juntas, citas y eventos externos.</p>
	</header>
	<CalendarView projectId={null} />
</div>

<style>
	.page {
		max-width: 1320px;
		margin: 0 auto;
		padding: 48px 40px 96px;
	}

	.head {
		margin-bottom: 24px;
	}

	h1 {
		margin: 0;
		font-size: 34px;
		font-weight: 700;
		line-height: 1.2;
		letter-spacing: -0.01em;
	}

	.head p {
		margin: 8px 0 0;
		color: var(--text-muted);
	}

	@media (max-width: 860px) {
		.page {
			padding: 24px 16px 80px;
		}

		h1 {
			font-size: 26px;
		}
	}
</style>
