import type { SupabaseClient } from '@supabase/supabase-js';
import type { ID, Note, NoteImage, Project, Tag, Task, User, Area } from '#lib/domain/types.ts';
import { prepareImport, type WorkspaceDump } from './migrate.ts';
import type { DataRepository, Snapshot } from './repository.ts';
import {
	areaFromRow,
	areaToRow,
	imageFromRow,
	imageToRow,
	noteFromRow,
	noteToRow,
	projectFromRow,
	projectToRow,
	tagFromRow,
	tagToRow,
	taskFromRow,
	taskToRow,
	userFromRow,
	userToRow,
	type Row
} from './supabaseRows.ts';

/** Filas por petición al leer. Supabase devuelve como máximo 1000 por omisión («Max rows»). */
const PAGE = 1000;
/** Filas por petición al guardar en lote (la primera vez que se suben los datos). */
const CHUNK = 500;
/** Ids por petición al borrar varios (van en la URL). */
const IDS_PER_DELETE = 100;

type Table = 'users' | 'areas' | 'projects' | 'tags' | 'tasks' | 'notes' | 'note_images' | 'settings';

/** Los errores de Supabase no siempre son `Error`: así la app muestra el mensaje y no «[object Object]». */
function fail(error: { message: string; code?: string; details?: string | null }): never {
	const detail = error.details ? ` (${error.details})` : '';
	throw new Error(`${error.message}${detail}`);
}

function chunks<T>(list: T[], size: number): T[][] {
	const result: T[][] = [];
	for (let i = 0; i < list.length; i += size) result.push(list.slice(i, i + size));
	return result;
}

/**
 * Persistencia en Supabase (Postgres) mediante su API REST. Cada fila es de la cuenta con la que
 * se inició sesión: Row Level Security filtra el resto, así que aquí no se filtra por cuenta.
 *
 * Las escrituras se mandan **en fila, en el orden en que se piden**, como las transacciones de
 * IndexedDB: así un guardado viejo nunca pisa uno más nuevo de la misma tarea, y una subtarea no
 * llega antes que su tarea padre. Las lecturas esperan a las escrituras ya pedidas (leen lo último).
 *
 * Los borrados en cascada (subtareas, tareas de un proyecto, notas e imágenes, la etiqueta en las
 * tareas) los hace Postgres con llaves foráneas y triggers: un borrado es una sola petición.
 */
export class SupabaseRepository implements DataRepository {
	#db: SupabaseClient;
	#writes: Promise<unknown> = Promise.resolve();

	constructor(client: SupabaseClient) {
		this.#db = client;
	}

	#write(work: () => Promise<void>): Promise<void> {
		const run = this.#writes.then(work);
		this.#writes = run.catch(() => {}); // un error no detiene las escrituras que siguen
		return run;
	}

	async #read<T>(work: () => Promise<T>): Promise<T> {
		await this.#writes;
		return work();
	}

	/** Todas las filas de una tabla, por páginas (Supabase corta en 1000 por petición). */
	async #all(table: Table, columns: string, orderBy: string): Promise<Row[]> {
		const rows: Row[] = [];
		let total = Infinity;
		while (rows.length < total) {
			const { data, error, count } = await this.#db
				.from(table)
				.select(columns, rows.length === 0 ? { count: 'exact' } : undefined)
				.order(orderBy)
				.range(rows.length, rows.length + PAGE - 1);
			if (error) fail(error);
			const page = (data ?? []) as unknown as Row[];
			if (count !== null && count !== undefined) total = count;
			if (page.length === 0) break;
			rows.push(...page);
		}
		return rows;
	}

	async #upsert(table: Table, rows: Row[], onConflict = 'id') {
		for (const part of chunks(rows, CHUNK)) {
			const { error } = await this.#db.from(table).upsert(part, { onConflict });
			if (error) fail(error);
		}
	}

	async #delete(table: Table, column: string, value: ID) {
		const { error } = await this.#db.from(table).delete().eq(column, value);
		if (error) fail(error);
	}

	loadAll(): Promise<Snapshot> {
		return this.#read(async () => {
			const [users, areas, projects, tasks, tags, imageOwners] = await Promise.all([
				this.#all('users', '*', 'id'),
				this.#all('areas', '*', 'id'),
				this.#all('projects', '*', 'id'),
				this.#all('tasks', '*', 'id'),
				this.#all('tags', '*', 'id'),
				// Solo de quién es cada imagen, sin el base64.
				this.#all('note_images', 'id, owner_id', 'id')
			]);
			const imageCounts: Record<ID, number> = {};
			for (const row of imageOwners) {
				const owner = row.owner_id as ID;
				imageCounts[owner] = (imageCounts[owner] ?? 0) + 1;
			}
			return {
				users: users.map(userFromRow),
				areas: areas.map(areaFromRow),
				projects: projects.map(projectFromRow),
				tasks: tasks.map(taskFromRow),
				tags: tags.map(tagFromRow),
				imageCounts
			};
		});
	}

	getSetting<T>(key: string): Promise<T | undefined> {
		return this.#read(async () => {
			const { data, error } = await this.#db.from('settings').select('value').eq('key', key).maybeSingle();
			if (error) fail(error);
			return (data?.value ?? undefined) as T | undefined;
		});
	}

	setSetting<T>(key: string, value: T): Promise<void> {
		return this.#write(() => this.#upsert('settings', [{ key, value }], 'account_id,key'));
	}

	saveUser(user: User): Promise<void> {
		return this.#write(() => this.#upsert('users', [userToRow(user)]));
	}

	saveArea(area: Area): Promise<void> {
		return this.#write(() => this.#upsert('areas', [areaToRow(area)]));
	}

	/** Postgres deja sus proyectos sin área (`on delete set null`) y el trigger borra sus notas. */
	deleteArea(id: ID): Promise<void> {
		return this.#write(() => this.#delete('areas', 'id', id));
	}

	saveProject(project: Project): Promise<void> {
		return this.#write(() => this.#upsert('projects', [projectToRow(project)]));
	}

	/** Postgres borra sus tareas en cascada, y los triggers las notas e imágenes de todo. */
	deleteProject(id: ID): Promise<void> {
		return this.#write(() => this.#delete('projects', 'id', id));
	}

	saveTasks(tasks: Task[]): Promise<void> {
		if (tasks.length === 0) return this.#writes.then(() => {});
		return this.#write(() => this.#upsert('tasks', tasks.map(taskToRow)));
	}

	/** Postgres borra sus subtareas en cascada, y los triggers las notas e imágenes de todas. */
	deleteTask(id: ID): Promise<void> {
		return this.#write(() => this.#delete('tasks', 'id', id));
	}

	getNote(ownerId: ID): Promise<Note | undefined> {
		return this.#read(async () => {
			const { data, error } = await this.#db.from('notes').select('*').eq('owner_id', ownerId).maybeSingle();
			if (error) fail(error);
			return data ? noteFromRow(data) : undefined;
		});
	}

	saveNote(note: Note): Promise<void> {
		return this.#write(() => this.#upsert('notes', [noteToRow(note)], 'owner_id'));
	}

	listImages(ownerId: ID): Promise<NoteImage[]> {
		return this.#read(async () => {
			const { data, error } = await this.#db.from('note_images').select('*').eq('owner_id', ownerId);
			if (error) fail(error);
			return (data ?? []).map(imageFromRow);
		});
	}

	imageIdsOf(ownerId: ID): Promise<ID[]> {
		return this.#read(async () => {
			const { data, error } = await this.#db.from('note_images').select('id').eq('owner_id', ownerId);
			if (error) fail(error);
			return (data ?? []).map((row) => row.id as ID);
		});
	}

	getImage(id: ID): Promise<NoteImage | undefined> {
		return this.#read(async () => {
			const { data, error } = await this.#db.from('note_images').select('*').eq('id', id).maybeSingle();
			if (error) fail(error);
			return data ? imageFromRow(data) : undefined;
		});
	}

	saveImage(image: NoteImage): Promise<void> {
		return this.#write(() => this.#upsert('note_images', [imageToRow(image)]));
	}

	deleteImages(ids: ID[]): Promise<void> {
		if (ids.length === 0) return this.#writes.then(() => {});
		return this.#write(async () => {
			for (const part of chunks(ids, IDS_PER_DELETE)) {
				const { error } = await this.#db.from('note_images').delete().in('id', part);
				if (error) fail(error);
			}
		});
	}

	saveTag(tag: Tag): Promise<void> {
		return this.#write(() => this.#upsert('tags', [tagToRow(tag)]));
	}

	/** Un trigger la quita de las tareas que la usan. */
	deleteTag(id: ID): Promise<void> {
		return this.#write(() => this.#delete('tags', 'id', id));
	}

	/**
	 * Sube lo que había en este navegador (IndexedDB) a la cuenta. Se puede repetir sin duplicar
	 * (todo es «insertar o actualizar» por id). Las personas van al final: mientras no estén, la
	 * cuenta se ve vacía y, si algo falla a medias, la próxima vez se vuelve a intentar completo.
	 * `onProgress` recibe cuántas imágenes van (son lo pesado).
	 */
	importDump(dump: WorkspaceDump, onProgress?: (done: number, total: number) => void): Promise<void> {
		const data = prepareImport(dump);
		return this.#write(async () => {
			await this.#upsert('tags', data.tags.map(tagToRow));
			await this.#upsert('areas', data.areas.map(areaToRow));
			await this.#upsert('projects', data.projects.map(projectToRow));
			await this.#upsert('tasks', data.tasks.map(taskToRow));
			await this.#upsert('notes', data.notes.map(noteToRow), 'owner_id');
			// Las imágenes de una en una: cada una puede pesar varios MB en base64.
			for (const [index, image] of data.images.entries()) {
				onProgress?.(index, data.images.length);
				await this.#upsert('note_images', [imageToRow(image)]);
			}
			await this.#upsert('settings', data.settings.map(({ key, value }) => ({ key, value })), 'account_id,key');
			await this.#upsert('users', data.users.map(userToRow));
		});
	}
}
