/**
 * Reglas de las imágenes adjuntas (funciones puras, para probarlas y portarlas a C#).
 *
 * El contenido se guarda en base64 SIN el prefijo `data:` (en `TaskImage.data`), con el tipo
 * aparte (`mimeType`). Así viaja tal cual en JSON y cabe en `NVARCHAR(MAX)` en SQL.
 *
 * Antes de guardar:
 *   - PNG, JPG o WebP chicos (≤ 1.5 MB y ≤ 2560 px por lado) se guardan sin tocar.
 *   - Los más grandes, o en otros formatos que el navegador sí abre (BMP, AVIF…), se reducen a
 *     2560 px por lado como máximo y se convierten a WebP (conserva transparencia y pesa poco).
 *   - Los GIF se guardan tal cual para no perder la animación (si pesan más del máximo, se rechazan).
 *   - Nada puede pasar de 5 MB ya procesado.
 */

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

/** Lado más largo permitido, en píxeles. */
export const MAX_SIDE = 2560;
/** Hasta este peso (y dentro de `MAX_SIDE`) la imagen se guarda sin recomprimir. */
export const KEEP_ORIGINAL_BYTES = 1.5 * 1024 * 1024;
/** Peso máximo de una imagen ya procesada (el base64 ocupa ~4/3 de esto). */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const isSupportedType = (type: string): type is ImageType =>
	(IMAGE_TYPES as readonly string[]).includes(type);

/** Escala `width × height` para que el lado más largo no pase de `max`. Nunca agranda. */
export function fitWithin(width: number, height: number, max = MAX_SIDE): { width: number; height: number } {
	const longest = Math.max(width, height);
	if (longest <= max) return { width, height };
	const scale = max / longest;
	return {
		width: Math.max(1, Math.round(width * scale)),
		height: Math.max(1, Math.round(height * scale))
	};
}

export type ImagePlan =
	| { kind: 'keep' }
	| { kind: 'reencode'; width: number; height: number }
	| { kind: 'reject'; reason: string };

/** Qué hacer con una imagen ya abierta por el navegador, según su tipo, peso y tamaño. */
export function planImage(input: { name: string; type: string; size: number; width: number; height: number }): ImagePlan {
	const { name, type, size, width, height } = input;
	if (type === 'image/gif') {
		return size <= MAX_IMAGE_BYTES
			? { kind: 'keep' }
			: {
					kind: 'reject',
					reason: `«${name}» pesa ${formatBytes(size)}; los GIF se guardan sin cambios y el máximo es ${formatBytes(MAX_IMAGE_BYTES)}.`
				};
	}
	const tooLarge = Math.max(width, height) > MAX_SIDE;
	if (isSupportedType(type) && !tooLarge && size <= KEEP_ORIGINAL_BYTES) return { kind: 'keep' };
	return { kind: 'reencode', ...fitWithin(width, height) };
}

/** Bytes reales que representa un texto base64 (sin el prefijo `data:`). */
export function base64Size(data: string): number {
	const length = data.length;
	if (length === 0) return 0;
	const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
	return Math.floor((length * 3) / 4) - padding;
}

/** `data:<tipo>;base64,<datos>` para mostrar o descargar. */
export const toDataUrl = (image: { mimeType: string; data: string }) =>
	`data:${image.mimeType};base64,${image.data}`;

/** Separa una data URL en tipo y base64. `null` si no es una data URL en base64. */
export function parseDataUrl(url: string): { mimeType: string; data: string } | null {
	const match = /^data:([^;,]+);base64,(.*)$/s.exec(url);
	return match ? { mimeType: match[1], data: match[2] } : null;
}

const EXTENSION: Record<ImageType, string> = {
	'image/png': 'png',
	'image/jpeg': 'jpg',
	'image/webp': 'webp',
	'image/gif': 'gif'
};

/** Cambia la extensión del nombre al del tipo final («foto.heic» → «foto.webp»). */
export function renameForType(name: string, type: string): string {
	const extension = isSupportedType(type) ? EXTENSION[type] : type.split('/')[1] || 'img';
	const base = name.replace(/\.[^./\\]+$/, '') || 'imagen';
	return `${base}.${extension}`;
}

const number = new Intl.NumberFormat('es', { maximumFractionDigits: 1 });

/** «850 B», «12 KB», «1,4 MB». */
export function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
	return `${number.format(bytes / (1024 * 1024))} MB`;
}
