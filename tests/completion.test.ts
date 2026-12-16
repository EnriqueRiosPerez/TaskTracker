/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	completedAtError,
	elapsedMinutes,
	formatElapsed,
	fromLocalInput,
	localDateTime,
	parentCompletedAt,
	timeliness,
	toLocalInput,
	type CompletionTask
} from '../src/lib/domain/completion.ts';

const iso = (date: string, time = '00:00') => localDateTime(date, time).toISOString();

const task = (over: Partial<CompletionTask> = {}): CompletionTask => ({
	status: 'done',
	completedAt: iso('2026-12-10', '12:00'),
	createdAt: iso('2026-12-07', '09:00'),
	startDate: null,
	startTime: null,
	dueDate: null,
	endTime: null,
	...over
});

describe('cierre de la tarea padre', () => {
	test('es el de su última subtarea cerrada', () => {
		const units = [
			{ status: 'done' as const, completedAt: iso('2026-12-08', '10:00') },
			{ status: 'done' as const, completedAt: iso('2026-12-12', '17:30') },
			{ status: 'done' as const, completedAt: iso('2026-12-09', '08:00') }
		];
		expect(parentCompletedAt(units)).toBe(iso('2026-12-12', '17:30'));
	});

	test('si alguna sigue abierta, el padre no tiene cierre', () => {
		expect(parentCompletedAt([{ status: 'done', completedAt: iso('2026-12-08') }, { status: 'pending', completedAt: null }])).toBeNull();
	});

	test('corregir la fecha de una subtarea mueve la del padre', () => {
		const a = { status: 'done' as const, completedAt: iso('2026-12-12', '17:30') };
		const b = { status: 'done' as const, completedAt: iso('2026-12-09', '08:00') };
		expect(parentCompletedAt([a, b])).toBe(a.completedAt);
		expect(parentCompletedAt([{ ...a, completedAt: iso('2026-12-05') }, b])).toBe(b.completedAt);
	});

	test('sin subtareas no hay cierre calculado', () => {
		expect(parentCompletedAt([])).toBeNull();
	});
});

describe('corregir la fecha de cierre', () => {
	const now = localDateTime('2026-12-16', '12:00');

	test('una fecha pasada está bien, aunque sea antes de crear la tarea', () => {
		expect(completedAtError(iso('2026-12-01', '09:00'), { startDate: null, startTime: null }, now)).toBeNull();
	});

	test('no puede ser en el futuro', () => {
		expect(completedAtError(iso('2026-12-17', '09:00'), { startDate: null, startTime: null }, now)).toBe('No puede ser en el futuro.');
	});

	test('no puede ser antes del inicio (con y sin hora)', () => {
		expect(completedAtError(iso('2026-12-09', '23:00'), { startDate: '2026-12-10', startTime: null }, now)).toBe(
			'No puede ser antes del inicio de la tarea.'
		);
		expect(completedAtError(iso('2026-12-10', '08:00'), { startDate: '2026-12-10', startTime: '09:00' }, now)).toBe(
			'No puede ser antes del inicio de la tarea.'
		);
		expect(completedAtError(iso('2026-12-10', '09:00'), { startDate: '2026-12-10', startTime: '09:00' }, now)).toBeNull();
	});

	test('fecha no válida', () => {
		expect(completedAtError('no-es-fecha', { startDate: null, startTime: null }, now)).toBe('Fecha no válida.');
	});
});

describe('lo que tardó', () => {
	test('desde que se creó si no tiene fecha de inicio', () => {
		expect(elapsedMinutes(task())).toBe(3 * 24 * 60 + 3 * 60); // 7 dic 9:00 → 10 dic 12:00
	});

	test('desde la fecha de inicio si la tiene', () => {
		expect(elapsedMinutes(task({ startDate: '2026-12-10', startTime: '11:15' }))).toBe(45);
	});

	test('cerrada antes de crearse (registro de algo ya hecho): no se sabe cuánto tardó', () => {
		expect(elapsedMinutes(task({ completedAt: iso('2026-12-05', '10:00') }))).toBeNull();
	});

	test('sin cerrar no hay duración', () => {
		expect(elapsedMinutes(task({ status: 'in_progress', completedAt: null }))).toBeNull();
	});

	test('formato legible', () => {
		expect(formatElapsed(0)).toBe('< 1 min');
		expect(formatElapsed(45)).toBe('45 min');
		expect(formatElapsed(150)).toBe('3 h');
		expect(formatElapsed(26 * 60)).toBe('1 día');
		expect(formatElapsed(3 * 24 * 60 + 3 * 60)).toBe('3 días');
	});
});

describe('a tiempo o tarde', () => {
	test('sin hora: vence al final del día límite', () => {
		expect(timeliness(task({ dueDate: '2026-12-10', completedAt: iso('2026-12-10', '23:59') }))).toEqual({ kind: 'on_time' });
		expect(timeliness(task({ dueDate: '2026-12-10', completedAt: iso('2026-12-11', '00:30') }))).toEqual({ kind: 'late', by: '1 día' });
		expect(timeliness(task({ dueDate: '2026-12-10', completedAt: iso('2026-12-13', '09:00') }))).toEqual({ kind: 'late', by: '3 días' });
	});

	test('con hora de fin: se compara contra esa hora', () => {
		const due = { dueDate: '2026-12-10', endTime: '17:00' };
		expect(timeliness(task({ ...due, completedAt: iso('2026-12-10', '16:59') }))).toEqual({ kind: 'on_time' });
		expect(timeliness(task({ ...due, completedAt: iso('2026-12-10', '19:00') }))).toEqual({ kind: 'late', by: '2 h' });
	});

	test('sin fecha límite o sin cerrar: no aplica', () => {
		expect(timeliness(task())).toBeNull();
		expect(timeliness(task({ dueDate: '2026-12-10', status: 'pending', completedAt: null }))).toBeNull();
	});
});

describe('campo de fecha y hora', () => {
	test('ida y vuelta con datetime-local (hora local)', () => {
		const value = '2026-12-10T08:05';
		expect(toLocalInput(fromLocalInput(value)!)).toBe(value);
		expect(fromLocalInput('')).toBeNull();
	});
});
