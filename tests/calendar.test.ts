/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { layoutWeek } from '../src/lib/utils/calendarLayout.ts';
import { addDays, diffDays, formatRange, monthGrid, spanOf } from '../src/lib/utils/dates.ts';

// Semana lunes 23 – domingo 29 de noviembre de 2026
const week = Array.from({ length: 7 }, (_, i) => addDays('2026-11-23', i));

describe('rango de fechas de una tarea', () => {
	test('inicio y fin', () => {
		expect(spanOf({ startDate: '2026-11-24', dueDate: '2026-11-27' })).toEqual({ start: '2026-11-24', end: '2026-11-27' });
	});
	test('solo fecha límite = un día', () => {
		expect(spanOf({ startDate: null, dueDate: '2026-11-27' })).toEqual({ start: '2026-11-27', end: '2026-11-27' });
	});
	test('solo inicio = un día', () => {
		expect(spanOf({ startDate: '2026-11-24', dueDate: null })).toEqual({ start: '2026-11-24', end: '2026-11-24' });
	});
	test('sin fechas no aparece', () => {
		expect(spanOf({ startDate: null, dueDate: null })).toBeNull();
	});
	test('aritmética de días cruza meses', () => {
		expect(addDays('2026-11-29', 3)).toBe('2026-12-02');
		expect(diffDays('2026-11-29', '2026-12-02')).toBe(3);
	});
	test('formato de rango', () => {
		expect(formatRange('2026-11-25', '2026-11-25')).toBe('25 nov');
		expect(formatRange('2026-11-25', '2026-11-28')).toContain('25');
		expect(formatRange('2026-11-25', '2026-11-28')).toContain('28');
	});
	test('noviembre 2026 empieza en domingo → 6 semanas de lunes a domingo', () => {
		const grid = monthGrid(2026, 10);
		expect(grid.length).toBe(6);
		expect(grid[0][0].key).toBe('2026-10-26');
		expect(grid[0][6].key).toBe('2026-11-01');
	});
});

describe('acomodo de barras en la semana', () => {
	test('un evento de varios días ocupa sus columnas', () => {
		const { segments, lanes } = layoutWeek(week, [{ item: 'a', start: '2026-11-24', end: '2026-11-27' }]);
		expect(lanes).toBe(1);
		expect(segments[0]).toMatchObject({ colStart: 1, colEnd: 4, lane: 0, continuesBefore: false, continuesAfter: false });
	});

	test('se corta en los bordes de la semana', () => {
		const { segments } = layoutWeek(week, [{ item: 'a', start: '2026-11-20', end: '2026-12-02' }]);
		expect(segments[0]).toMatchObject({ colStart: 0, colEnd: 6, continuesBefore: true, continuesAfter: true });
	});

	test('eventos que se cruzan van en carriles distintos; los que no, comparten', () => {
		const { segments, lanes } = layoutWeek(week, [
			{ item: 'largo', start: '2026-11-23', end: '2026-11-26' },
			{ item: 'cruza', start: '2026-11-25', end: '2026-11-27' },
			{ item: 'despues', start: '2026-11-28', end: '2026-11-29' }
		]);
		const lane = (id: string) => segments.find((s) => s.item === id)!.lane;
		expect(lanes).toBe(2);
		expect(lane('largo')).toBe(0);
		expect(lane('cruza')).toBe(1);
		expect(lane('despues')).toBe(0);
	});

	test('a igual inicio, el más largo va arriba', () => {
		const { segments } = layoutWeek(week, [
			{ item: 'corto', start: '2026-11-24', end: '2026-11-24' },
			{ item: 'largo', start: '2026-11-24', end: '2026-11-28' }
		]);
		expect(segments.find((s) => s.item === 'largo')!.lane).toBe(0);
		expect(segments.find((s) => s.item === 'corto')!.lane).toBe(1);
	});

	test('eventos fuera de la semana se ignoran', () => {
		expect(layoutWeek(week, [{ item: 'x', start: '2026-12-01', end: '2026-12-03' }]).segments).toEqual([]);
	});
});
