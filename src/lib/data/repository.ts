import type { Area, ID, Project, Tag, Task, TaskImage, User } from '#lib/domain/types.ts';

export interface Snapshot {
	users: User[];
	areas: Area[];
	projects: Project[];
	tasks: Task[];
	tags: Tag[];
	/** taskId → cuántas imágenes tiene (sin el contenido: ese se pide al abrir la tarea). */
	imageCounts: Record<ID, number>;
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
	/** PUT /api/areas/{id} */
	saveArea(area: Area): Promise<void>;
	/** DELETE /api/areas/{id} — sus proyectos quedan sin área (`AreaId = NULL`); no se borran. */
	deleteArea(id: ID): Promise<void>;
	/** PUT /api/projects/{id} */
	saveProject(project: Project): Promise<void>;
	/** DELETE /api/projects/{id} — borra también sus tareas (y sus imágenes). */
	deleteProject(id: ID): Promise<void>;
	/** PUT /api/tasks (lote: guarda la tarea y los padres que se recalcularon). */
	saveTasks(tasks: Task[]): Promise<void>;
	/** DELETE /api/tasks/{id} — borra también sus subtareas y las imágenes de todas. */
	deleteTask(id: ID): Promise<void>;
	/** GET /api/tasks/{taskId}/images — con el contenido en base64. */
	listImages(taskId: ID): Promise<TaskImage[]>;
	/** POST /api/tasks/{taskId}/images — `data` en base64. */
	saveImage(image: TaskImage): Promise<void>;
	/** DELETE /api/images/{id} */
	deleteImage(id: ID): Promise<void>;
	/** PUT /api/tags/{id} */
	saveTag(tag: Tag): Promise<void>;
	/** DELETE /api/tags/{id} — la quita también de las tareas que la usan. */
	deleteTag(id: ID): Promise<void>;
}
