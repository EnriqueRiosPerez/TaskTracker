<script lang="ts">
	import { ui } from '#lib/stores/ui.svelte.ts';

	let {
		value,
		onCommit,
		placeholder = '',
		label,
		multiline = false,
		enterCommits = !multiline,
		focusKey,
		class: className = ''
	}: {
		value: string;
		onCommit: (value: string) => void;
		placeholder?: string;
		label: string;
		/** Textarea que crece con el contenido. */
		multiline?: boolean;
		/** Enter guarda y sale del campo (en vez de insertar salto de línea). */
		enterCommits?: boolean;
		/** Si `ui.focusId` coincide, el campo toma el foco (elemento recién creado). */
		focusKey?: string;
		class?: string;
	} = $props();

	// Borrador local: se puede sobrescribir y vuelve a `value` cuando cambia desde fuera.
	let draft = $derived(value);
	let timer: ReturnType<typeof setTimeout> | undefined;
	/** Texto escrito que todavía no se ha guardado (variable simple, no reactiva). */
	let unsaved: string | null = null;
	/** Último valor guardado, en variable simple: `blur` puede llegar mientras el componente
	 *  sale de pantalla (Svelte lo marca `inert`) y ahí no se debe leer estado reactivo. */
	let saved = '';
	let destroyed = false;

	$effect.pre(() => {
		saved = value;
	});

	// Guarda mientras escribes (como Notion), sin esperar a salir del campo.
	function onInput(event: Event & { currentTarget: HTMLInputElement | HTMLTextAreaElement }) {
		draft = unsaved = event.currentTarget.value;
		clearTimeout(timer);
		timer = setTimeout(flush, 400);
	}

	function save(next: string) {
		if (next === saved) return;
		saved = next;
		onCommit(next);
	}

	function flush() {
		clearTimeout(timer);
		if (unsaved !== null) save(unsaved);
		unsaved = null;
	}

	function commit(event: FocusEvent & { currentTarget: HTMLInputElement | HTMLTextAreaElement }) {
		// Si el componente ya se destruyó, lo pendiente se guardó en la limpieza de abajo.
		if (destroyed) return;
		clearTimeout(timer);
		unsaved = null;
		const raw = event.currentTarget.value;
		save(multiline ? raw.trimEnd() : raw.trim());
	}

	$effect(() => () => {
		// Al desmontar (p. ej. cerrar el panel) no se pierde lo último que se escribió.
		destroyed = true;
		clearTimeout(timer);
		if (unsaved !== null) save(multiline ? unsaved.trimEnd() : unsaved.trim());
	});

	function autofocus(node: HTMLInputElement | HTMLTextAreaElement) {
		if (focusKey && ui.focusId === focusKey) {
			node.focus();
			node.select();
			ui.focusId = null;
		}
	}

	function autosize(node: HTMLTextAreaElement) {
		void draft;
		node.style.height = 'auto';
		node.style.height = `${node.scrollHeight}px`;
	}

	function onKeyDown(event: KeyboardEvent & { currentTarget: HTMLInputElement | HTMLTextAreaElement }) {
		if (event.key === 'Escape') {
			// Descarta lo no guardado y sale del campo.
			clearTimeout(timer);
			unsaved = null;
			event.currentTarget.value = draft = saved;
			event.currentTarget.blur();
		} else if (event.key === 'Enter' && enterCommits && !event.shiftKey) {
			event.preventDefault();
			event.currentTarget.blur();
		}
	}
</script>

{#if multiline}
	<textarea
		class={className}
		rows="1"
		{placeholder}
		aria-label={label}
		value={draft}
		oninput={onInput}
		onblur={commit}
		onkeydown={onKeyDown}
		{@attach autofocus}
		{@attach autosize}
	></textarea>
{:else}
	<input
		class={className}
		{placeholder}
		aria-label={label}
		value={draft}
		oninput={onInput}
		onblur={commit}
		onkeydown={onKeyDown}
		{@attach autofocus}
	/>
{/if}

<style>
	input,
	textarea {
		display: block;
		width: 100%;
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
		outline: 0;
		background: transparent;
		resize: none;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	input::placeholder,
	textarea::placeholder {
		color: var(--text-faint);
	}
</style>
