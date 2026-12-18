import type { Area, ID, Note, NoteImage, Project, Tag, Task, User } from '#lib/domain/types.ts';
import type { WorkspaceDump } from './migrate.ts';
import type { DataRepository, Snapshot } from './repository.ts';

const DB_NAME = 'tasktracker';
/**
 * v2: áreas de trabajo (`areas` + índice `projects.areaId`). v3: imágenes de las tareas (`images`).
 * v4: notas estilo Notion (`notes`); las imágenes pasan de `taskId` a `ownerId` (también de proyectos y áreas).
 */
const DB_VERSION = 4;

type StoreName = 'users' | 'areas' | 'projects' | 'tasks' | 'tags' | 'notes' | 'images' | 'settings';

/**
 * Esquema IndexedDB (equivalente a las tablas SQL futuras):
 *   users     (id)
 *   areas     (id)
 *   projects  (id)  idx: ownerId, areaId
 *   tasks     (id)  idx: projectId, parentId, assigneeId, tagIds[multiEntry]
 *   tags      (id)  idx: name
 *   notes     (ownerId) — JSON del editor; se lee al abrir las notas
 *   images    (id)  idx: ownerId — contenido en base64; no se carga al iniciar (solo se cuenta)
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
	if (!db.objectStoreNames.contains('notes')) {
		db.createObjectStore('notes', { keyPath: 'ownerId' });
	}
	if (!db.objectStoreNames.contains('images')) {
		db.createObjectStore('images', { keyPath: 'id' }).createIndex('ownerId', 'ownerId');
	}
	const images = tx.objectStore('images');
	if (images.indexNames.contains('taskId')) {
		// v3 → v4: `taskId` pasa a `ownerId` + `ownerType: 'task'`.
		images.createIndex('ownerId', 'ownerId');
		images.deleteIndex('taskId');
		const req = images.openCursor();
		req.onsuccess = () => {
			const cursor = req.result;
			if (!cursor) return;
			const { taskId, ...image } = cursor.value as NoteImage & { taskId?: ID };
			if (taskId) cursor.update({ ...image, ownerId: taskId, ownerType: 'task' });
			cursor.continue();
		};
	}
	if (!db.objectStoreNames.contains('settings')) {
		db.createObjectStore('settings', { keyPath: 'key' });
	}
}

/** Cuenta las imágenes por dueño recorriendo solo el índice (no lee el base64). */
function countImages(tx: IDBTransaction): Promise<Record<ID, number>> {
	return new Promise((resolve, reject) => {
		const counts: Record<ID, number> = {};
		const req = tx.objectStore('images').index('ownerId').openKeyCursor();
		req.onsuccess = () => {
			const cursor = req.result;
			if (!cursor) return resolve(counts);
			const ownerId = cursor.key as ID;
			counts[ownerId] = (counts[ownerId] ?? 0) + 1;
			cursor.continue();
		};
		req.onerror = () => reject(req.error);
	});
}

/** Borra las notas y las imágenes de un dueño, en una transacción que incluya `notes` e `images`. */
async function deleteNotesOf(tx: IDBTransaction, ownerId: IDBValidKey) {
	tx.objectStore('notes').delete(ownerId);
	const images = tx.objectStore('images');
	const keys = await request(images.index('ownerId').getAllKeys(ownerId));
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

/** ¿Hay una base de TaskTracker en este navegador? Sin abrirla (abrirla la crearía vacía). */
export async function hasLocalDatabase(): Promise<boolean> {
	if (typeof indexedDB.databases !== 'function') return true; // no se puede saber sin abrirla
	return (await indexedDB.databases()).some((db) => db.name === DB_NAME);
}

export class IndexedDbRepository implements DataRepository {
	#db: Promise<IDBDatabase> | null = null;

	#open(): Promise<IDBDatabase> {
		this.#db ??= new Promise((resolve, reject) => {
			const req = indexedDB.open(DB_NAME, DB_VERSION);
			req.onupgradeneeded = () => upgrade(req.result, req.transaction!);
			req.onsuccess = () => {
				// Si otra conexión quiere subir de versión o borrar la base, se le cede el paso.
				req.result.onversionchange = () => req.result.close();
				resolve(req.result);
			};
			req.onerror = () => reject(req.error);
			req.onblocked = () => reject(new Error('IndexedDB bloqueada por otra pestaña'));
		});
		return this.#db;
	}

	async close(): Promise<void> {
		const db = this.#db;
		this.#db = null;
		if (db) (await db).close();
	}

	/**
	 * Borra la base completa de este navegador (ya se subió a Supabase). Si otra pestaña vieja la tiene
	 * abierta, el borrado queda pendiente y se completa en cuanto esa pestaña se cierre.
	 */
	async destroy(): Promise<void> {
		await this.close();
		await new Promise<void>((resolve, reject) => {
			const req = indexedDB.deleteDatabase(DB_NAME);
			req.onsuccess = () => resolve();
			req.onerror = () => reject(req.error);
			req.onblocked = () => resolve();
		});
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

	/** Todo lo guardado, con notas e imágenes completas: para subirlo a Supabase la primera vez. */
	dump(): Promise<WorkspaceDump> {
		const stores: StoreName[] = ['users', 'areas', 'projects', 'tasks', 'tags', 'notes', 'images', 'settings'];
		return this.#tx(stores, 'readonly', async (tx) => {
			const all = <T>(store: StoreName) => request(tx.objectStore(store).getAll() as IDBRequest<T[]>);
			const [users, areas, projects, tasks, tags, notes, images, settings] = await Promise.all([
				all<User>('users'),
				all<Area>('areas'),
				all<Project>('projects'),
				all<Task>('tasks'),
				all<Tag>('tags'),
				all<Note>('notes'),
				all<NoteImage>('images'),
				all<{ key: string; value: unknown }>('settings')
			]);
			return { users, areas, projects, tasks, tags, notes, images, settings };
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
		return this.#tx(['areas', 'projects', 'notes', 'images'], 'readwrite', async (tx) => {
			const projects = tx.objectStore('projects');
			const inArea = (await request(projects.index('areaId').getAll(id))) as Project[];
			for (const project of inArea) projects.put({ ...project, areaId: null });
			await deleteNotesOf(tx, id);
			tx.objectStore('areas').delete(id);
		});
	}

	saveProject(project: Project): Promise<void> {
		return this.#tx(['projects'], 'readwrite', (tx) => {
			tx.objectStore('projects').put(project);
		});
	}

	deleteProject(id: ID): Promise<void> {
		return this.#tx(['projects', 'tasks', 'notes', 'images'], 'readwrite', async (tx) => {
			const tasks = tx.objectStore('tasks');
			const taskIds = await request(tasks.index('projectId').getAllKeys(id));
			for (const taskId of taskIds) {
				await deleteNotesOf(tx, taskId);
				tasks.delete(taskId);
			}
			await deleteNotesOf(tx, id);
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
		return this.#tx(['tasks', 'notes', 'images'], 'readwrite', async (tx) => {
			const tasks = tx.objectStore('tasks');
			const byParent = tasks.index('parentId');
			// Borra la tarea, todos sus descendientes, y las notas e imágenes de cada uno.
			const pending: IDBValidKey[] = [id];
			while (pending.length > 0) {
				const current = pending.pop()!;
				const children = await request(byParent.getAllKeys(current));
				pending.push(...children);
				await deleteNotesOf(tx, current);
				tasks.delete(current);
			}
		});
	}

	getNote(ownerId: ID): Promise<Note | undefined> {
		return this.#tx(['notes'], 'readonly', (tx) =>
			request(tx.objectStore('notes').get(ownerId) as IDBRequest<Note | undefined>)
		);
	}

	saveNote(note: Note): Promise<void> {
		return this.#tx(['notes'], 'readwrite', (tx) => {
			tx.objectStore('notes').put(note);
		});
	}

	listImages(ownerId: ID): Promise<NoteImage[]> {
		return this.#tx(['images'], 'readonly', (tx) =>
			request(tx.objectStore('images').index('ownerId').getAll(ownerId) as IDBRequest<NoteImage[]>)
		);
	}

	imageIdsOf(ownerId: ID): Promise<ID[]> {
		return this.#tx(['images'], 'readonly', (tx) =>
			request(tx.objectStore('images').index('ownerId').getAllKeys(ownerId) as IDBRequest<ID[]>)
		);
	}

	getImage(id: ID): Promise<NoteImage | undefined> {
		return this.#tx(['images'], 'readonly', (tx) =>
			request(tx.objectStore('images').get(id) as IDBRequest<NoteImage | undefined>)
		);
	}

	saveImage(image: NoteImage): Promise<void> {
		return this.#tx(['images'], 'readwrite', (tx) => {
			tx.objectStore('images').put(image);
		});
	}

	deleteImages(ids: ID[]): Promise<void> {
		return this.#tx(['images'], 'readwrite', (tx) => {
			const images = tx.objectStore('images');
			for (const id of ids) images.delete(id);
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
