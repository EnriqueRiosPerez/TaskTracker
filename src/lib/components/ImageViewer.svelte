<script lang="ts" module>
	import type { TaskImage } from '#lib/domain/types.ts';

	/** Imagen lista para mostrar: sin el base64 (ya convertido a `url` de objeto). */
	export type ShownImage = Omit<TaskImage, 'data'> & { url: string };
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import { formatBytes } from '#lib/domain/images.ts';
	import Icon from './Icon.svelte';

	let {
		images,
		index = $bindable(),
		onClose,
		onDelete
	}: {
		images: ShownImage[];
		index: number;
		onClose: () => void;
		onDelete: (image: ShownImage) => void;
	} = $props();

	let image = $derived(images[index]);
	let meta = $derived(
		image
			? [`${image.width} × ${image.height}`, formatBytes(image.size), images.length > 1 && `${index + 1} de ${images.length}`]
					.filter(Boolean)
					.join(' · ')
			: ''
	);
	let closeButton = $state<HTMLButtonElement>();

	function go(delta: number) {
		if (images.length > 1) index = (index + delta + images.length) % images.length;
	}

	// Fase de captura: Escape y las flechas se quedan aquí y no llegan al panel ni a la página.
	function onKeyDownCapture(event: KeyboardEvent) {
		if (event.key === 'Escape') onClose();
		else if (event.key === 'ArrowLeft') go(-1);
		else if (event.key === 'ArrowRight') go(1);
		else return;
		event.preventDefault();
		event.stopPropagation();
	}

	onMount(() => {
		const previous = document.activeElement as HTMLElement | null;
		closeButton?.focus();
		return () => previous?.focus?.();
	});
</script>

<svelte:window onkeydowncapture={onKeyDownCapture} />

{#if image}
	<div
		class="viewer"
		role="dialog"
		aria-modal="true"
		aria-label="Imagen {index + 1} de {images.length}: {image.name}"
		transition:fade={{ duration: 120 }}
	>
		<button type="button" class="backdrop" aria-label="Cerrar" tabindex="-1" onclick={onClose}></button>

		<header class="bar">
			<div class="info">
				<span class="name" title={image.name}>{image.name}</span>
				<span class="meta">{meta}</span>
			</div>
			<a class="bar-btn" href={image.url} download={image.name} title="Descargar">
				<Icon name="download" size={16} /> <span class="label">Descargar</span>
			</a>
			<button type="button" class="bar-btn danger" title="Eliminar" onclick={() => onDelete(image)}>
				<Icon name="trash" size={16} /> <span class="label">Eliminar</span>
			</button>
			<button type="button" class="bar-btn" aria-label="Cerrar" title="Cerrar (Esc)" bind:this={closeButton} onclick={onClose}>
				<Icon name="x" size={18} />
			</button>
		</header>

		<img src={image.url} alt={image.name} />

		{#if images.length > 1}
			<button type="button" class="nav prev" aria-label="Imagen anterior" title="Anterior (←)" onclick={() => go(-1)}>
				<Icon name="chevronLeft" size={22} />
			</button>
			<button type="button" class="nav next" aria-label="Imagen siguiente" title="Siguiente (→)" onclick={() => go(1)}>
				<Icon name="chevron" size={22} />
			</button>
		{/if}
	</div>
{/if}

<style>
	/* Siempre oscuro, como cualquier visor de fotos: la imagen manda. */
	.viewer {
		position: fixed;
		inset: 0;
		z-index: 90;
		display: grid;
		grid-template-rows: auto 1fr;
		place-items: center;
		color: rgba(255, 255, 255, 0.92);
	}

	.backdrop {
		position: absolute;
		inset: 0;
		border: 0;
		background: rgba(10, 10, 10, 0.88);
		cursor: zoom-out;
	}

	.bar {
		position: relative;
		display: flex;
		align-items: center;
		gap: 4px;
		width: 100%;
		padding: 10px 12px 10px 20px;
	}

	.info {
		display: grid;
		flex: 1;
		min-width: 0;
	}

	.name {
		overflow: hidden;
		font-weight: 500;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.meta {
		font-size: 12px;
		font-variant-numeric: tabular-nums;
		color: rgba(255, 255, 255, 0.6);
	}

	.bar-btn {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 32px;
		padding: 0 10px;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: inherit;
		font-size: 13px;
		text-decoration: none;
	}

	.bar-btn:hover {
		background: rgba(255, 255, 255, 0.12);
	}

	.bar-btn.danger:hover {
		background: rgba(229, 100, 95, 0.25);
		color: #ffb4b0;
	}

	img {
		position: relative;
		max-width: calc(100vw - 128px);
		max-height: calc(100dvh - 88px);
		object-fit: contain;
		border-radius: 4px;
		box-shadow: 0 8px 40px rgba(0, 0, 0, 0.5);
		/* Para ver bien PNG con transparencia */
		background: repeating-conic-gradient(#2a2a2a 0 25%, #333 0 50%) 0 0 / 16px 16px;
	}

	.nav {
		position: absolute;
		top: 50%;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		margin-top: -22px;
		border: 0;
		border-radius: 50%;
		background: rgba(255, 255, 255, 0.1);
		color: inherit;
	}

	.nav:hover {
		background: rgba(255, 255, 255, 0.2);
	}

	.prev {
		left: 16px;
	}

	.next {
		right: 16px;
	}

	@media (max-width: 640px) {
		.label {
			display: none;
		}

		img {
			max-width: 100vw;
		}

		.nav {
			top: auto;
			bottom: 16px;
		}
	}
</style>
