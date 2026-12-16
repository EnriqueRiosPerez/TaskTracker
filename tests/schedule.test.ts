/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { projectProgress } from '../src/lib/domain/progress.ts';
import {
	formatDuration,
	formatWhen,
	fromMinutes,
	hasEnded,
	moveToDay,
	moveToTime,
	normalizeWhen,
	placementOf,
	toMinutes,
	toWhen,
	type When
} from '../src/lib/domain/schedule.ts';
import { layoutDay } from '../src/lib/utils/calendarLayout.ts';
import { startOfWeek, weekOf } from '../src/lib/utils/dates.ts';

const when = (w: Partial<When>): When => ({ startDate: null, dueDate: null, startTime: null, endTime: null, ...w });

describe('horas', () => {
	test('minutos ↔ HH:MM', () => {
		expect(toMinutes('09:30')).toBe(570);
		expect(fromMinutes(570)).toBe('09:30');
		expect(fromMinutes(1440)).toBe('23:59'); // el día termina en 23:59
	});

	test('duración legible', () => {
		expect(formatDuration(45)).toBe('45 min');
		expect(formatDuration(60)).toBe('1 h');
		expect(formatDuration(90)).toBe('1 h 30 min');
	});
});

describe('normalizeWhen', () => {
	test('sin fechas no hay horas', () => {
		expect(normalizeWhen(when({ startTime: '10:00', endTime: '11:00' }))).toEqual(when({}));
	});

	test('si falta la hora de fin, dura 1 hora', () => {
		expect(normalizeWhen(when({ dueDate: '2026-11-26', startTime: '10:00' }))).toEqual(
			when({ dueDate: '2026-11-26', startTime: '10:00', endTime: '11:00' })
		);
	});

	test('en un solo día, el fin no puede ser antes del inicio', () => {
		expect(normalizeWhen(when({ dueDate: '2026-11-26', startTime: '15:00', endTime: '09:00' })).endTime).toBe('16:00');
		expect(normalizeWhen(when({ dueDate: '2026-11-26', startTime: '23:30', endTime: '23:00' })).endTime).toBe('23:59');
	});

	test('en varios días, las 22:00 → 02:00 del día siguiente es válido', () => {
		const w = when({ startDate: '2026-11-26', dueDate: '2026-11-27', startTime: '22:00', endTime: '02:00' });
		expect(normalizeWhen(w)).toEqual(w);
	});

	test('todo el día se queda sin horas', () => {
		const w = when({ startDate: '2026-11-26', dueDate: '2026-11-28' });
		expect(normalizeWhen(w)).toEqual(w);
	});
});

describe('mover en el calendario', () => {
	const junta = placementOf(when({ dueDate: '2026-11-26', startTime: '10:00', endTime: '11:30' }))!;

	test('a otro día en la vista Mes conserva la hora', () => {
		expect(moveToDay(junta, '2026-11-28', true)).toEqual({ ...junta, start: '2026-11-28', end: '2026-11-28' });
	});

	test('a la fila «Todo el día» pierde la hora', () => {
		expect(moveToDay(junta, '2026-11-28', false)).toEqual({ start: '2026-11-28', end: '2026-11-28', startMin: null, endMin: null });
	});

	test('a otra hora conserva la duración', () => {
		expect(moveToTime(junta, '2026-11-27', 15 * 60)).toEqual({ start: '2026-11-27', end: '2026-11-27', startMin: 900, endMin: 990 });
	});

	test('de todo el día a una hora queda de 1 hora', () => {
		const allDay = placementOf(when({ startDate: '2026-11-26', dueDate: '2026-11-28' }));
		expect(moveToTime(allDay, '2026-11-27', 9 * 60)).toEqual({ start: '2026-11-27', end: '2026-11-27', startMin: 540, endMin: 600 });
	});

	test('no se sale del día', () => {
		expect(moveToTime(junta, '2026-11-27', 23 * 60)).toMatchObject({ startMin: 1350, endMin: 1439 });
	});

	test('un día se guarda como fecha límite; varios, como rango', () => {
		expect(toWhen(junta)).toEqual(when({ dueDate: '2026-11-26', startTime: '10:00', endTime: '11:30' }));
		expect(toWhen({ start: '2026-11-26', end: '2026-11-27', startMin: null, endMin: null })).toEqual(
			when({ startDate: '2026-11-26', dueDate: '2026-11-27' })
		);
		expect(toWhen(null)).toEqual(when({}));
	});
});

describe('formato', () => {
	test('con y sin hora', () => {
		expect(formatWhen(when({ dueDate: '2026-11-26' }))).toBe('26 nov');
		expect(formatWhen(when({ dueDate: '2026-11-26', startTime: '10:00', endTime: '11:00' }))).toBe('26 nov, 10:00–11:00');
		expect(formatWhen(when({ startDate: '2026-11-26', dueDate: '2026-11-27', startTime: '22:00', endTime: '02:00' }))).toBe(
			'26 nov 22:00 – 27 nov 02:00'
		);
		expect(formatWhen(when({}))).toBe('');
	});

	test('eventos pasados', () => {
		const p = placementOf(when({ dueDate: '2026-11-26', startTime: '10:00', endTime: '11:00' }))!;
		expect(hasEnded(p, '2026-11-26', 11 * 60)).toBe(true);
		expect(hasEnded(p, '2026-11-26', 10 * 60 + 30)).toBe(false);
		expect(hasEnded(p, '2026-11-27', 0)).toBe(true);
	});
});

describe('vista Semana', () => {
	test('la semana va de lunes a domingo', () => {
		expect(startOfWeek('2026-11-26')).toBe('2026-11-23');
		expect(weekOf('2026-11-29').map((d) => d.key)).toEqual([
			'2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'
		]);
	});

	test('eventos encimados se reparten en columnas', () => {
		const blocks = layoutDay([
			{ item: 'a', startMin: 540, endMin: 600 },
			{ item: 'b', startMin: 570, endMin: 630 },
			{ item: 'c', startMin: 600, endMin: 660 },
			{ item: 'd', startMin: 720, endMin: 780 }
		]);
		const by = Object.fromEntries(blocks.map((b) => [b.item, [b.column, b.columns]]));
		expect(by).toEqual({ a: [0, 2], b: [1, 2], c: [0, 2], d: [0, 1] });
	});
});

describe('avance', () => {
	test('los eventos no cuentan para el porcentaje', () => {
		const tasks = [
			{ id: 't1', parentId: null, status: 'done' as const, kind: 'task' as const },
			{ id: 't2', parentId: null, status: 'pending' as const, kind: 'task' as const },
			{ id: 'e1', parentId: null, status: 'pending' as const, kind: 'event' as const }
		];
		expect(projectProgress(tasks)).toEqual({ done: 1, total: 2, percent: 50 });
	});
});
