/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	KEEP_ORIGINAL_BYTES,
	MAX_IMAGE_BYTES,
	MAX_SIDE,
	base64Size,
	fitWithin,
	formatBytes,
	parseDataUrl,
	planImage,
	renameForType,
	toDataUrl
} from '../src/lib/domain/images.ts';

const MB = 1024 * 1024;
const png = (size: number, width = 800, height = 600) => ({ name: 'captura.png', type: 'image/png', size, width, height });

describe('qué hacer con cada imagen', () => {
	test('PNG/JPG/WebP chicos se guardan sin tocar', () => {
		expect(planImage(png(200 * 1024))).toEqual({ kind: 'keep' });
		expect(planImage({ ...png(KEEP_ORIGINAL_BYTES), type: 'image/jpeg' })).toEqual({ kind: 'keep' });
		expect(planImage({ ...png(1 * MB), type: 'image/webp' })).toEqual({ kind: 'keep' });
	});

	test('pesada pero de tamaño normal: se recomprime sin cambiar sus medidas', () => {
		expect(planImage(png(3 * MB, 1920, 1080))).toEqual({ kind: 'reencode', width: 1920, height: 1080 });
	});

	test('más grande que 2560 px: se reduce conservando la proporción', () => {
		expect(planImage(png(500 * 1024, 4000, 3000))).toEqual({ kind: 'reencode', width: MAX_SIDE, height: 1920 });
		expect(planImage(png(500 * 1024, 1000, 5120))).toEqual({ kind: 'reencode', width: 500, height: MAX_SIDE });
	});

	test('formatos que el navegador abre pero no son PNG/JPG/WebP/GIF: se convierten', () => {
		expect(planImage({ ...png(100 * 1024), type: 'image/bmp' })).toEqual({ kind: 'reencode', width: 800, height: 600 });
	});

	test('GIF se guarda tal cual (animación) y se rechaza si pasa del máximo', () => {
		const gif = { name: 'baile.gif', type: 'image/gif', width: 4000, height: 4000 };
		expect(planImage({ ...gif, size: 3 * MB })).toEqual({ kind: 'keep' });
		const big = planImage({ ...gif, size: MAX_IMAGE_BYTES + 1 });
		expect(big.kind).toBe('reject');
		expect(big.kind === 'reject' && big.reason).toContain('baile.gif');
	});
});

describe('medidas', () => {
	test('nunca agranda', () => {
		expect(fitWithin(300, 200)).toEqual({ width: 300, height: 200 });
	});

	test('el lado largo queda en el máximo', () => {
		expect(fitWithin(5000, 100, 2500)).toEqual({ width: 2500, height: 50 });
		expect(fitWithin(10_000, 1, 2560)).toEqual({ width: 2560, height: 1 });
	});
});

describe('base64', () => {
	test('peso real a partir del texto base64 (con y sin relleno)', () => {
		expect(base64Size(btoa('a'))).toBe(1); // "YQ=="
		expect(base64Size(btoa('ab'))).toBe(2); // "YWI="
		expect(base64Size(btoa('abc'))).toBe(3); // "YWJj"
		expect(base64Size('')).toBe(0);
	});

	test('data URL de ida y vuelta', () => {
		const image = { mimeType: 'image/png', data: 'iVBORw0KGgo=' };
		expect(toDataUrl(image)).toBe('data:image/png;base64,iVBORw0KGgo=');
		expect(parseDataUrl(toDataUrl(image))).toEqual(image);
		expect(parseDataUrl('https://ejemplo.com/a.png')).toBeNull();
	});
});

describe('nombres y pesos', () => {
	test('cambia la extensión al tipo final', () => {
		expect(renameForType('foto.HEIC', 'image/webp')).toBe('foto.webp');
		expect(renameForType('plano.final.png', 'image/jpeg')).toBe('plano.final.jpg');
		expect(renameForType('sin-extension', 'image/png')).toBe('sin-extension.png');
		expect(renameForType('', 'image/png')).toBe('imagen.png');
	});

	test('formato legible en español', () => {
		expect(formatBytes(850)).toBe('850 B');
		expect(formatBytes(12 * 1024)).toBe('12 KB');
		expect(formatBytes(1.4 * MB)).toBe('1,4 MB');
	});
});
