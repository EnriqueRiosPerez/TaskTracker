import type { Area, ID, Note, NoteImage, Project, Tag, Task, User } from '#lib/domain/types.ts';

export interface Snapshot {
	users: User[];
	areas: Area[];
	projects: Project[];
	tasks: Task[];
	tags: Tag[];
	/** id del dueño (área, proyecto o tarea) → cuántas imágenes tiene (sin el contenido). */
	imageCounts: Record<ID, number>;
}

/**
 * Contrato de persistencia.
 *
 * Lo implementan Supabase (`SupabaseRepository`, si hay `.env`) e IndexedDB (`IndexedDbRepository`).
 * Cuando exista la API en C# basta con escribir un `ApiRepository` con estos mismos métodos
 * (fetch a los endpoints sugeridos) y elegirlo en `stores/app.svelte.ts`. La UI no se entera.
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
	/** DELETE /api/areas/{id} — sus proyectos quedan sin área (`AreaId = NULL`); se borran sus notas. */
	deleteArea(id: ID): Promise<void>;
	/** PUT /api/projects/{id} */
	saveProject(project: Project): Promise<void>;
	/** DELETE /api/projects/{id} — borra también sus tareas, y las notas e imágenes de todo. */
	deleteProject(id: ID): Promise<void>;
	/** PUT /api/tasks (lote: guarda la tarea y los padres que se recalcularon). */
	saveTasks(tasks: Task[]): Promise<void>;
	/** DELETE /api/tasks/{id} — borra también sus subtareas, y las notas e imágenes de todas. */
	deleteTask(id: ID): Promise<void>;
	/** GET /api/notes/{ownerId} — `undefined` si aún no tiene. */
	getNote(ownerId: ID): Promise<Note | undefined>;
	/** PUT /api/notes/{ownerId} */
	saveNote(note: Note): Promise<void>;
	/** GET /api/notes/{ownerId}/images — con el contenido en base64. */
	listImages(ownerId: ID): Promise<NoteImage[]>;
	/** GET /api/notes/{ownerId}/images?fields=id — solo los ids. */
	imageIdsOf(ownerId: ID): Promise<ID[]>;
	/** GET /api/images/{id} — con el contenido en base64. */
	getImage(id: ID): Promise<NoteImage | undefined>;
	/** POST /api/notes/{ownerId}/images — `data` en base64. */
	saveImage(image: NoteImage): Promise<void>;
	/** DELETE /api/images (lote) */
	deleteImages(ids: ID[]): Promise<void>;
	/** PUT /api/tags/{id} */
	saveTag(tag: Tag): Promise<void>;
	/** DELETE /api/tags/{id} — la quita también de las tareas que la usan. */
	deleteTag(id: ID): Promise<void>;
}
