/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import {
	areaProgress,
	buildChildrenIndex,
	effectiveStatus,
	isComplete,
	projectProgress,
	taskProgress,
	type ProgressNode
} from '../src/lib/domain/progress.ts';
import type { TaskStatus } from '../src/lib/domain/types.ts';

const node = (
	id: string,
	status: TaskStatus = 'pending',
	parentId: string | null = null,
	kind: 'task' | 'event' = 'task'
): ProgressNode => ({ id, parentId, status, kind });

/** Proyecto con una tarea padre y `n` subtareas, de las que `closed` están completadas. */
const projectWith = (prefix: string, n: number, closed: number): ProgressNode[] => [
	node(`${prefix}-padre`),
	...Array.from({ length: n }, (_, i) => node(`${prefix}-${i}`, i < closed ? 'done' : 'pending', `${prefix}-padre`))
];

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

describe('avance del área', () => {
	test('suma unidades de sus proyectos, no promedia porcentajes', () => {
		const a = projectProgress(projectWith('a', 2, 1)); // 50 %
		const b = projectProgress(projectWith('b', 10, 10)); // 100 %
		expect(areaProgress([a, b])).toEqual({ done: 11, total: 12, percent: 92 });
	});

	test('es lo mismo que calcular sobre todas las tareas del área juntas', () => {
		const a = projectWith('a', 3, 1);
		const b = [...projectWith('b', 4, 4), node('suelta', 'done'), node('junta', 'pending', null, 'event')];
		expect(areaProgress([projectProgress(a), projectProgress(b)])).toEqual(projectProgress([...a, ...b]));
	});

	test('cerrar una subtarea mueve la tarea, el proyecto y el área', () => {
		const before = projectWith('a', 2, 0);
		const after = projectWith('a', 2, 1);
		const other = projectProgress(projectWith('b', 2, 0));
		expect(areaProgress([projectProgress(before), other]).percent).toBe(0);
		expect(areaProgress([projectProgress(after), other])).toEqual({ done: 1, total: 4, percent: 25 });
	});

	test('los eventos no cuentan en el área', () => {
		const project = [node('t', 'done'), node('junta', 'pending', null, 'event')];
		expect(areaProgress([projectProgress(project)])).toEqual({ done: 1, total: 1, percent: 100 });
	});

	test('área sin proyectos, o con proyectos vacíos = 0 % y no completa', () => {
		expect(areaProgress([])).toEqual({ done: 0, total: 0, percent: 0 });
		const empty = areaProgress([projectProgress([])]);
		expect(empty.percent).toBe(0);
		expect(isComplete(empty)).toBe(false);
	});

	test('nunca muestra 100 % si falta algo en algún proyecto', () => {
		const big = projectProgress(projectWith('a', 199, 199));
		const one = projectProgress(projectWith('b', 1, 0));
		expect(areaProgress([big, one]).percent).toBe(99);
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
