/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	buildChildrenIndex,
	effectiveStatus,
	projectProgress,
	taskProgress,
	type ProgressNode
} from '../src/lib/domain/progress.ts';
import type { TaskStatus } from '../src/lib/domain/types.ts';

const node = (id: string, status: TaskStatus = 'pending', parentId: string | null = null): ProgressNode => ({
	id,
	parentId,
	status
});

describe('avance del proyecto', () => {
	test('tarea con 2 subtareas: cerrar una = 50 % de la tarea y del proyecto', () => {
		const tasks = [
			node('activacion'),
			node('backend', 'done', 'activacion'),
			node('front', 'pending', 'activacion')
		];
		const index = buildChildrenIndex(tasks);

		expect(taskProgress(tasks[0], index)).toEqual({ done: 1, total: 2, percent: 50 });
		expect(projectProgress(tasks)).toEqual({ done: 1, total: 2, percent: 50 });
	});

	test('la tarea padre no cuenta por sí misma aunque esté marcada', () => {
		const tasks = [node('padre', 'done'), node('a', 'pending', 'padre'), node('b', 'pending', 'padre')];
		expect(projectProgress(tasks)).toEqual({ done: 0, total: 2, percent: 0 });
	});

	test('una tarea sin subtareas cuenta como 1 unidad', () => {
		const tasks = [
			node('activacion'),
			node('backend', 'done', 'activacion'),
			node('front', 'pending', 'activacion'),
			node('correo', 'done') // sin subtareas
		];
		expect(projectProgress(tasks)).toEqual({ done: 2, total: 3, percent: 67 });
	});

	test('proyecto sin tareas = 0 %', () => {
		expect(projectProgress([])).toEqual({ done: 0, total: 0, percent: 0 });
	});

	test('nunca muestra 100 % si falta algo', () => {
		const tasks = Array.from({ length: 200 }, (_, i) => node(`t${i}`, i === 0 ? 'pending' : 'done'));
		expect(projectProgress(tasks).percent).toBe(99);
	});
});

describe('estado automático de la tarea padre', () => {
	const statusOfParent = (...children: TaskStatus[]) => {
		const tasks = [node('padre'), ...children.map((s, i) => node(`h${i}`, s, 'padre'))];
		return effectiveStatus(tasks[0], buildChildrenIndex(tasks));
	};

	test('todas completadas → Completada', () => {
		expect(statusOfParent('done', 'done')).toBe('done');
	});

	test('alguna completada o en progreso → En progreso', () => {
		expect(statusOfParent('done', 'pending')).toBe('in_progress');
		expect(statusOfParent('in_progress', 'pending')).toBe('in_progress');
	});

	test('ninguna iniciada → Pendiente', () => {
		expect(statusOfParent('pending', 'pending')).toBe('pending');
	});

	test('sin subtareas usa su propio estado', () => {
		const tasks = [node('sola', 'in_progress')];
		expect(effectiveStatus(tasks[0], buildChildrenIndex(tasks))).toBe('in_progress');
	});
});
