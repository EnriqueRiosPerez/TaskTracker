/**
 * Convierte un archivo de imagen (elegido, arrastrado o pegado) en lo que se guarda:
 * base64 sin prefijo + tipo, peso y medidas. Las reglas están en `domain/images.ts`.
 * Solo corre en el navegador (usa canvas y FileReader).
 */
import {
	MAX_IMAGE_BYTES,
	formatBytes,
	isSupportedType,
	parseDataUrl,
	planImage,
	renameForType
} from '#lib/domain/images.ts';
import type { TaskImage } from '#lib/domain/types.ts';

export type PreparedImage = Pick<TaskImage, 'name' | 'mimeType' | 'size' | 'width' | 'height' | 'data'>;

const WEBP_QUALITY = 0.88;

function blobToBase64(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			const parsed = parseDataUrl(String(reader.result));
			if (parsed) resolve(parsed.data);
			else reject(new Error('No se pudo leer la imagen'));
		};
		reader.onerror = () => reject(reader.error ?? new Error('No se pudo leer la imagen'));
		reader.readAsDataURL(blob);
	});
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
	return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Nombre para lo pegado desde el portapapeles (el navegador lo llama «image.png»). */
export function pastedName(type: string, date = new Date()): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
	return renameForType(`captura-${stamp}`, type);
}

/** Lanza un `Error` con un mensaje para el usuario si la imagen no se puede guardar. */
export async function prepareImage(file: File): Promise<PreparedImage> {
	const name = file.name || 'imagen';
	if (file.type && !file.type.startsWith('image/')) throw new Error(`«${name}» no es una imagen.`);

	const bitmap = await createImageBitmap(file).catch(() => null);
	if (!bitmap) throw new Error(`«${name}» no se pudo abrir. Usa PNG, JPG, WebP o GIF.`);

	try {
		const { width, height } = bitmap;
		const plan = planImage({ name, type: file.type, size: file.size, width, height });
		if (plan.kind === 'reject') throw new Error(plan.reason);
		if (plan.kind === 'keep') {
			return { name, mimeType: file.type, size: file.size, width, height, data: await blobToBase64(file) };
		}

		const canvas = document.createElement('canvas');
		canvas.width = plan.width;
		canvas.height = plan.height;
		const context = canvas.getContext('2d');
		if (!context) throw new Error('El navegador no pudo procesar la imagen.');
		context.imageSmoothingQuality = 'high';
		context.drawImage(bitmap, 0, 0, plan.width, plan.height);

		let blob = await canvasToBlob(canvas, 'image/webp', WEBP_QUALITY);
		// Navegadores sin WebP devuelven PNG: lo aceptamos (conserva la transparencia).
		if (!blob || !isSupportedType(blob.type)) blob = await canvasToBlob(canvas, 'image/png');
		if (!blob) throw new Error(`«${name}» no se pudo procesar.`);

		// Si no hubo que reducirla y recomprimir no ahorró nada, se queda la original.
		const resized = plan.width !== width || plan.height !== height;
		if (!resized && isSupportedType(file.type) && blob.size >= file.size) {
			blob = file;
		}
		if (blob.size > MAX_IMAGE_BYTES) {
			throw new Error(`«${name}» pesa ${formatBytes(blob.size)} aun reducida; el máximo es ${formatBytes(MAX_IMAGE_BYTES)}.`);
		}
		return {
			name: blob === file ? name : renameForType(name, blob.type),
			mimeType: blob.type,
			size: blob.size,
			width: plan.width,
			height: plan.height,
			data: await blobToBase64(blob)
		};
	} finally {
		bitmap.close();
	}
}

/** base64 → Blob, para mostrarla con `URL.createObjectURL` (más liviano que una data URL de varios MB). */
export function base64ToBlob(data: string, mimeType: string): Blob {
	const binary = atob(data);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return new Blob([bytes], { type: mimeType });
}
