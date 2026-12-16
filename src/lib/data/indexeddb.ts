import type { Area, ID, Project, Tag, Task, TaskImage, User } from '#lib/domain/types.ts';
import type { DataRepository, Snapshot } from './repository.ts';

const DB_NAME = 'tasktracker';
/** v2: áreas de trabajo (`areas` + índice `projects.areaId`). v3: imágenes de las tareas (`images`). */
const DB_VERSION = 3;

type StoreName = 'users' | 'areas' | 'projects' | 'tasks' | 'tags' | 'images' | 'settings';

/**
 * Esquema IndexedDB (equivalente a las tablas SQL futuras):
 *   users     (id)
 *   areas     (id)
 *   projects  (id)  idx: ownerId, areaId
 *   tasks     (id)  idx: projectId, parentId, assigneeId, tagIds[multiEntry]
 *   tags      (id)  idx: name
 *   images    (id)  idx: taskId — contenido en base64; no se carga al iniciar (solo se cuenta)
 *   settings  (key) — preferencias locales (usuario actual, etc.)
 *
 * Cada paso revisa si ya existe, así sirve igual para una base nueva que para subir de versión.
 * Los proyectos guardados antes de v2 no tienen `areaId`: se leen como «sin área».
 */
function upgrade(db: IDBDatabase, tx: IDBTransaction) {
	if (!db.objectStoreNames.contains('users')) {
		db.createObjectStore('users', { keyPath: 'id' });
	}
	if (!db.objectStoreNames.contains('areas')) {
		db.createObjectStore('areas', { keyPath: 'id' });
	}
	if (!db.objectStoreNames.contains('projects')) {
		const projects = db.createObjectStore('projects', { keyPath: 'id' });
		projects.createIndex('ownerId', 'ownerId');
	}
	const projects = tx.objectStore('projects');
	if (!projects.indexNames.contains('areaId')) {
		// `null` no es una clave válida: los proyectos sin área simplemente no entran al índice.
		projects.createIndex('areaId', 'areaId');
	}
	if (!db.objectStoreNames.contains('tasks')) {
		const tasks = db.createObjectStore('tasks', { keyPath: 'id' });
		tasks.createIndex('projectId', 'projectId');
		tasks.createIndex('parentId', 'parentId');
		tasks.createIndex('assigneeId', 'assigneeId');
		tasks.createIndex('tagIds', 'tagIds', { multiEntry: true });
	}
	if (!db.objectStoreNames.contains('tags')) {
		const tags = db.createObjectStore('tags', { keyPath: 'id' });
		tags.createIndex('name', 'name');
	}
	if (!db.objectStoreNames.contains('images')) {
		db.createObjectStore('images', { keyPath: 'id' }).createIndex('taskId', 'taskId');
	}
	if (!db.objectStoreNames.contains('settings')) {
		db.createObjectStore('settings', { keyPath: 'key' });
	}
}

/** Cuenta las imágenes por tarea recorriendo solo el índice (no lee el base64). */
function countImages(tx: IDBTransaction): Promise<Record<ID, number>> {
	return new Promise((resolve, reject) => {
		const counts: Record<ID, number> = {};
		const req = tx.objectStore('images').index('taskId').openKeyCursor();
		req.onsuccess = () => {
			const cursor = req.result;
			if (!cursor) return resolve(counts);
			const taskId = cursor.key as ID;
			counts[taskId] = (counts[taskId] ?? 0) + 1;
			cursor.continue();
		};
		req.onerror = () => reject(req.error);
	});
}

/** Borra las imágenes de una tarea dentro de una transacción que incluya `images`. */
async function deleteImagesOf(tx: IDBTransaction, taskId: IDBValidKey) {
	const images = tx.objectStore('images');
	const keys = await request(images.index('taskId').getAllKeys(taskId));
	for (const key of keys) images.delete(key);
}

function request<T>(req: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

function done(tx: IDBTransaction): Promise<void> {
	return new Promise((resolve, reject) => {
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error);
		tx.onabort = () => reject(tx.error ?? new Error('Transacción cancelada'));
	});
}

export class IndexedDbRepository implements DataRepository {
	#db: Promise<IDBDatabase> | null = null;

	#open(): Promise<IDBDatabase> {
		this.#db ??= new Promise((resolve, reject) => {
			const req = indexedDB.open(DB_NAME, DB_VERSION);
			req.onupgradeneeded = () => upgrade(req.result, req.transaction!);
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => reject(req.error);
			req.onblocked = () => reject(new Error('IndexedDB bloqueada por otra pestaña'));
		});
		return this.#db;
	}

	async #tx<T>(
		stores: StoreName[],
		mode: IDBTransactionMode,
		work: (tx: IDBTransaction) => Promise<T> | T
	): Promise<T> {
		const db = await this.#open();
		const tx = db.transaction(stores, mode);
		const finished = done(tx);
		finished.catch(() => {}); // evita "unhandled rejection" si `work` falla primero
		try {
			const result = await work(tx);
			await finished;
			return result;
		} catch (error) {
			try {
				tx.abort();
			} catch {
				/* ya terminó */
			}
			throw error;
		}
	}

	loadAll(): Promise<Snapshot> {
		return this.#tx(['users', 'areas', 'projects', 'tasks', 'tags', 'images'], 'readonly', async (tx) => {
			const [users, areas, projects, tasks, tags, imageCounts] = await Promise.all([
				request(tx.objectStore('users').getAll() as IDBRequest<User[]>),
				request(tx.objectStore('areas').getAll() as IDBRequest<Area[]>),
				request(tx.objectStore('projects').getAll() as IDBRequest<Project[]>),
				request(tx.objectStore('tasks').getAll() as IDBRequest<Task[]>),
				request(tx.objectStore('tags').getAll() as IDBRequest<Tag[]>),
				countImages(tx)
			]);
			return { users, areas, projects, tasks, tags, imageCounts };
		});
	}

	getSetting<T>(key: string): Promise<T | undefined> {
		return this.#tx(['settings'], 'readonly', async (tx) => {
			const row = await request(tx.objectStore('settings').get(key));
			return (row as { key: string; value: T } | undefined)?.value;
		});
	}

	setSetting<T>(key: string, value: T): Promise<void> {
		return this.#tx(['settings'], 'readwrite', (tx) => {
			tx.objectStore('settings').put({ key, value });
		});
	}

	saveUser(user: User): Promise<void> {
		return this.#tx(['users'], 'readwrite', (tx) => {
			tx.objectStore('users').put(user);
		});
	}

	saveArea(area: Area): Promise<void> {
		return this.#tx(['areas'], 'readwrite', (tx) => {
			tx.objectStore('areas').put(area);
		});
	}

	deleteArea(id: ID): Promise<void> {
		return this.#tx(['areas', 'projects'], 'readwrite', async (tx) => {
			const projects = tx.objectStore('projects');
			const inArea = (await request(projects.index('areaId').getAll(id))) as Project[];
			for (const project of inArea) projects.put({ ...project, areaId: null });
			tx.objectStore('areas').delete(id);
		});
	}

	saveProject(project: Project): Promise<void> {
		return this.#tx(['projects'], 'readwrite', (tx) => {
			tx.objectStore('projects').put(project);
		});
	}

	deleteProject(id: ID): Promise<void> {
		return this.#tx(['projects', 'tasks', 'images'], 'readwrite', async (tx) => {
			const tasks = tx.objectStore('tasks');
			const taskIds = await request(tasks.index('projectId').getAllKeys(id));
			for (const taskId of taskIds) {
				await deleteImagesOf(tx, taskId);
				tasks.delete(taskId);
			}
			tx.objectStore('projects').delete(id);
		});
	}

	saveTasks(list: Task[]): Promise<void> {
		return this.#tx(['tasks'], 'readwrite', (tx) => {
			const tasks = tx.objectStore('tasks');
			for (const task of list) tasks.put(task);
		});
	}

	deleteTask(id: ID): Promise<void> {
		return this.#tx(['tasks', 'images'], 'readwrite', async (tx) => {
			const tasks = tx.objectStore('tasks');
			const byParent = tasks.index('parentId');
			// Borra la tarea, todos sus descendientes y las imágenes de cada uno.
			const pending: IDBValidKey[] = [id];
			while (pending.length > 0) {
				const current = pending.pop()!;
				const children = await request(byParent.getAllKeys(current));
				pending.push(...children);
				await deleteImagesOf(tx, current);
				tasks.delete(current);
			}
		});
	}

	listImages(taskId: ID): Promise<TaskImage[]> {
		return this.#tx(['images'], 'readonly', (tx) =>
			request(tx.objectStore('images').index('taskId').getAll(taskId) as IDBRequest<TaskImage[]>)
		);
	}

	saveImage(image: TaskImage): Promise<void> {
		return this.#tx(['images'], 'readwrite', (tx) => {
			tx.objectStore('images').put(image);
		});
	}

	deleteImage(id: ID): Promise<void> {
		return this.#tx(['images'], 'readwrite', (tx) => {
			tx.objectStore('images').delete(id);
		});
	}

	saveTag(tag: Tag): Promise<void> {
		return this.#tx(['tags'], 'readwrite', (tx) => {
			tx.objectStore('tags').put(tag);
		});
	}

	deleteTag(id: ID): Promise<void> {
		return this.#tx(['tags', 'tasks'], 'readwrite', async (tx) => {
			const tasks = tx.objectStore('tasks');
			const tagged = (await request(tasks.index('tagIds').getAll(id))) as Task[];
			for (const task of tagged) {
				tasks.put({ ...task, tagIds: task.tagIds.filter((t) => t !== id) });
			}
			tx.objectStore('tags').delete(id);
		});
	}
}
