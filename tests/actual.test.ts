/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import { localDateTime } from '../src/lib/domain/completion.ts';
import {
	actualPlacement,
	ongoingPlacement,
	pendingNote,
	shownPlacement,
	whenWithClose,
	type ActualInput
} from '../src/lib/domain/schedule.ts';

const TODAY = '2026-12-17';

const closedAt = (date: string, time = '12:00') => localDateTime(date, time).toISOString();

const task = (over: Partial<ActualInput> = {}): ActualInput => ({
	kind: 'task',
	status: 'done',
	completedAt: closedAt('2026-12-16'),
	startDate: null,
	dueDate: null,
	startTime: null,
	endTime: null,
	...over
});

const allDay = (start: string, end: string) => ({ start, end, startMin: null, endMin: null });

describe('lo real de una tarea completada (calendario)', () => {
	test('solo inicio (7 dic), cerrada el 16: del 7 al 16', () => {
		expect(actualPlacement(task({ startDate: '2026-12-07' }))).toEqual({ p: allDay('2026-12-07', '2026-12-16'), lateFrom: null });
	});

	test('inicio y fin 7–10, cerrada el 16: del 7 al 16 con retraso desde el 11', () => {
		expect(actualPlacement(task({ startDate: '2026-12-07', dueDate: '2026-12-10' }))).toEqual({
			p: allDay('2026-12-07', '2026-12-16'),
			lateFrom: '2026-12-11'
		});
	});

	test('inicio y fin 7–10, cerrada el 9: del 7 al 9 (lo que realmente duró)', () => {
		const t = task({ startDate: '2026-12-07', dueDate: '2026-12-10', completedAt: closedAt('2026-12-09') });
		expect(actualPlacement(t)).toEqual({ p: allDay('2026-12-07', '2026-12-09'), lateFrom: null });
	});

	test('cerrada el mismo día de su fecha límite: no hay retraso', () => {
		const t = task({ startDate: '2026-12-07', dueDate: '2026-12-16', completedAt: closedAt('2026-12-16', '23:30') });
		expect(actualPlacement(t)?.lateFrom).toBeNull();
	});

	test('solo fecha límite (10), cerrada el 13: del 10 al 13 con retraso desde el 11', () => {
		const t = task({ dueDate: '2026-12-10', completedAt: closedAt('2026-12-13') });
		expect(actualPlacement(t)).toEqual({ p: allDay('2026-12-10', '2026-12-13'), lateFrom: '2026-12-11' });
	});

	test('solo fecha límite, cerrada a tiempo (antes o ese día): se queda en su día', () => {
		expect(actualPlacement(task({ dueDate: '2026-12-10', completedAt: closedAt('2026-12-08') }))).toBeNull();
		expect(actualPlacement(task({ dueDate: '2026-12-10', completedAt: closedAt('2026-12-10') }))).toBeNull();
		expect(shownPlacement(task({ dueDate: '2026-12-10', completedAt: closedAt('2026-12-08') }), TODAY)).toEqual(allDay('2026-12-10', '2026-12-10'));
	});

	test('con hora, cerrada el mismo día: de la hora de inicio a la del cierre', () => {
		const t = task({ dueDate: '2026-12-16', startTime: '09:00', endTime: '10:00', startDate: '2026-12-16', completedAt: closedAt('2026-12-16', '13:30') });
		expect(actualPlacement(t)?.p).toEqual({ start: '2026-12-16', end: '2026-12-16', startMin: 9 * 60, endMin: 13 * 60 + 30 });
	});

	test('un solo día con hora (se guarda como fecha límite + horas), cerrada ese día: de su hora al cierre', () => {
		const t = task({ dueDate: '2026-12-16', startTime: '09:00', endTime: '10:00', completedAt: closedAt('2026-12-16', '13:30') });
		expect(actualPlacement(t)).toEqual({
			p: { start: '2026-12-16', end: '2026-12-16', startMin: 9 * 60, endMin: 13 * 60 + 30 },
			lateFrom: null
		});
	});

	test('cerrada antes de su hora de inicio el mismo día: un bloque mínimo en su hora', () => {
		const t = task({ dueDate: '2026-12-16', startTime: '09:00', endTime: '10:00', completedAt: closedAt('2026-12-16', '08:00') });
		expect(actualPlacement(t)?.p).toEqual({ start: '2026-12-16', end: '2026-12-16', startMin: 9 * 60, endMin: 9 * 60 + 15 });
	});

	test('con hora y varios días: de la hora de inicio del primer día a la del cierre del último', () => {
		const t = task({ startDate: '2026-12-07', startTime: '09:00', endTime: '10:00', completedAt: closedAt('2026-12-09', '17:45') });
		expect(actualPlacement(t)?.p).toEqual({ start: '2026-12-07', end: '2026-12-09', startMin: 9 * 60, endMin: 17 * 60 + 45 });
	});

	test('cerrada antes de su fecha de inicio: el día en que se cerró', () => {
		const t = task({ startDate: '2026-12-20', dueDate: '2026-12-22', completedAt: closedAt('2026-12-16') });
		expect(actualPlacement(t)).toEqual({ p: allDay('2026-12-16', '2026-12-16'), lateFrom: null });
	});

	test('no aplica: abierta, evento, o sin fechas → se dibuja lo planeado', () => {
		expect(actualPlacement(task({ startDate: '2026-12-07', status: 'in_progress', completedAt: null }))).toBeNull();
		expect(actualPlacement(task({ startDate: '2026-12-07', kind: 'event' }))).toBeNull();
		expect(actualPlacement(task())).toBeNull();
		expect(shownPlacement(task({ startDate: '2026-12-07', status: 'pending', completedAt: null }), TODAY)).toEqual(allDay('2026-12-07', '2026-12-07'));
	});
});

describe('en curso (calendario)', () => {
	const open = (over: Partial<ActualInput> = {}) => task({ status: 'in_progress', completedAt: null, ...over });

	test('en progreso con solo inicio (7 dic): del 7 a hoy', () => {
		expect(ongoingPlacement(open({ startDate: '2026-12-07' }), TODAY)).toEqual(allDay('2026-12-07', TODAY));
		expect(shownPlacement(open({ startDate: '2026-12-07' }), TODAY)).toEqual(allDay('2026-12-07', TODAY));
	});

	test('crece un día cada día', () => {
		expect(ongoingPlacement(open({ startDate: '2026-12-07' }), '2026-12-18')?.end).toBe('2026-12-18');
	});

	test('empezó hoy: se queda en su lugar, con su hora', () => {
		const t = open({ startDate: TODAY, startTime: '09:00', endTime: '10:00' });
		expect(ongoingPlacement(t, TODAY)).toEqual({ start: TODAY, end: TODAY, startMin: 9 * 60, endMin: 10 * 60 });
	});

	test('con hora y ya empezada: barra de días, del inicio a hoy', () => {
		expect(ongoingPlacement(open({ startDate: '2026-12-07', startTime: '09:00', endTime: '10:00' }), TODAY)).toEqual(
			allDay('2026-12-07', TODAY)
		);
	});

	test('no aplica: pendiente, con fecha de fin, sin inicio, inicio en el futuro, completada o evento', () => {
		expect(ongoingPlacement(open({ startDate: '2026-12-07', status: 'pending' }), TODAY)).toBeNull();
		expect(ongoingPlacement(open({ startDate: '2026-12-07', dueDate: '2026-12-10' }), TODAY)).toBeNull();
		expect(ongoingPlacement(open({ dueDate: '2026-12-10' }), TODAY)).toBeNull();
		expect(ongoingPlacement(open({ startDate: '2026-12-20' }), TODAY)).toBeNull();
		expect(ongoingPlacement(task({ startDate: '2026-12-07' }), TODAY)).toBeNull();
		expect(ongoingPlacement(open({ startDate: '2026-12-07', kind: 'event' }), TODAY)).toBeNull();
	});

	test('al completarla, manda lo real (del inicio al cierre)', () => {
		expect(shownPlacement(task({ startDate: '2026-12-07' }), TODAY)).toEqual(allDay('2026-12-07', '2026-12-16'));
	});
});

describe('lista «Pendientes» del calendario', () => {
	const w = (startDate: string | null, dueDate: string | null) => ({ startDate, dueDate, startTime: null, endTime: null });

	test('ya debía estar en marcha: venció o debía iniciar', () => {
		expect(pendingNote(w('2026-12-07', '2026-12-10'), TODAY)).toEqual({ text: 'Venció el 10 dic', tone: 'late' });
		expect(pendingNote(w(null, '2026-12-10'), TODAY)).toEqual({ text: 'Venció el 10 dic', tone: 'late' });
		expect(pendingNote(w('2026-12-07', null), TODAY)).toEqual({ text: 'Debía iniciar el 7 dic', tone: 'late' });
		expect(pendingNote(w('2026-12-07', '2026-12-20'), TODAY)).toEqual({ text: 'Debía iniciar el 7 dic', tone: 'late' });
	});

	test('hoy', () => {
		expect(pendingNote(w(TODAY, '2026-12-20'), TODAY)).toEqual({ text: 'Inicia hoy', tone: 'today' });
		expect(pendingNote(w(null, TODAY), TODAY)).toEqual({ text: 'Vence hoy', tone: 'today' });
	});

	test('más adelante', () => {
		expect(pendingNote(w('2026-12-22', '2026-12-24'), TODAY)).toEqual({ text: 'Inicia el 22 dic', tone: 'later' });
		expect(pendingNote(w(null, '2026-12-22'), TODAY)).toEqual({ text: 'Vence el 22 dic', tone: 'later' });
	});

	test('sin fechas: nada', () => {
		expect(pendingNote(w(null, null), TODAY)).toBeNull();
	});
});

describe('fechas en la tabla y el panel', () => {
	test('sin fecha de fin y completada: el fin que se muestra es el cierre', () => {
		expect(whenWithClose(task({ startDate: '2026-12-07' }))).toEqual({ text: '7–16 dic', fromClose: true });
	});

	test('con fecha de fin: se muestran las planeadas (el retraso va en «Cerrada»)', () => {
		expect(whenWithClose(task({ startDate: '2026-12-07', dueDate: '2026-12-10' }))).toEqual({ text: '7–10 dic', fromClose: false });
	});

	test('cerrada antes de su inicio: las planeadas (no «20 → 16 dic»)', () => {
		expect(whenWithClose(task({ startDate: '2026-12-20' }))).toEqual({ text: '20 dic', fromClose: false });
	});

	test('abierta: las planeadas', () => {
		expect(whenWithClose(task({ startDate: '2026-12-07', status: 'pending', completedAt: null }))).toEqual({ text: '7 dic', fromClose: false });
	});
});
