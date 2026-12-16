import type { ID, Project, Tag, Task, User } from '#lib/domain/types.ts';
import type { DataRepository, Snapshot } from './repository.ts';

const DB_NAME = 'tasktracker';
const DB_VERSION = 1;

type StoreName = 'users' | 'projects' | 'tasks' | 'tags' | 'settings';

/**
 * Esquema IndexedDB (equivalente a las tablas SQL futuras):
 *   users     (id)
 *   projects  (id)  idx: ownerId
 *   tasks     (id)  idx: projectId, parentId, assigneeId, tagIds[multiEntry]
 *   tags      (id)  idx: name
 *   settings  (key) — preferencias locales (usuario actual, etc.)
 */
function upgrade(db: IDBDatabase) {
	if (!db.objectStoreNames.contains('users')) {
		db.createObjectStore('users', { keyPath: 'id' });
	}
	if (!db.objectStoreNames.contains('projects')) {
		const projects = db.createObjectStore('projects', { keyPath: 'id' });
		projects.createIndex('ownerId', 'ownerId');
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
	if (!db.objectStoreNames.contains('settings')) {
		db.createObjectStore('settings', { keyPath: 'key' });
	}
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
			req.onupgradeneeded = () => upgrade(req.result);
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
		return this.#tx(['users', 'projects', 'tasks', 'tags'], 'readonly', async (tx) => {
			const [users, projects, tasks, tags] = await Promise.all([
				request(tx.objectStore('users').getAll() as IDBRequest<User[]>),
				request(tx.objectStore('projects').getAll() as IDBRequest<Project[]>),
				request(tx.objectStore('tasks').getAll() as IDBRequest<Task[]>),
				request(tx.objectStore('tags').getAll() as IDBRequest<Tag[]>)
			]);
			return { users, projects, tasks, tags };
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

	saveProject(project: Project): Promise<void> {
		return this.#tx(['projects'], 'readwrite', (tx) => {
			tx.objectStore('projects').put(project);
		});
	}

	deleteProject(id: ID): Promise<void> {
		return this.#tx(['projects', 'tasks'], 'readwrite', async (tx) => {
			const tasks = tx.objectStore('tasks');
			const taskIds = await request(tasks.index('projectId').getAllKeys(id));
			for (const taskId of taskIds) tasks.delete(taskId);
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
		return this.#tx(['tasks'], 'readwrite', async (tx) => {
			const tasks = tx.objectStore('tasks');
			const byParent = tasks.index('parentId');
			// Borra la tarea y todos sus descendientes.
			const pending: IDBValidKey[] = [id];
			while (pending.length > 0) {
				const current = pending.pop()!;
				const children = await request(byParent.getAllKeys(current));
				pending.push(...children);
				tasks.delete(current);
			}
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
