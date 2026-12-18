import type {
	Area,
	ID,
	Note,
	NoteImage,
	NoteOwnerType,
	Project,
	Tag,
	TagColor,
	Task,
	TaskStatus,
	User
} from '#lib/domain/types.ts';

/**
 * Traducción entre los tipos de la app (camelCase) y las filas de Postgres (snake_case),
 * ver `supabase/migrations`. Funciones puras: no dependen de Supabase ni del navegador.
 *
 * Las filas que se mandan no llevan `account_id`: Postgres lo llena con la cuenta de la sesión.
 * Los campos que podrían faltar en registros viejos de IndexedDB se mandan con su valor por omisión
 * (igual que al cargarlos en `stores/app.svelte.ts`), para que cada fila lleve todas las columnas.
 */

export type Row = Record<string, unknown>;

/**
 * `timestamptz` de Postgres («2026-12-18T10:00:00.5+00:00») → ISO como `new Date().toISOString()`
 * («2026-12-18T10:00:00.500Z»): la app ordena comparando el texto, así todo queda en el mismo formato.
 */
export function isoFromDb(value: unknown): string {
	return new Date(value as string).toISOString();
}

function isoOrNull(value: unknown): string | null {
	return value === null || value === undefined ? null : isoFromDb(value);
}

/** `time` de Postgres («10:00:00») → «10:00». */
function timeFromDb(value: unknown): string | null {
	return typeof value === 'string' ? value.slice(0, 5) : null;
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');

// ───────────────────────────── usuarios ─────────────────────────────

export function userToRow(u: User): Row {
	return { id: u.id, name: u.name, email: u.email ?? null, created_at: u.createdAt };
}

export function userFromRow(r: Row): User {
	return {
		id: r.id as ID,
		name: text(r.name),
		email: (r.email as string | null) ?? null,
		createdAt: isoFromDb(r.created_at)
	};
}

// ────────────────────────────── áreas ───────────────────────────────

export function areaToRow(a: Area): Row {
	return {
		id: a.id,
		name: a.name ?? '',
		description: a.description ?? '',
		color: a.color,
		sort_order: a.sortOrder ?? 0,
		created_at: a.createdAt,
		updated_at: a.updatedAt
	};
}

export function areaFromRow(r: Row): Area {
	return {
		id: r.id as ID,
		name: text(r.name),
		description: text(r.description),
		color: r.color as TagColor,
		sortOrder: Number(r.sort_order),
		createdAt: isoFromDb(r.created_at),
		updatedAt: isoFromDb(r.updated_at)
	};
}

// ──────────────────────────── proyectos ─────────────────────────────

export function projectToRow(p: Project): Row {
	return {
		id: p.id,
		area_id: p.areaId ?? null,
		name: p.name ?? '',
		description: p.description ?? '',
		owner_id: p.ownerId,
		created_at: p.createdAt,
		updated_at: p.updatedAt
	};
}

export function projectFromRow(r: Row): Project {
	return {
		id: r.id as ID,
		areaId: (r.area_id as ID | null) ?? null,
		name: text(r.name),
		description: text(r.description),
		ownerId: r.owner_id as ID,
		createdAt: isoFromDb(r.created_at),
		updatedAt: isoFromDb(r.updated_at)
	};
}

// ──────────────────────────── etiquetas ─────────────────────────────

export function tagToRow(t: Tag): Row {
	return { id: t.id, name: t.name, color: t.color, created_at: t.createdAt };
}

export function tagFromRow(r: Row): Tag {
	return {
		id: r.id as ID,
		name: text(r.name),
		color: r.color as TagColor,
		createdAt: isoFromDb(r.created_at)
	};
}

// ───────────────────────────── tareas ───────────────────────────────

export function taskToRow(t: Task): Row {
	return {
		id: t.id,
		project_id: t.projectId ?? null,
		parent_id: t.parentId ?? null,
		kind: t.kind ?? 'task',
		title: t.title ?? '',
		description: t.description ?? '',
		status: t.status,
		tag_ids: t.tagIds ?? [],
		assignee_id: t.assigneeId ?? null,
		start_date: t.startDate ?? null,
		due_date: t.dueDate ?? null,
		start_time: t.startTime ?? null,
		end_time: t.endTime ?? null,
		sort_order: t.sortOrder ?? 0,
		created_by_id: t.createdById,
		created_at: t.createdAt,
		updated_at: t.updatedAt,
		completed_at: t.completedAt ?? null,
		completed_at_edited: t.completedAtEdited ?? false
	};
}

export function taskFromRow(r: Row): Task {
	return {
		id: r.id as ID,
		projectId: (r.project_id as ID | null) ?? null,
		parentId: (r.parent_id as ID | null) ?? null,
		kind: r.kind === 'event' ? 'event' : 'task',
		title: text(r.title),
		description: text(r.description),
		status: r.status as TaskStatus,
		tagIds: (r.tag_ids as ID[] | null) ?? [],
		assigneeId: (r.assignee_id as ID | null) ?? null,
		startDate: (r.start_date as string | null) ?? null,
		dueDate: (r.due_date as string | null) ?? null,
		startTime: timeFromDb(r.start_time),
		endTime: timeFromDb(r.end_time),
		sortOrder: Number(r.sort_order),
		createdById: r.created_by_id as ID,
		createdAt: isoFromDb(r.created_at),
		updatedAt: isoFromDb(r.updated_at),
		completedAt: isoOrNull(r.completed_at),
		completedAtEdited: r.completed_at_edited === true
	};
}

// ───────────────────────────── notas ────────────────────────────────

export function noteToRow(n: Note): Row {
	return {
		owner_id: n.ownerId,
		owner_type: n.ownerType,
		content: n.content,
		text: n.text ?? '',
		updated_by_id: n.updatedById,
		updated_at: n.updatedAt
	};
}

export function noteFromRow(r: Row): Note {
	return {
		ownerId: r.owner_id as ID,
		ownerType: r.owner_type as NoteOwnerType,
		content: r.content as Note['content'],
		text: text(r.text),
		updatedById: r.updated_by_id as ID,
		updatedAt: isoFromDb(r.updated_at)
	};
}

// ──────────────────────────── imágenes ──────────────────────────────

export function imageToRow(i: NoteImage): Row {
	return {
		id: i.id,
		owner_type: i.ownerType,
		owner_id: i.ownerId,
		name: i.name ?? '',
		mime_type: i.mimeType,
		size: i.size,
		width: i.width,
		height: i.height,
		data: i.data,
		created_by_id: i.createdById,
		created_at: i.createdAt
	};
}

export function imageFromRow(r: Row): NoteImage {
	return {
		id: r.id as ID,
		ownerType: r.owner_type as NoteOwnerType,
		ownerId: r.owner_id as ID,
		name: text(r.name),
		mimeType: r.mime_type as string,
		size: Number(r.size),
		width: Number(r.width),
		height: Number(r.height),
		data: r.data as string,
		createdById: r.created_by_id as ID,
		createdAt: isoFromDb(r.created_at)
	};
}
