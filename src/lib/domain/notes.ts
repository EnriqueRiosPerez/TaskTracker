/**
 * Notas estilo Notion: el documento es el JSON del editor (ProseMirror/TipTap), con bloques como
 * `paragraph`, `heading`, `bulletList`, `taskList`, `callout`, `blockquote`, `codeBlock`,
 * `horizontalRule` e `image`. Las imágenes van solo por id (su base64 está en `NoteImage`).
 *
 * Funciones puras (sin editor ni navegador) para probarlas y portarlas a C#.
 */
import type { ID, NoteDoc, NoteNode } from './types.ts';

/** Nombre del bloque de imagen en el documento. */
export const IMAGE_NODE = 'image';

export interface ImageRef {
	id: ID;
	name: string;
	width: number;
	height: number;
}

export const emptyDoc = (): NoteDoc => ({ type: 'doc', content: [{ type: 'paragraph' }] });

export const imageNode = (image: ImageRef): NoteNode => ({
	type: IMAGE_NODE,
	attrs: { id: image.id, name: image.name, width: image.width, height: image.height }
});

/** Texto con saltos de línea → un párrafo por línea (sin las líneas vacías del principio y el final). */
export function paragraphsFrom(text: string): NoteNode[] {
	const lines = text.replace(/\r\n?/g, '\n').split('\n');
	while (lines.length > 0 && !lines[0].trim()) lines.shift();
	while (lines.length > 0 && !lines[lines.length - 1].trim()) lines.pop();
	return lines.map((line) =>
		line.trim() ? { type: 'paragraph', content: [{ type: 'text', text: line }] } : { type: 'paragraph' }
	);
}

/**
 * Notas de algo que aún no tenía: lo de antes, es decir la descripción y luego las imágenes
 * (en el orden en que se agregaron). Así no se pierde nada al pasar al notebook.
 */
export function initialDoc(description: string, images: readonly ImageRef[] = []): NoteDoc {
	const content = [...paragraphsFrom(description), ...images.map(imageNode)];
	return { type: 'doc', content: content.length > 0 ? content : [{ type: 'paragraph' }] };
}

/** Agrega imágenes al final (las que terminaron de subirse cuando ya se había cerrado el editor). */
export function appendImages(doc: NoteDoc, images: readonly ImageRef[]): NoteDoc {
	return { ...doc, content: [...(doc.content ?? []), ...images.map(imageNode)] };
}

/** Ids de las imágenes del documento, en orden de aparición y sin repetir. */
export function imageIdsIn(doc: NoteNode): ID[] {
	const ids: ID[] = [];
	const visit = (node: NoteNode) => {
		const id = node.attrs?.id;
		if (node.type === IMAGE_NODE && typeof id === 'string' && !ids.includes(id)) ids.push(id);
		node.content?.forEach(visit);
	};
	visit(doc);
	return ids;
}

/** Imágenes de un dueño que ya no aparecen en sus notas (se borran al cerrar el editor). */
export function orphanImages(owned: readonly ID[], doc: NoteNode, alsoKeep: Iterable<ID> = []): ID[] {
	const keep = new Set([...imageIdsIn(doc), ...alsoKeep]);
	return owned.filter((id) => !keep.has(id));
}

const INLINE = new Set(['text', 'hardBreak']);

/** Texto plano del documento: un bloque por línea, sin líneas vacías (para buscar y para la descripción). */
export function plainText(doc: NoteNode): string {
	const blockText = (node: NoteNode): string => {
		if (node.type === 'text') return node.text ?? '';
		if (node.type === 'hardBreak') return '\n';
		const children = node.content ?? [];
		if (children.length > 0 && children.every((c) => INLINE.has(c.type))) return children.map(blockText).join('');
		return children
			.map(blockText)
			.filter((line) => line.trim() !== '')
			.join('\n');
	};
	return blockText(doc).trim();
}
