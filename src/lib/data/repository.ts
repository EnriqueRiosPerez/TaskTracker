import type { ID, Project, Tag, Task, User } from '#lib/domain/types.ts';

export interface Snapshot {
	users: User[];
	projects: Project[];
	tasks: Task[];
	tags: Tag[];
}

/**
 * Contrato de persistencia.
 *
 * Hoy lo implementa IndexedDB (`IndexedDbRepository`). Cuando exista la API en C#
 * basta con escribir un `ApiRepository` con estos mismos métodos (fetch a los
 * endpoints sugeridos) y cambiarlo en `stores/app.svelte.ts`. La UI no se entera.
 */
export interface DataRepository {
	/** GET /api/workspace (o un GET por colección). */
	loadAll(): Promise<Snapshot>;

	getSetting<T>(key: string): Promise<T | undefined>;
	setSetting<T>(key: string, value: T): Promise<void>;

	/** PUT /api/users/{id} */
	saveUser(user: User): Promise<void>;
	/** PUT /api/projects/{id} */
	saveProject(project: Project): Promise<void>;
	/** DELETE /api/projects/{id} — borra también sus tareas. */
	deleteProject(id: ID): Promise<void>;
	/** PUT /api/tasks (lote: guarda la tarea y los padres que se recalcularon). */
	saveTasks(tasks: Task[]): Promise<void>;
	/** DELETE /api/tasks/{id} — borra también sus subtareas. */
	deleteTask(id: ID): Promise<void>;
	/** PUT /api/tags/{id} */
	saveTag(tag: Tag): Promise<void>;
	/** DELETE /api/tags/{id} — la quita también de las tareas que la usan. */
	deleteTag(id: ID): Promise<void>;
}
