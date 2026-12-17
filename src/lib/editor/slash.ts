/**
 * Menú «/» para insertar bloques, como en Notion: escribe «/» y filtra («/tit», «/lista», «/img»…).
 * El menú lo dibuja el componente (`NoteEditor.svelte`); aquí están los bloques y el plugin.
 */
import { Extension, type Editor, type Range } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from '@tiptap/suggestion';

export interface SlashItem {
	id: string;
	title: string;
	hint: string;
	/** Lo que se ve en el cuadrito de la izquierda. */
	glyph: string;
	keywords: string[];
	run: (editor: Editor, range: Range) => void;
}

/** Los bloques del menú. `pickImage` abre el selector de archivos (lo da el componente). */
export function slashItems(pickImage: (editor: Editor) => void): SlashItem[] {
	const block = (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range);
	return [
		{
			id: 'text',
			title: 'Texto',
			hint: 'Párrafo normal',
			glyph: 'Aa',
			keywords: ['texto', 'parrafo', 'normal', 'p'],
			run: (e, r) => block(e, r).setParagraph().run()
		},
		...([1, 2, 3] as const).map((level) => ({
			id: `h${level}`,
			title: `Título ${level}`,
			hint: ['Título de sección grande', 'Título mediano', 'Título pequeño'][level - 1],
			glyph: `H${level}`,
			keywords: ['titulo', 'encabezado', 'heading', `h${level}`, `t${level}`],
			run: (e: Editor, r: Range) => block(e, r).setHeading({ level }).run()
		})),
		{
			id: 'bullet',
			title: 'Lista con viñetas',
			hint: 'Una lista simple',
			glyph: '•',
			keywords: ['lista', 'vinetas', 'bullet', 'ul', 'puntos'],
			run: (e, r) => block(e, r).toggleBulletList().run()
		},
		{
			id: 'ordered',
			title: 'Lista numerada',
			hint: 'Pasos en orden',
			glyph: '1.',
			keywords: ['lista', 'numerada', 'numeros', 'pasos', 'ol', 'ordered'],
			run: (e, r) => block(e, r).toggleOrderedList().run()
		},
		{
			id: 'todo',
			title: 'Lista de verificación',
			hint: 'Pendientes sueltos; no cuentan para el avance (para eso, subtareas)',
			glyph: '☑',
			keywords: ['checklist', 'verificacion', 'pendientes', 'todo', 'check', 'casillas'],
			run: (e, r) => block(e, r).toggleTaskList().run()
		},
		{
			id: 'callout',
			title: 'Destacado',
			hint: 'Resalta algo, p. ej. «Cómo se resolvió»',
			glyph: '💡',
			keywords: ['destacado', 'callout', 'nota', 'aviso', 'resuelto', 'solucion'],
			run: (e, r) => block(e, r).wrapIn('callout').run()
		},
		{
			id: 'quote',
			title: 'Cita',
			hint: 'Texto citado',
			glyph: '❝',
			keywords: ['cita', 'quote', 'blockquote'],
			run: (e, r) => block(e, r).toggleBlockquote().run()
		},
		{
			id: 'code',
			title: 'Código',
			hint: 'Bloque de código, SQL, logs…',
			glyph: '</>',
			keywords: ['codigo', 'code', 'sql', 'log', 'pre'],
			run: (e, r) => block(e, r).toggleCodeBlock().run()
		},
		{
			id: 'divider',
			title: 'Separador',
			hint: 'Línea para dividir secciones',
			glyph: '—',
			keywords: ['separador', 'linea', 'divider', 'hr'],
			run: (e, r) => block(e, r).setHorizontalRule().run()
		},
		{
			id: 'image',
			title: 'Imagen',
			hint: 'Sube una imagen (o pégala con Ctrl+V)',
			glyph: '🖼',
			keywords: ['imagen', 'image', 'img', 'foto', 'captura', 'screenshot'],
			run: (e, r) => {
				block(e, r).run();
				pickImage(e);
			}
		}
	];
}

/** Quita acentos y pasa a minúsculas («Título» → «titulo»). */
const normalize = (text: string) =>
	text
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase();

export function filterSlash(items: readonly SlashItem[], query: string): SlashItem[] {
	const q = normalize(query.trim());
	if (!q) return [...items];
	return items.filter(
		(item) =>
			normalize(item.title)
				.split(/\s+/)
				.some((word) => word.startsWith(q)) || item.keywords.some((k) => k.startsWith(q))
	);
}

export interface SlashRenderer {
	onStart: (props: SuggestionProps<SlashItem, SlashItem>) => void;
	onUpdate: (props: SuggestionProps<SlashItem, SlashItem>) => void;
	onKeyDown: (props: SuggestionKeyDownProps) => boolean;
	onExit: () => void;
}

export interface SlashOptions {
	items: SlashItem[];
	render: () => SlashRenderer;
}

export const SlashCommands = Extension.create<SlashOptions>({
	name: 'slashCommands',
	// Antes que el resto de los atajos: con el menú abierto, Enter/Escape/flechas son del menú.
	priority: 1000,

	addOptions() {
		return {
			items: [],
			render: () => ({ onStart: () => {}, onUpdate: () => {}, onKeyDown: () => false, onExit: () => {} })
		};
	},

	addProseMirrorPlugins() {
		return [
			Suggestion<SlashItem, SlashItem>({
				editor: this.editor,
				pluginKey: new PluginKey('slashCommands'),
				char: '/',
				// En un bloque de código «/» es solo una barra.
				allow: ({ state, range }) => !state.doc.resolve(range.from).parent.type.spec.code,
				items: ({ query }) => filterSlash(this.options.items, query),
				command: ({ editor, range, props }) => props.run(editor, range),
				render: this.options.render
			})
		];
	}
});
