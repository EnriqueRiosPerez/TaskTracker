/**
 * Bloques propios del editor de notas (además de los de StarterKit y las listas):
 *   - `image`: una imagen guardada aparte (`NoteImage`); el documento solo guarda su id y medidas.
 *   - `callout`: un «destacado» con 💡, como en Notion (p. ej. para «Cómo se resolvió»).
 *   - Escape sale del editor (el siguiente Escape ya cierra el panel).
 */
import { Extension, Node, mergeAttributes, type CommandProps } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { iconSvg, type IconName } from '#lib/components/Icon.svelte';
import { IMAGE_NODE } from '#lib/domain/notes.ts';
import type { ID } from '#lib/domain/types.ts';
import type { ShownImage } from '#lib/utils/noteImages.ts';

/** Empieza un paso nuevo de «deshacer»: Ctrl+Z revierte solo esto (no lo escrito justo antes). */
export const ownUndoStep = ({ tr }: CommandProps) => {
	closeHistory(tr);
	return true;
};

export interface ImageBlockOptions {
	/** Carga la imagen para mostrarla (`null` si ya no existe). */
	load: (id: ID) => Promise<ShownImage | null>;
	/** Abre el visor a pantalla completa. */
	onOpen: (id: ID) => void;
}

function actionButton(icon: IconName, label: string, onClick: () => void) {
	const button = document.createElement('button');
	button.type = 'button';
	button.className = 'image-action';
	button.title = label;
	button.setAttribute('aria-label', label);
	button.innerHTML = iconSvg(icon, 15);
	// Sin quitarle el foco al editor: así Ctrl+Z deshace justo después.
	button.addEventListener('mousedown', (event) => event.preventDefault());
	button.addEventListener('click', (event) => {
		event.preventDefault();
		onClick();
	});
	return button;
}

export const ImageBlock = Node.create<ImageBlockOptions>({
	name: IMAGE_NODE,
	group: 'block',
	atom: true,
	draggable: true,
	selectable: true,

	addOptions() {
		return { load: async () => null, onOpen: () => {} };
	},

	addAttributes() {
		return {
			id: { default: null, rendered: false },
			name: { default: '', rendered: false },
			width: { default: null, rendered: false },
			height: { default: null, rendered: false }
		};
	},

	// Copiar y pegar dentro de las notas conserva la referencia; imágenes de fuera no entran así
	// (se pegan como archivo).
	parseHTML() {
		return [
			{
				tag: 'img[data-image-id]',
				getAttrs: (element) => ({
					id: element.getAttribute('data-image-id'),
					name: element.getAttribute('alt') ?? '',
					width: Number(element.getAttribute('width')) || null,
					height: Number(element.getAttribute('height')) || null
				})
			}
		];
	},

	renderHTML({ node }) {
		const { id, name, width, height } = node.attrs;
		return ['img', { 'data-image-id': id, alt: name, ...(width && { width }), ...(height && { height }) }];
	},

	addNodeView() {
		const { load, onOpen } = this.options;
		return ({ node: initial, editor, getPos }) => {
			let node = initial;
			const dom = document.createElement('figure');
			dom.className = 'note-image';

			const frame = document.createElement('div');
			frame.className = 'frame';
			const { width, height } = node.attrs;
			if (width && height) {
				frame.style.width = `${width}px`;
				frame.style.aspectRatio = `${width} / ${height}`;
			}
			dom.append(frame);

			const actions = document.createElement('div');
			actions.className = 'image-actions';
			actions.append(
				actionButton('expand', 'Ver en grande', () => onOpen(node.attrs.id)),
				actionButton('trash', 'Quitar de las notas', () => {
					const pos = getPos();
					if (typeof pos === 'number') {
						editor.chain().focus().command(ownUndoStep).deleteRange({ from: pos, to: pos + node.nodeSize }).run();
					}
				})
			);
			dom.append(actions);

			load(node.attrs.id).then((shown) => {
				if (!shown) {
					dom.classList.add('missing');
					frame.textContent = 'Imagen no disponible';
					return;
				}
				const img = document.createElement('img');
				img.src = shown.url;
				img.alt = shown.name;
				img.draggable = false; // se arrastra el bloque entero (para moverlo), no la imagen
				img.decoding = 'async';
				frame.append(img);
			});

			dom.addEventListener('dblclick', () => onOpen(node.attrs.id));

			return {
				dom,
				update(next) {
					if (next.type !== node.type || next.attrs.id !== node.attrs.id) return false;
					node = next;
					return true;
				},
				selectNode: () => dom.classList.add('selected'),
				deselectNode: () => dom.classList.remove('selected'),
				stopEvent: (event) => !!(event.target as Element | null)?.closest?.('.image-actions'),
				ignoreMutation: () => true
			};
		};
	}
});

export const Callout = Node.create({
	name: 'callout',
	group: 'block',
	content: 'block+',
	defining: true,

	parseHTML() {
		return [{ tag: 'div[data-callout]' }];
	},

	renderHTML({ HTMLAttributes }) {
		return ['div', mergeAttributes(HTMLAttributes, { 'data-callout': '', class: 'callout' }), 0];
	}
});

export const EscapeBlur = Extension.create({
	name: 'escapeBlur',
	addKeyboardShortcuts() {
		return {
			// Al instante (`commands.blur()` espera un cuadro): un segundo Escape rápido ya cierra el panel.
			Escape: () => {
				this.editor.view.dom.blur();
				return true;
			}
		};
	}
});
