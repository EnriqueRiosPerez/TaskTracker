<script lang="ts">
	import { onDestroy } from 'svelte';
	import { MAX_IMAGE_BYTES, formatBytes } from '#lib/domain/images.ts';
	import type { Task, TaskImage } from '#lib/domain/types.ts';
	import { store } from '#lib/stores/app.svelte.ts';
	import { base64ToBlob, pastedName } from '#lib/utils/imageFile.ts';
	import Icon from './Icon.svelte';
	import ImageViewer, { type ShownImage } from './ImageViewer.svelte';

	let { task }: { task: Task } = $props();

	/** `null` mientras se cargan. Sin el base64 en memoria: cada una se muestra con una URL de objeto. */
	let images = $state.raw<ShownImage[] | null>(null);
	let pending = $state(0);
	let errors = $state<string[]>([]);
	let viewing = $state<number | null>(null);
	let input = $state<HTMLInputElement>();

	let count = $derived(store.imageCount(task.id));

	function toShown({ data, ...image }: TaskImage): ShownImage {
		return { ...image, url: URL.createObjectURL(base64ToBlob(data, image.mimeType)) };
	}

	$effect(() => {
		const taskId = task.id;
		let cancelled = false;
		store.listImages(taskId).then((list) => {
			if (cancelled) return;
			// Lo que se agregó mientras cargaba ya está en `images`: no duplicarlo.
			const already = new Set((images ?? []).map((i) => i.id));
			images = [...list.filter((i) => !already.has(i.id)).map(toShown), ...(images ?? [])];
		});
		return () => {
			cancelled = true;
		};
	});

	onDestroy(() => {
		for (const image of images ?? []) URL.revokeObjectURL(image.url);
	});

	/** También la usa el panel al soltar archivos en cualquier parte de él. */
	export async function addFiles(files: File[]) {
		const list = files.filter((f) => !f.type || f.type.startsWith('image/'));
		if (list.length === 0) {
			errors = ['Solo se pueden adjuntar imágenes.'];
			return;
		}
		errors = [];
		pending += list.length;
		const result = await store.addImages(task.id, list, (image) => {
			pending = Math.max(0, pending - 1);
			images = [...(images ?? []), toShown(image)];
		});
		pending = Math.max(0, pending - result.errors.length);
		errors = result.errors;
	}

	function onPick(event: Event & { currentTarget: HTMLInputElement }) {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = ''; // permite volver a elegir el mismo archivo
		if (files.length) addFiles(files);
	}

	/** Ctrl+V con una imagen (p. ej. una captura de pantalla) mientras el panel está abierto. */
	function onPaste(event: ClipboardEvent) {
		const files = [...(event.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
		if (files.length === 0 || viewing !== null) return;
		const target = event.target as HTMLElement | null;
		if (target !== document.body && !target?.closest?.('.panel')) return;
		event.preventDefault();
		addFiles(
			files.map((f) =>
				!f.name || /^image\.\w+$/i.test(f.name) ? new File([f], pastedName(f.type), { type: f.type }) : f
			)
		);
	}

	async function remove(image: ShownImage) {
		if (!confirm(`¿Eliminar la imagen "${image.name}"?`)) return;
		const list = images ?? [];
		const at = list.findIndex((i) => i.id === image.id);
		images = list.filter((i) => i.id !== image.id);
		URL.revokeObjectURL(image.url);
		if (viewing !== null) {
			if (images.length === 0) viewing = null;
			else if (viewing >= images.length || viewing > at) viewing = Math.max(0, viewing - 1);
		}
		await store.deleteImage(image);
	}
</script>

<svelte:window onpaste={onPaste} />

<section class="block" aria-label="Imágenes">
	<h3>
		<Icon name="image" size={14} /> Imágenes
		{#if count}<span class="badge">{count}</span>{/if}
		<button type="button" class="ghost-btn add" onclick={() => input?.click()}>
			<Icon name="plus" size={13} /> Agregar
		</button>
	</h3>
	<input
		bind:this={input}
		class="sr-only"
		type="file"
		accept="image/*"
		multiple
		tabindex="-1"
		aria-label="Elegir imágenes"
		onchange={onPick}
	/>

	{#if images === null && count > 0}
		<p class="hint">Cargando {count === 1 ? 'imagen' : `${count} imágenes`}…</p>
	{:else if (images?.length ?? 0) > 0 || pending > 0}
		<ul class="grid">
			{#each images ?? [] as image, i (image.id)}
				<li class="thumb">
					<button type="button" class="open" title="{image.name} · {formatBytes(image.size)}" onclick={() => (viewing = i)}>
						<img src={image.url} alt={image.name} decoding="async" />
					</button>
					<div class="actions">
						<a class="act" href={image.url} download={image.name} aria-label="Descargar {image.name}" title="Descargar">
							<Icon name="download" size={14} />
						</a>
						<button type="button" class="act danger" aria-label="Eliminar {image.name}" title="Eliminar" onclick={() => remove(image)}>
							<Icon name="trash" size={14} />
						</button>
					</div>
				</li>
			{/each}
			{#each { length: pending }, i}
				<li class="thumb saving" aria-live="polite">Guardando…</li>
			{/each}
		</ul>
	{/if}

	<button type="button" class="dropzone" class:compact={(images?.length ?? 0) > 0} onclick={() => input?.click()}>
		<Icon name="image" size={16} />
		<span>
			Arrastra imágenes aquí, pégalas con <kbd>Ctrl</kbd>+<kbd>V</kbd> o haz clic para elegir.
			<span class="fine">PNG, JPG, WebP o GIF · hasta {formatBytes(MAX_IMAGE_BYTES)} · las grandes se reducen a 2560 px</span>
		</span>
	</button>

	{#each errors as message (message)}
		<p class="error" role="alert">{message}</p>
	{/each}
</section>

{#if viewing !== null && images && images.length > 0}
	<ImageViewer {images} bind:index={viewing} onClose={() => (viewing = null)} onDelete={remove} />
{/if}

<style>
	.block {
		margin-top: 24px;
		padding-top: 16px;
		border-top: 1px solid var(--border);
	}

	h3 {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0 0 10px;
		font-size: 13px;
		font-weight: 600;
		color: var(--text-muted);
	}

	.badge {
		font-weight: 400;
		font-variant-numeric: tabular-nums;
		color: var(--text-faint);
	}

	.add {
		margin-left: auto;
		padding: 2px 6px;
		font-size: 12px;
		font-weight: 400;
	}

	.hint {
		margin: 0 0 8px;
		font-size: 12px;
		color: var(--text-faint);
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
		gap: 8px;
		margin: 0 0 8px;
		padding: 0;
		list-style: none;
	}

	.thumb {
		position: relative;
		aspect-ratio: 4 / 3;
		overflow: hidden;
		border-radius: 6px;
		background: var(--bg-subtle);
		box-shadow: 0 0 0 1px var(--border);
	}

	.open {
		display: block;
		width: 100%;
		height: 100%;
		padding: 0;
		border: 0;
		background: none;
		cursor: zoom-in;
	}

	.open img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.actions {
		position: absolute;
		top: 4px;
		right: 4px;
		display: flex;
		gap: 2px;
		opacity: 0;
		transition: opacity 0.12s;
	}

	.thumb:hover .actions,
	.thumb:focus-within .actions {
		opacity: 1;
	}

	@media (hover: none) {
		.actions {
			opacity: 1;
		}
	}

	.act {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		padding: 0;
		border: 0;
		border-radius: 5px;
		background: rgba(15, 15, 15, 0.6);
		color: #fff;
	}

	.act:hover {
		background: rgba(15, 15, 15, 0.8);
	}

	.act.danger:hover {
		background: var(--danger);
	}

	.saving {
		display: grid;
		place-items: center;
		font-size: 12px;
		color: var(--text-faint);
		animation: pulse 1.2s ease-in-out infinite;
	}

	@keyframes pulse {
		50% {
			opacity: 0.5;
		}
	}

	.dropzone {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		padding: 16px;
		border: 1px dashed var(--border-strong);
		border-radius: 8px;
		background: transparent;
		color: var(--text-muted);
		font-size: 13px;
		line-height: 1.45;
		text-align: left;
	}

	.dropzone:hover {
		background: var(--bg-hover);
		color: var(--text);
	}

	.dropzone.compact {
		padding: 8px 12px;
		font-size: 12px;
	}

	.dropzone.compact .fine {
		display: none;
	}

	.fine {
		display: block;
		margin-top: 2px;
		font-size: 12px;
		color: var(--text-faint);
	}

	kbd {
		padding: 0 4px;
		border: 1px solid var(--border-strong);
		border-radius: 3px;
		font-family: inherit;
		font-size: 11px;
	}

	.error {
		margin: 6px 0 0;
		font-size: 12px;
		color: var(--danger);
	}
</style>
