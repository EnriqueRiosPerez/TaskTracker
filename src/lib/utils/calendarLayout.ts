/**
 * Acomodo de eventos de varios días en una semana (estilo Google Calendar).
 *
 * Cada evento se corta al rango de la semana y se le asigna un "carril" (fila)
 * de forma que dos barras nunca se encimen. Primero van los que empiezan antes
 * y, a igual inicio, los más largos.
 */
import type { Span } from './dates.ts';

export interface SpanItem<T> extends Span {
	item: T;
}

export interface WeekSegment<T> extends SpanItem<T> {
	/** Columna 0–6 (lunes–domingo) donde empieza/termina la barra dentro de la semana. */
	colStart: number;
	colEnd: number;
	lane: number;
	/** El evento viene de la semana anterior / sigue en la siguiente. */
	continuesBefore: boolean;
	continuesAfter: boolean;
}

export function layoutWeek<T>(
	weekKeys: readonly string[],
	spans: readonly SpanItem<T>[]
): { segments: WeekSegment<T>[]; lanes: number } {
	const first = weekKeys[0];
	const last = weekKeys[weekKeys.length - 1];

	const segments: WeekSegment<T>[] = spans
		.filter((s) => s.start <= last && s.end >= first)
		.map((s) => ({
			...s,
			colStart: s.start < first ? 0 : weekKeys.indexOf(s.start),
			colEnd: s.end > last ? weekKeys.length - 1 : weekKeys.indexOf(s.end),
			continuesBefore: s.start < first,
			continuesAfter: s.end > last,
			lane: 0
		}))
		.sort((a, b) => a.colStart - b.colStart || b.colEnd - b.colStart - (a.colEnd - a.colStart));

	const laneEnds: number[] = [];
	for (const segment of segments) {
		let lane = laneEnds.findIndex((end) => end < segment.colStart);
		if (lane === -1) {
			lane = laneEnds.length;
			laneEnds.push(segment.colEnd);
		} else {
			laneEnds[lane] = segment.colEnd;
		}
		segment.lane = lane;
	}

	return { segments, lanes: laneEnds.length };
}

export interface TimeItem<T> {
	item: T;
	startMin: number;
	endMin: number;
}

export interface TimeBlock<T> extends TimeItem<T> {
	/** Columna dentro de su grupo de eventos encimados, y cuántas columnas tiene ese grupo. */
	column: number;
	columns: number;
}

/**
 * Eventos con hora de un mismo día (vista Semana): los que se enciman se reparten en columnas.
 * Un "grupo" son eventos encadenados por traslape; todos los del grupo comparten el ancho.
 * `minDuration` evita que un evento muy corto se dibuje encima del siguiente.
 */
export function layoutDay<T>(items: readonly TimeItem<T>[], minDuration = 0): TimeBlock<T>[] {
	const sorted = [...items].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);
	const blocks: TimeBlock<T>[] = [];
	let group: TimeBlock<T>[] = [];
	let columnEnds: number[] = [];
	let groupEnd = -1;

	const closeGroup = () => {
		for (const block of group) block.columns = columnEnds.length;
		group = [];
		columnEnds = [];
	};

	for (const item of sorted) {
		const end = Math.max(item.endMin, item.startMin + minDuration);
		if (item.startMin >= groupEnd) closeGroup();
		let column = columnEnds.findIndex((columnEnd) => columnEnd <= item.startMin);
		if (column === -1) {
			column = columnEnds.length;
			columnEnds.push(end);
		} else {
			columnEnds[column] = end;
		}
		const block = { ...item, column, columns: 1 };
		group.push(block);
		blocks.push(block);
		groupEnd = Math.max(groupEnd, end);
	}
	closeGroup();
	return blocks;
}
