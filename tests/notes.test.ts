/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	appendImages,
	imageIdsIn,
	initialDoc,
	orphanImages,
	paragraphsFrom,
	plainText
} from '../src/lib/domain/notes.ts';
import type { NoteDoc } from '../src/lib/domain/types.ts';

const p = (text?: string) => (text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' });
const img = (id: string) => ({ type: 'image', attrs: { id, name: `${id}.png`, width: 10, height: 10 } });

describe('de la descripción de antes a las notas', () => {
	test('un párrafo por línea, sin vacías al principio y al final', () => {
		expect(paragraphsFrom('\r\nUno\r\n\r\nDos\n\n')).toEqual([p('Uno'), p(), p('Dos')]);
	});

	test('descripción y luego las imágenes de la galería, en orden', () => {
		const doc = initialDoc('Revisar el login', [
			{ id: 'a', name: 'a.png', width: 10, height: 10 },
			{ id: 'b', name: 'b.png', width: 10, height: 10 }
		]);
		expect(doc).toEqual({ type: 'doc', content: [p('Revisar el login'), img('a'), img('b')] });
	});

	test('sin nada: un párrafo vacío', () => {
		expect(initialDoc('  ')).toEqual({ type: 'doc', content: [p()] });
	});
});

describe('imágenes dentro de las notas', () => {
	const doc: NoteDoc = {
		type: 'doc',
		content: [p('Antes'), img('a'), { type: 'blockquote', content: [img('b'), p('cita')] }, img('a')]
	};

	test('encuentra las imágenes, también dentro de otros bloques, sin repetir', () => {
		expect(imageIdsIn(doc)).toEqual(['a', 'b']);
	});

	test('las que ya no están en las notas se pueden borrar', () => {
		expect(orphanImages(['a', 'b', 'c', 'd'], doc)).toEqual(['c', 'd']);
	});

	test('las que se están subiendo no se borran', () => {
		expect(orphanImages(['a', 'b', 'c', 'd'], doc, ['d'])).toEqual(['c']);
	});

	test('agregar al final las que terminaron de subirse después', () => {
		const more = appendImages({ type: 'doc', content: [p('x')] }, [{ id: 'z', name: 'z.png', width: 10, height: 10 }]);
		expect(imageIdsIn(more)).toEqual(['z']);
		expect(more.content?.[0]).toEqual(p('x'));
	});
});

describe('texto plano', () => {
	test('un bloque por línea, con listas y checklist anidadas', () => {
		const doc: NoteDoc = {
			type: 'doc',
			content: [
				{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Cómo se resolvió' }] },
				p(),
				{
					type: 'bulletList',
					content: [
						{ type: 'listItem', content: [p('Reinicié el pool'), { type: 'bulletList', content: [{ type: 'listItem', content: [p('IIS')] }] }] }
					]
				},
				{ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [p('Avisar a QA')] }] },
				img('a'),
				{ type: 'paragraph', content: [{ type: 'text', text: 'línea 1' }, { type: 'hardBreak' }, { type: 'text', text: 'línea 2' }] }
			]
		};
		expect(plainText(doc)).toBe('Cómo se resolvió\nReinicié el pool\nIIS\nAvisar a QA\nlínea 1\nlínea 2');
	});

	test('solo imágenes: sin texto', () => {
		expect(plainText({ type: 'doc', content: [img('a')] })).toBe('');
	});
});
