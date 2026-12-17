<script lang="ts" module>
	import type { NoteDoc } from '#lib/domain/types.ts';

	/**
	 * Editores abiertos por dueño. Al cerrar uno se borran las imágenes que ya no están en sus
	 * notas, pero nunca las que todavía usa otro editor abierto del mismo dueño.
	 */
	const live = new Map<string, Set<() => NoteDoc>>();
</script>

<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { Editor, type JSONContent } from '@tiptap/core';
	import BubbleMenu from '@tiptap/extension-bubble-menu';
	import { TaskItem, TaskList } from '@tiptap/extension-list';
	import { Placeholder } from '@tiptap/extensions';
	import { closeHistory } from '@tiptap/pm/history';
	import { NodeSelection } from '@tiptap/pm/state';
	import StarterKit from '@tiptap/starter-kit';
	import type { SuggestionProps } from '@tiptap/suggestion';
	import { MAX_IMAGE_BYTES, formatBytes } from '#lib/domain/images.ts';
	import { IMAGE_NODE, appendImages, imageIdsIn, imageNode } from '#lib/domain/notes.ts';
	import type { ID, NoteImage, NoteOwner } from '#lib/domain/types.ts';
	import { Callout, EscapeBlur, ImageBlock, ownUndoStep } from '#lib/editor/blocks.ts';
	import { SlashCommands, slashItems, type SlashItem, type SlashRenderer } from '#lib/editor/slash.ts';
	import { store } from '#lib/stores/app.svelte.ts';
	import { pastedName } from '#lib/utils/imageFile.ts';
	import { forgetImages, rememberImage, shownImage, type ShownImage } from '#lib/utils/noteImages.ts';
	import Icon from './Icon.svelte';
	import ImageViewer from './ImageViewer.svelte';

	/**
	 * Notas estilo Notion (un documento de bloques) de un área, proyecto o tarea.
	 * Se guardan solas mientras escribes; las imágenes se pegan, se arrastran o se eligen con «/imagen».
	 * El padre debe usar `{#key owner.id}`: cada instancia edita las notas de un solo dueño.
	 */
	let {
		owner,
		label = 'Notas',
		placeholder = 'Escribe / para insertar bloques'
	}: { owner: NoteOwner; label?: string; placeholder?: string } = $props();

	let host = $state<HTMLDivElement>();
	let bubble = $state<HTMLDivElement>();
	let fileInput = $state<HTMLInputElement>();
	let slashList = $state<HTMLUListElement>();

	let editor = $state.raw<Editor | null>(null);
	let status = $state<'loading' | 'ready' | 'error'>('loading');
	let loadError = $state('');
	let focused = $state(false);
	/** Cambia con cada transacción, para refrescar los botones activos del menú de formato. */
	let revision = $state(0);
	let uploading = $state(0);
	let errors = $state<string[]>([]);
	let viewer = $state<{ images: ShownImage[]; index: number } | null>(null);
	let linkEditing = $state(false);
	let linkValue = $state('');

	interface SlashState {
		items: SlashItem[];
		index: number;
		query: string;
		rect: { top: number; bottom: number; left: number };
		command: (item: SlashItem) => void;
	}
	let slash = $state<SlashState | null>(null);

	/** Fijado al montar: este editor siempre guarda en el mismo dueño. */
	let own: NoteOwner = { type: 'task', id: '' };
	let dirty = false;
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
	/** Subidas en curso, e imágenes que terminaron de subirse cuando el editor ya se había cerrado. */
	const uploads = new Set<Promise<unknown>>();
	const late: NoteImage[] = [];
	/** Dónde van las imágenes que se están subiendo; se ajusta con cada cambio del documento. */
	const slots = new Set<{ pos: number }>();
	const currentDoc = () => editor?.getJSON() as NoteDoc;

	// ───────────────────────────── guardar ─────────────────────────────

	function scheduleSave() {
		dirty = true;
		clearTimeout(saveTimer);
		saveTimer = setTimeout(flush, 600);
	}

	function flush() {
		clearTimeout(saveTimer);
		if (!dirty || !editor || editor.isDestroyed) return;
		dirty = false;
		store.saveNote(own, currentDoc());
	}

	// ───────────────────────────── imágenes ────────────────────────────

	function imageFiles(data: DataTransfer | null): File[] {
		return [...(data?.files ?? [])].filter((f) => f.type.startsWith('image/'));
	}

	/** Las capturas pegadas llegan como «image.png»: les pone fecha y hora. */
	const withNames = (files: File[]) =>
		files.map((f) =>
			!f.name || /^image\.\w+$/i.test(f.name) ? new File([f], pastedName(f.type), { type: f.type }) : f
		);

	/**
	 * Sube las imágenes y las inserta en orden: en `at` (entre bloques) o, si no se indica, donde
	 * está el cursor.
	 */
	async function insertFiles(files: File[], at?: number) {
		const list = files.filter((f) => !f.type || f.type.startsWith('image/'));
		if (list.length === 0) {
			errors = ['Solo se pueden agregar imágenes.'];
			return;
		}
		errors = [];
		uploading += list.length;
		const slot = at === undefined ? null : { pos: at };
		if (slot) slots.add(slot);
		const job = store.addImages(own, withNames(list), (image) => {
			uploading = Math.max(0, uploading - 1);
			rememberImage(image);
			if (!editor || editor.isDestroyed) {
				late.push(image);
				return;
			}
			placeImage(editor, image, slot);
		});
		uploads.add(job);
		const result = await job.finally(() => {
			uploads.delete(job);
			if (slot) slots.delete(slot);
		});
		uploading = Math.max(0, uploading - result.errors.length);
		errors = result.errors;
	}

	function placeImage(ed: Editor, image: NoteImage, slot: { pos: number } | null) {
		if (slot) {
			// Sin mover el cursor de quien escribe; `slot.pos` queda después de la imagen (lo mueve el mapeo).
			ed.chain().command(ownUndoStep).insertContentAt(slot.pos, imageNode(image), { updateSelection: false }).run();
			return;
		}
		ed.chain().focus().command(ownUndoStep).insertContent(imageNode(image)).run();
		// TipTap deja la imagen seleccionada: pegar otra la reemplazaría. El cursor pasa a la línea de abajo.
		const { selection, doc } = ed.state;
		if (selection instanceof NodeSelection && selection.node.type.name === IMAGE_NODE) {
			const after = selection.to;
			if (doc.resolve(after).nodeAfter?.isTextblock) ed.commands.setTextSelection(after + 1);
			else ed.chain().insertContentAt(after, { type: 'paragraph' }).setTextSelection(after + 1).run();
		}
	}

	/** Entre bloques, junto al bloque de `pos`: antes si se apunta a su inicio, si no después. Nunca lo parte. */
	function blockBoundary(pos: number): number {
		const resolved = editor!.state.doc.resolve(pos);
		if (!resolved.parent.isTextblock || resolved.parent.content.size === 0 || resolved.depth === 0) return pos;
		return resolved.parentOffset === 0 ? resolved.before() : resolved.after();
	}

	/** Al final de las notas (antes del párrafo vacío del final, si lo hay). */
	function endOfDoc(): number {
		const { doc } = editor!.state;
		const last = doc.lastChild;
		const trailing = last?.type.name === 'paragraph' && last.content.size === 0 && doc.childCount > 1;
		return doc.content.size - (trailing ? last!.nodeSize : 0);
	}

	/** Para soltar fuera del editor (p. ej. en el resto del panel): van al final de las notas. */
	export function addFiles(files: File[]) {
		if (!editor) return;
		insertFiles(files, endOfDoc());
	}

	function pickImage() {
		fileInput?.click();
	}

	function onPick(event: Event & { currentTarget: HTMLInputElement }) {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = ''; // permite volver a elegir el mismo archivo
		if (files.length > 0) insertFiles(files);
	}

	async function openViewer(id: ID) {
		if (!editor) return;
		const shown = (await Promise.all(imageIdsIn(currentDoc()).map(shownImage))).filter(
			(image): image is ShownImage => !!image
		);
		const index = shown.findIndex((image) => image.id === id);
		if (index >= 0) viewer = { images: shown, index };
	}

	/** Desde el visor: quita la imagen de las notas (se puede deshacer con Ctrl+Z mientras estén abiertas). */
	function removeImage(image: ShownImage) {
		if (!editor || !viewer) return;
		const { state } = editor;
		const ranges: [number, number][] = [];
		state.doc.descendants((node, pos) => {
			if (node.type.name === IMAGE_NODE && node.attrs.id === image.id) ranges.push([pos, pos + node.nodeSize]);
		});
		const tr = state.tr;
		closeHistory(tr);
		for (const [from, to] of ranges.reverse()) tr.delete(from, to);
		editor.view.dispatch(tr);
		const images = viewer.images.filter((i) => i.id !== image.id);
		viewer = images.length > 0 ? { images, index: Math.min(viewer.index, images.length - 1) } : null;
	}

	// ───────────────────────────── menú «/» ────────────────────────────

	function showSlash(props: SuggestionProps<SlashItem, SlashItem>) {
		const rect = props.clientRect?.();
		if (!rect) return;
		slash = {
			items: props.items,
			index: slash && slash.query === props.query ? Math.min(slash.index, Math.max(0, props.items.length - 1)) : 0,
			query: props.query,
			rect: { top: rect.top, bottom: rect.bottom, left: rect.left },
			command: props.command
		};
	}

	const slashRenderer = (): SlashRenderer => ({
		onStart: showSlash,
		onUpdate: showSlash,
		onKeyDown: ({ event }) => {
			if (!slash) return false;
			const count = slash.items.length;
			if (event.key === 'Escape') {
				slash = null;
				return true;
			}
			if (count === 0) return false;
			if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
				slash.index = (slash.index + (event.key === 'ArrowDown' ? 1 : -1) + count) % count;
				tick().then(() => slashList?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }));
				return true;
			}
			if (event.key === 'Enter' || event.key === 'Tab') {
				slash.command(slash.items[slash.index]);
				return true;
			}
			return false;
		},
		onExit: () => {
			slash = null;
		}
	});

	/** Lo pone en `<body>`: el panel recorta lo que se sale y tiene su propio scroll. */
	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		return () => node.remove();
	}

	// ─────────────────────────── formato y enlaces ─────────────────────

	function isActive(name: string, attrs?: Record<string, unknown>) {
		void revision;
		return !!editor?.isActive(name, attrs);
	}

	function startLink() {
		if (!editor) return;
		if (editor.isActive('link')) {
			editor.chain().focus().extendMarkRange('link').unsetLink().run();
			return;
		}
		linkValue = '';
		linkEditing = true;
	}

	function applyLink(event: SubmitEvent) {
		event.preventDefault();
		if (!editor) return;
		const href = linkValue.trim();
		linkEditing = false;
		if (!href) return void editor.commands.focus();
		const url = /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('/') ? href : `https://${href}`;
		editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
	}

	// ───────────────────────────── editor ──────────────────────────────

	function createEditor(content: NoteDoc, element: HTMLElement, bubbleElement: HTMLElement) {
		return new Editor({
			element,
			content: content as JSONContent,
			extensions: [
				StarterKit.configure({
					heading: { levels: [1, 2, 3] },
					dropcursor: { color: 'var(--accent)', width: 2 },
					link: {
						openOnClick: true,
						autolink: true,
						defaultProtocol: 'https',
						HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer nofollow' }
					}
				}),
				TaskList,
				TaskItem.configure({ nested: true }),
				Callout,
				ImageBlock.configure({ load: shownImage, onOpen: openViewer }),
				Placeholder.configure({
					showOnlyCurrent: true,
					placeholder: ({ node, editor }) => {
						if (node.type.name === 'heading') return `Título ${node.attrs.level}`;
						if (editor.isEmpty) return placeholder;
						return editor.isFocused ? 'Escribe / para insertar bloques' : '';
					}
				}),
				SlashCommands.configure({ items: slashItems(pickImage), render: slashRenderer }),
				BubbleMenu.configure({
					element: bubbleElement,
					shouldShow: ({ editor, state, from, to }) =>
						editor.isEditable &&
						from !== to &&
						!(state.selection instanceof NodeSelection) &&
						!editor.isActive('codeBlock') &&
						state.doc.textBetween(from, to).trim().length > 0,
					options: { placement: 'top', offset: 8, flip: true, shift: { padding: 8 }, onHide: () => (linkEditing = false) }
				}),
				EscapeBlur
			],
			editorProps: {
				attributes: { class: 'note-doc', role: 'textbox', 'aria-multiline': 'true', 'aria-label': label },
				handlePaste: (_view, event) => {
					const files = imageFiles(event.clipboardData);
					if (files.length === 0) return false;
					event.preventDefault();
					insertFiles(files);
					return true;
				},
				handleDrop: (view, event, _slice, moved) => {
					const files = moved ? [] : imageFiles(event.dataTransfer);
					if (files.length === 0) return false;
					event.preventDefault();
					const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
					insertFiles(files, at ? blockBoundary(at.pos) : endOfDoc());
					return true;
				}
			},
			onUpdate: scheduleSave,
			onTransaction: ({ transaction }) => {
				revision++;
				for (const slot of slots) slot.pos = transaction.mapping.map(slot.pos);
			},
			onFocus: () => (focused = true),
			onBlur: () => {
				focused = false;
				flush();
			}
		});
	}

	/** Al cerrar: guarda, espera las subidas y borra las imágenes que se quitaron de las notas. */
	function close(getDoc: () => NoteDoc) {
		const current = editor;
		const others = live.get(own.id);
		others?.delete(getDoc);
		if (others?.size === 0) live.delete(own.id);
		if (!current) return;
		flush();
		let doc = current.getJSON() as NoteDoc;
		current.destroy();
		editor = null;
		(async () => {
			await Promise.allSettled([...uploads]);
			if (late.length > 0) {
				doc = appendImages(doc, late);
				await store.saveNote(own, doc);
			}
			const stillUsed = [...(live.get(own.id) ?? [])].flatMap((other) => imageIdsIn(other()));
			forgetImages(await store.collectImages(own, doc, stillUsed));
		})();
	}

	onMount(() => {
		own = { type: owner.type, id: owner.id };
		let closed = false;
		const getDoc = () => currentDoc();

		store.openNote(own).then(
			(content) => {
				if (closed || !host || !bubble) return;
				editor = createEditor(content, host, bubble);
				if (!live.has(own.id)) live.set(own.id, new Set());
				live.get(own.id)!.add(getDoc);
				status = 'ready';
			},
			(error) => {
				console.error(error);
				loadError = error instanceof Error ? error.message : String(error);
				status = 'error';
			}
		);

		const onHidden = () => document.visibilityState === 'hidden' && flush();
		document.addEventListener('visibilitychange', onHidden);
		window.addEventListener('pagehide', flush);
		return () => {
			closed = true;
			document.removeEventListener('visibilitychange', onHidden);
			window.removeEventListener('pagehide', flush);
			close(getDoc);
		};
	});
</script>

<div class="note" class:focused class:loading={status === 'loading'}>
	{#if status === 'loading'}
		<p class="hint">Cargando notas…</p>
	{:else if status === 'error'}
		<p class="error" role="alert">No se pudieron abrir las notas: {loadError}</p>
	{/if}
	<div class="host" bind:this={host}></div>

	{#if uploading > 0}
		<p class="hint" aria-live="polite">Guardando {uploading === 1 ? 'imagen' : `${uploading} imágenes`}…</p>
	{/if}
	{#each errors as message (message)}
		<p class="error" role="alert">{message}</p>
	{/each}
	{#if focused}
		<p class="tips">
			<kbd>/</kbd> bloques · <kbd>Ctrl</kbd>+<kbd>V</kbd> o arrastra para imágenes (hasta {formatBytes(MAX_IMAGE_BYTES)}) ·
			<kbd>Esc</kbd> salir
		</p>
	{/if}
</div>

<input
	bind:this={fileInput}
	class="sr-only"
	type="file"
	accept="image/*"
	multiple
	tabindex="-1"
	aria-label="Elegir imágenes"
	onchange={onPick}
/>

<!-- Menú de formato al seleccionar texto (lo posiciona TipTap). -->
<div class="bubble" bind:this={bubble} role="toolbar" aria-label="Formato">
	{#if linkEditing}
		<form class="link-form" onsubmit={applyLink}>
			<Icon name="link" size={14} />
			<!-- svelte-ignore a11y_autofocus -->
			<input
				bind:value={linkValue}
				placeholder="Pega o escribe un enlace"
				aria-label="Enlace"
				autofocus
				onkeydown={(event) => {
					if (event.key === 'Escape') {
						event.preventDefault();
						event.stopPropagation();
						linkEditing = false;
						editor?.commands.focus();
					}
				}}
			/>
		</form>
	{:else}
		{#each [{ mark: 'bold', label: 'Negrita (Ctrl+B)', text: 'B' }, { mark: 'italic', label: 'Cursiva (Ctrl+I)', text: 'I' }, { mark: 'underline', label: 'Subrayado (Ctrl+U)', text: 'U' }, { mark: 'strike', label: 'Tachado (Ctrl+Shift+S)', text: 'S' }, { mark: 'code', label: 'Código (Ctrl+E)', text: '</>' }] as b (b.mark)}
			<button
				type="button"
				class="fmt fmt-{b.mark}"
				class:active={isActive(b.mark)}
				aria-pressed={isActive(b.mark)}
				title={b.label}
				aria-label={b.label}
				onmousedown={(event) => event.preventDefault()}
				onclick={() => editor?.chain().focus().toggleMark(b.mark).run()}
			>
				{b.text}
			</button>
		{/each}
		<span class="divider" aria-hidden="true"></span>
		<button
			type="button"
			class="fmt"
			class:active={isActive('link')}
			aria-pressed={isActive('link')}
			title={isActive('link') ? 'Quitar enlace' : 'Enlace'}
			aria-label={isActive('link') ? 'Quitar enlace' : 'Enlace'}
			onmousedown={(event) => event.preventDefault()}
			onclick={startLink}
		>
			<Icon name="link" size={14} />
		</button>
	{/if}
</div>

{#if slash}
	{@const below = window.innerHeight - slash.rect.bottom > 330}
	{@const current = slash}
	<div
		class="slash"
		{@attach portal}
		style:left="{Math.max(8, Math.min(current.rect.left, window.innerWidth - 328))}px"
		style:top={below ? `${current.rect.bottom + 6}px` : undefined}
		style:bottom={below ? undefined : `${window.innerHeight - current.rect.top + 6}px`}
	>
		{#if current.items.length === 0}
			<p class="slash-empty">Sin resultados para «{current.query}»</p>
		{:else}
			<p class="slash-title">Bloques</p>
			<ul bind:this={slashList} role="listbox" aria-label="Insertar bloque">
				{#each current.items as item, i (item.id)}
					<li
						role="option"
						aria-selected={i === current.index}
						onmousedown={(event) => event.preventDefault()}
						onmousemove={() => (current.index = i)}
						onclick={() => current.command(item)}
						onkeydown={() => {}}
					>
						<span class="glyph glyph-{item.id}" aria-hidden="true">{item.glyph}</span>
						<span class="text">
							<span class="name">{item.title}</span>
							<span class="desc">{item.hint}</span>
						</span>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
{/if}

{#if viewer}
	<ImageViewer
		images={viewer.images}
		bind:index={viewer.index}
		onClose={() => (viewer = null)}
		onDelete={removeImage}
	/>
{/if}

<style>
	.note {
		position: relative;
	}

	.host {
		position: relative;
	}

	.loading .host {
		display: none;
	}

	.hint,
	.tips,
	.error {
		margin: 4px 2px 0;
		font-size: 12px;
		color: var(--text-faint);
	}

	.error {
		color: var(--danger);
	}

	kbd {
		padding: 0 4px;
		border: 1px solid var(--border);
		border-radius: 3px;
		font-family: inherit;
		font-size: 11px;
	}

	/* ─────────────── documento (lo dibuja TipTap: estilos globales dentro de .note) ─────────────── */

	.note :global(.note-doc) {
		min-height: 96px;
		padding: 2px 2px 24px;
		outline: none;
		color: var(--text);
		font-size: 15px;
		line-height: 1.6;
		overflow-wrap: anywhere;
	}

	.note :global(.note-doc > *) {
		margin: 0;
	}

	.note :global(.note-doc p) {
		margin: 0;
		padding: 2px 0;
	}

	.note :global(.note-doc h1),
	.note :global(.note-doc h2),
	.note :global(.note-doc h3) {
		margin: 0;
		font-weight: 650;
		line-height: 1.3;
		letter-spacing: -0.01em;
	}

	.note :global(.note-doc h1) {
		padding: 18px 0 4px;
		font-size: 1.75em;
	}

	.note :global(.note-doc h2) {
		padding: 14px 0 2px;
		font-size: 1.4em;
	}

	.note :global(.note-doc h3) {
		padding: 10px 0 2px;
		font-size: 1.15em;
	}

	.note :global(.note-doc > :first-child) {
		padding-top: 2px;
	}

	.note :global(.note-doc ul),
	.note :global(.note-doc ol) {
		margin: 0;
		padding-left: 1.6em;
	}

	.note :global(.note-doc li > p) {
		padding: 1px 0;
	}

	.note :global(.note-doc ul[data-type='taskList']) {
		padding-left: 2px;
		list-style: none;
	}

	.note :global(.note-doc ul[data-type='taskList'] > li) {
		display: flex;
		align-items: flex-start;
		gap: 8px;
	}

	.note :global(.note-doc ul[data-type='taskList'] > li > label) {
		flex: none;
		margin-top: 5px;
		user-select: none;
	}

	.note :global(.note-doc ul[data-type='taskList'] > li > label input) {
		width: 15px;
		height: 15px;
		margin: 0;
		accent-color: var(--accent);
		cursor: pointer;
	}

	.note :global(.note-doc ul[data-type='taskList'] > li > div) {
		flex: 1;
		min-width: 0;
	}

	.note :global(.note-doc ul[data-type='taskList'] > li[data-checked='true'] > div) {
		color: var(--text-faint);
		text-decoration: line-through;
	}

	.note :global(.note-doc blockquote) {
		margin: 4px 0;
		padding: 0 0 0 14px;
		border-left: 3px solid currentColor;
	}

	.note :global(.note-doc .callout) {
		position: relative;
		margin: 4px 0;
		padding: 10px 14px 10px 44px;
		border-radius: 6px;
		background: var(--bg-subtle);
	}

	.note :global(.note-doc .callout::before) {
		content: '💡';
		position: absolute;
		top: 11px;
		left: 15px;
		font-size: 17px;
		line-height: 1.4;
	}

	.note :global(.note-doc pre) {
		margin: 6px 0;
		padding: 12px 14px;
		border-radius: 6px;
		background: var(--bg-subtle);
		font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
		font-size: 13px;
		line-height: 1.5;
		overflow-x: auto;
		white-space: pre;
	}

	.note :global(.note-doc :not(pre) > code) {
		padding: 0.1em 0.35em;
		border-radius: 4px;
		background: var(--bg-hover);
		color: var(--danger);
		font-family: ui-monospace, 'Cascadia Code', Consolas, monospace;
		font-size: 0.87em;
	}

	.note :global(.note-doc a) {
		color: inherit;
		text-decoration: underline;
		text-decoration-color: var(--text-faint);
		text-underline-offset: 3px;
		cursor: pointer;
	}

	.note :global(.note-doc hr) {
		margin: 12px 0;
		border: 0;
		border-top: 1px solid var(--border-strong);
	}

	.note :global(.note-doc hr.ProseMirror-selectednode) {
		border-top-color: var(--accent);
	}

	.note :global(.note-doc .is-empty::before) {
		content: attr(data-placeholder);
		float: left;
		height: 0;
		color: var(--text-faint);
		pointer-events: none;
	}

	/* Imágenes */
	.note :global(.note-image) {
		position: relative;
		width: fit-content;
		max-width: 100%;
		margin: 8px 0;
	}

	.note :global(.note-image .frame) {
		max-width: 100%;
		overflow: hidden;
		border-radius: 4px;
		background: var(--bg-subtle);
	}

	.note :global(.note-image img) {
		display: block;
		width: 100%;
		height: auto;
	}

	.note :global(.note-image.selected .frame) {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	.note :global(.note-image.missing .frame) {
		display: grid;
		place-items: center;
		width: 240px !important;
		height: 72px;
		aspect-ratio: auto !important;
		color: var(--text-faint);
		font-size: 13px;
	}

	.note :global(.image-actions) {
		position: absolute;
		top: 8px;
		right: 8px;
		display: flex;
		gap: 2px;
		padding: 2px;
		border-radius: 6px;
		background: var(--bg-elevated);
		box-shadow: var(--shadow-pop);
		opacity: 0;
		transition: opacity 0.12s;
	}

	.note :global(.note-image:hover .image-actions),
	.note :global(.note-image.selected .image-actions),
	.note :global(.image-actions:focus-within) {
		opacity: 1;
	}

	.note :global(.image-action) {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border: 0;
		border-radius: 4px;
		background: transparent;
		color: var(--text-muted);
	}

	.note :global(.image-action:hover) {
		background: var(--bg-hover);
		color: var(--text);
	}

	/* ─────────────── menú de formato ─────────────── */

	.bubble {
		position: absolute;
		top: 0;
		left: 0;
		z-index: 30;
		display: flex;
		align-items: center;
		gap: 1px;
		padding: 3px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--bg-elevated);
		box-shadow: var(--shadow-pop);
		visibility: hidden;
	}

	.fmt {
		display: grid;
		place-items: center;
		min-width: 28px;
		height: 28px;
		padding: 0 6px;
		border: 0;
		border-radius: 5px;
		background: transparent;
		color: var(--text);
		font-size: 14px;
	}

	.fmt:hover {
		background: var(--bg-hover);
	}

	.fmt.active {
		background: var(--accent-soft);
		color: var(--accent);
	}

	.fmt-bold {
		font-weight: 700;
	}

	.fmt-italic {
		font-style: italic;
		font-family: Georgia, serif;
	}

	.fmt-underline {
		text-decoration: underline;
	}

	.fmt-strike {
		text-decoration: line-through;
	}

	.fmt-code {
		font-family: ui-monospace, Consolas, monospace;
		font-size: 12px;
	}

	.divider {
		width: 1px;
		height: 18px;
		margin: 0 3px;
		background: var(--border);
	}

	.link-form {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 0 4px 0 6px;
		color: var(--text-muted);
	}

	.link-form input {
		width: 240px;
		height: 28px;
		border: 0;
		background: transparent;
		color: var(--text);
		font-size: 13px;
		outline: none;
	}

	/* ─────────────── menú «/» (en <body>) ─────────────── */

	.slash {
		position: fixed;
		z-index: 70;
		width: 320px;
		max-height: 320px;
		overflow-y: auto;
		padding: 4px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--bg-elevated);
		box-shadow: var(--shadow-pop);
		color: var(--text);
		font-family: var(--font);
	}

	.slash ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.slash-title,
	.slash-empty {
		margin: 0;
		padding: 6px 8px 4px;
		font-size: 12px;
		color: var(--text-faint);
	}

	.slash li {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 5px 8px;
		border-radius: 5px;
		cursor: pointer;
	}

	.slash li[aria-selected='true'] {
		background: var(--bg-hover);
	}

	.glyph {
		display: grid;
		flex: none;
		place-items: center;
		width: 40px;
		height: 40px;
		border: 1px solid var(--border);
		border-radius: 5px;
		background: var(--bg);
		color: var(--text-muted);
		font-size: 14px;
		font-weight: 600;
	}

	.glyph-code {
		font-family: ui-monospace, Consolas, monospace;
		font-size: 12px;
	}

	.text {
		display: grid;
		min-width: 0;
	}

	.name {
		font-size: 14px;
	}

	.desc {
		overflow: hidden;
		font-size: 12px;
		color: var(--text-faint);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
