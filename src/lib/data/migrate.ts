import type { Area, ID, Note, NoteImage, Project, Tag, Task, User } from '#lib/domain/types.ts';

/** Todo lo guardado en una base, con las notas y las imágenes completas (para pasarlo a otra). */
export interface WorkspaceDump {
	users: User[];
	areas: Area[];
	projects: Project[];
	tasks: Task[];
	tags: Tag[];
	notes: Note[];
	images: NoteImage[];
	settings: { key: string; value: unknown }[];
}

/**
 * ¿Lo de este navegador ya está en la cuenta? Sí, si todas sus personas están en Supabase: la subida las
 * manda al final (solo están si todo lo demás llegó) y la app no tiene cómo borrar personas.
 * Lo que se creó aparte en otro navegador o dirección tiene otras personas: eso no se da por subido.
 */
export function isUploaded(localUsers: { id: ID }[], cloudUsers: { id: ID }[]): boolean {
	const inCloud = new Set(cloudUsers.map((u) => u.id));
	return localUsers.every((u) => inCloud.has(u.id));
}

/**
 * Deja lo que había en IndexedDB listo para una base con llaves foráneas (Supabase/Postgres),
 * sin perder nada que se vea en la app:
 *  - un proyecto cuya área ya no existe queda «sin área» (la app ya lo mostraba así);
 *  - una tarea cuyo proyecto ya no existe queda personal; una subtarea cuyo padre ya no existe, suelta;
 *  - las tareas van con los padres antes que sus subtareas (se insertan por partes);
 *  - las notas e imágenes de algo que ya no existe no se suben (la app ya no podía abrirlas).
 */
export function prepareImport(dump: WorkspaceDump): WorkspaceDump {
	const areaIds = new Set(dump.areas.map((a) => a.id));
	const projects = dump.projects.map((p) => ({
		...p,
		areaId: p.areaId && areaIds.has(p.areaId) ? p.areaId : null
	}));
	const projectIds = new Set(projects.map((p) => p.id));
	const taskIds = new Set(dump.tasks.map((t) => t.id));
	const tasks = parentsFirst(
		dump.tasks.map((t) => ({
			...t,
			projectId: t.projectId && projectIds.has(t.projectId) ? t.projectId : null,
			parentId: t.parentId && t.parentId !== t.id && taskIds.has(t.parentId) ? t.parentId : null
		}))
	);
	const owners = new Set<ID>([...areaIds, ...projectIds, ...taskIds]);
	return {
		...dump,
		projects,
		tasks,
		notes: dump.notes.filter((n) => owners.has(n.ownerId)),
		images: dump.images.filter((i) => owners.has(i.ownerId))
	};
}

/**
 * Ordena las tareas para que cada padre vaya antes que sus subtareas.
 * Si hubiera un ciclo (no debería), se suelta de su padre una tarea y se sigue.
 */
export function parentsFirst(tasks: Task[]): Task[] {
	const ordered: Task[] = [];
	const placed = new Set<ID>();
	let pending = tasks;
	while (pending.length > 0) {
		const waiting: Task[] = [];
		for (const task of pending) {
			if (task.parentId === null || placed.has(task.parentId)) {
				ordered.push(task);
				placed.add(task.id);
			} else {
				waiting.push(task);
			}
		}
		if (waiting.length === pending.length) {
			const [loose, ...rest] = waiting;
			ordered.push({ ...loose, parentId: null });
			placed.add(loose.id);
			pending = rest;
		} else {
			pending = waiting;
		}
	}
	return ordered;
}
