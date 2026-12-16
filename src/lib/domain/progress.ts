/**
 * Lógica de avance (el corazón de la app).
 *
 * Regla: el porcentaje se calcula sobre "unidades de trabajo".
 *   - Una tarea CON subtareas no cuenta por sí misma: aportan sus subtareas (1 unidad cada una).
 *   - Una tarea SIN subtareas cuenta como 1 unidad.
 *
 * Dicho de otra forma: solo cuentan las hojas del árbol. Por eso cerrar una subtarea
 * mueve el porcentaje de su tarea Y del proyecto, sin tener que tocar la tarea principal.
 *
 * Ejemplo — Proyecto con una tarea y dos subtareas:
 *   Generar página de activación de usuario
 *     ├─ Generar backend  ✔
 *     └─ Generar front    ☐
 *   → tarea 1/2 (50 %), proyecto 1/2 (50 %).
 *
 * Los eventos (juntas, eventos externos) no son trabajo: no suman ni restan al avance.
 *
 * Son funciones puras (sin Svelte ni IndexedDB) para poder probarlas y portarlas tal cual a C#.
 */
import type { TaskStatus } from './types.ts';

export interface Progress {
	done: number;
	total: number;
	percent: number;
}

/** Lo mínimo que necesita el cálculo. */
export interface ProgressNode {
	id: string;
	parentId: string | null;
	status: TaskStatus;
	/** `event` no cuenta para el avance. Si no viene, es una tarea. */
	kind?: 'task' | 'event';
}

/** ¿Suma al avance? Las tareas sí; los eventos no. */
export const isWork = (node: ProgressNode) => node.kind !== 'event';

/** parentId -> hijos directos. La clave `null` agrupa las tareas raíz. */
export type ChildrenIndex<T extends ProgressNode> = ReadonlyMap<string | null, readonly T[]>;

export function buildChildrenIndex<T extends ProgressNode>(
	tasks: readonly T[]
): Map<string | null, T[]> {
	const index = new Map<string | null, T[]>();
	for (const task of tasks) {
		const siblings = index.get(task.parentId);
		if (siblings) siblings.push(task);
		else index.set(task.parentId, [task]);
	}
	return index;
}

/** Unidades que cuentan para el avance de `task`: sus hojas, o ella misma si no tiene hijos. */
export function leafUnits<T extends ProgressNode>(task: T, index: ChildrenIndex<T>): T[] {
	const children = index.get(task.id);
	if (!children || children.length === 0) return [task];
	return children.flatMap((child) => leafUnits(child, index));
}

/** `done` de `total` unidades → avance con porcentaje redondeado. */
export function progressOf(done: number, total: number): Progress {
	let percent = total === 0 ? 0 : Math.round((done / total) * 100);
	// Nunca mostrar 100 % si aún falta algo (p. ej. 199/200 redondearía a 100).
	if (done < total) percent = Math.min(percent, 99);
	return { done, total, percent };
}

export function summarize(units: readonly ProgressNode[]): Progress {
	return progressOf(units.filter((u) => u.status === 'done').length, units.length);
}

/**
 * Avance de un área a partir del avance de sus proyectos.
 *
 * Se SUMAN las unidades de trabajo; no se promedian los porcentajes. Así un proyecto
 * de 10 unidades pesa más que uno de 2, y el área sigue la misma regla que el proyecto:
 * cerrar una subtarea mueve la tarea, el proyecto y el área.
 *
 * Ejemplo: A = 1/2 (50 %) y B = 10/10 (100 %) → área 11/12 = 92 % (el promedio daría 75 %).
 */
export function areaProgress(projects: readonly Progress[]): Progress {
	let done = 0;
	let total = 0;
	for (const p of projects) {
		done += p.done;
		total += p.total;
	}
	return progressOf(done, total);
}

/** Un proyecto está completo si tiene trabajo y todo está cerrado (vacío no cuenta como completo). */
export const isComplete = (progress: Progress) => progress.total > 0 && progress.done === progress.total;

export function taskProgress<T extends ProgressNode>(task: T, index: ChildrenIndex<T>): Progress {
	return summarize(leafUnits(task, index));
}

/** Avance de un proyecto a partir de TODAS sus tareas (raíz y subtareas). Ignora los eventos. */
export function projectProgress<T extends ProgressNode>(projectTasks: readonly T[]): Progress {
	const index = buildChildrenIndex(projectTasks.filter(isWork));
	const roots = index.get(null) ?? [];
	return summarize(roots.flatMap((root) => leafUnits(root, index)));
}

export function hasChildren<T extends ProgressNode>(task: T, index: ChildrenIndex<T>): boolean {
	return (index.get(task.id)?.length ?? 0) > 0;
}

/**
 * Estado real de una tarea.
 *   - Sin subtareas: el que eligió el usuario.
 *   - Con subtareas: todas completadas → Completada; alguna iniciada → En progreso; ninguna → Pendiente.
 */
export function effectiveStatus<T extends ProgressNode>(
	task: T,
	index: ChildrenIndex<T>
): TaskStatus {
	if (!hasChildren(task, index)) return task.status;
	const units = leafUnits(task, index);
	if (units.every((u) => u.status === 'done')) return 'done';
	if (units.some((u) => u.status !== 'pending')) return 'in_progress';
	return 'pending';
}
