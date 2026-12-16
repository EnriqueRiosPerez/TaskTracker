import type { Area, Project, Tag, Task, User } from '#lib/domain/types.ts';
import type { DataRepository } from './repository.ts';

export const CURRENT_USER_KEY = 'currentUserId';

/**
 * Primera ejecución: crea el usuario por defecto (sin login por ahora) y el
 * ejemplo que describiste, dentro de un área demo, para ver la lógica de avance funcionando.
 */
export async function seedWorkspace(repo: DataRepository): Promise<void> {
	const ts = new Date().toISOString();
	const id = () => crypto.randomUUID();

	const user: User = { id: id(), name: 'Usuario', email: null, createdAt: ts };

	const backend: Tag = { id: id(), name: 'backend', color: 'blue', createdAt: ts };
	const front: Tag = { id: id(), name: 'front', color: 'purple', createdAt: ts };

	const area: Area = {
		id: id(),
		name: 'Área demo',
		description: 'Un área agrupa proyectos; su avance suma las subtareas de todos ellos.',
		color: 'blue',
		sortOrder: 1,
		createdAt: ts,
		updatedAt: ts
	};

	const project: Project = {
		id: id(),
		areaId: area.id,
		name: 'Proyecto demo',
		description:
			'Marca como completada una subtarea y observa cómo cambia el avance de la tarea y del proyecto.',
		ownerId: user.id,
		createdAt: ts,
		updatedAt: ts
	};

	const base = {
		projectId: project.id,
		kind: 'task' as const,
		description: '',
		status: 'pending' as const,
		assigneeId: user.id,
		startDate: null,
		dueDate: null,
		startTime: null,
		endTime: null,
		createdById: user.id,
		createdAt: ts,
		updatedAt: ts,
		completedAt: null,
		completedAtEdited: false
	};

	const task: Task = {
		...base,
		id: id(),
		parentId: null,
		title: 'Generar página de activación de usuario',
		tagIds: [],
		sortOrder: 1
	};
	const subtasks: Task[] = [
		{ ...base, id: id(), parentId: task.id, title: 'Generar backend', tagIds: [backend.id], sortOrder: 1 },
		{ ...base, id: id(), parentId: task.id, title: 'Generar front', tagIds: [front.id], sortOrder: 2 }
	];

	const now = new Date();
	const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
	const meeting: Task = {
		...base,
		id: id(),
		parentId: null,
		kind: 'event',
		title: 'Junta de seguimiento',
		description: 'Un evento: ocupa tiempo en el calendario pero no cuenta para el avance.',
		tagIds: [],
		dueDate: today,
		startTime: '10:00',
		endTime: '10:30',
		sortOrder: 2
	};

	await repo.saveUser(user);
	await repo.saveTag(backend);
	await repo.saveTag(front);
	await repo.saveArea(area);
	await repo.saveProject(project);
	await repo.saveTasks([task, ...subtasks, meeting]);
	await repo.setSetting(CURRENT_USER_KEY, user.id);
}
