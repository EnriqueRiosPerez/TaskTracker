/**
 * Imágenes de las notas listas para mostrar: el base64 se lee una sola vez y se convierte en una
 * URL de objeto (`blob:`), que es lo que usan los `<img>`. Así abrir y cerrar notas no relee la base.
 */
import type { ID, NoteImage } from '#lib/domain/types.ts';
import { store } from '#lib/stores/app.svelte.ts';
import { base64ToBlob } from './imageFile.ts';

/** Imagen sin el base64 (ya convertido a `url` de objeto). */
export type ShownImage = Omit<NoteImage, 'data'> & { url: string };

const cache = new Map<ID, Promise<ShownImage | null>>();

function toShown({ data, ...image }: NoteImage): ShownImage {
	return { ...image, url: URL.createObjectURL(base64ToBlob(data, image.mimeType)) };
}

/** La imagen para mostrarla; `null` si ya no existe. */
export function shownImage(id: ID): Promise<ShownImage | null> {
	let entry = cache.get(id);
	if (!entry) {
		entry = store.getImage(id).then((image) => (image ? toShown(image) : null));
		cache.set(id, entry);
		// Si no estaba (p. ej. se borró), no recordarlo: podría volver con «deshacer» en otra pestaña.
		entry.then((shown) => shown || cache.delete(id));
	}
	return entry;
}

/** Recién subida: ya tenemos su contenido, no hace falta leerla. */
export function rememberImage(image: NoteImage): ShownImage {
	const shown = toShown(image);
	cache.set(image.id, Promise.resolve(shown));
	return shown;
}

/** Ya se borraron: libera sus URLs. */
export function forgetImages(ids: Iterable<ID>) {
	for (const id of ids) {
		const entry = cache.get(id);
		cache.delete(id);
		entry?.then((shown) => shown && URL.revokeObjectURL(shown.url));
	}
}
