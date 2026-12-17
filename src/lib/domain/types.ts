/**
 * Modelo de datos.
 *
 * Cada interfaz corresponde 1:1 con una tabla que más adelante vivirá en SQL
 * (y con un DTO en la API de C#). Los IDs son GUID (`crypto.randomUUID()`),
 * que mapean directo a `UNIQUEIDENTIFIER` en SQL Server.
 * Las fechas se guardan como texto ISO 8601 (`DATETIME2` en SQL).
 */

export type ID = string;

export interface User {
	id: ID;
	name: string;
	email: string | null;
	createdAt: string;
}

/**
 * Área de trabajo (como un *Space* de ClickUp): agrupa proyectos.
 * Su avance es la suma de las unidades de trabajo de sus proyectos (ver `progress.ts`).
 * En SQL: `Areas(Id, Name, Description, Color, SortOrder, CreatedAt, UpdatedAt)`.
 */
export interface Area {
	id: ID;
	name: string;
	description: string;
	color: TagColor;
	sortOrder: number;
	createdAt: string;
	updatedAt: string;
}

export interface Project {
	id: ID;
	/** `null` = sin área. Borrar un área deja sus proyectos sin área (no los borra). */
	areaId: ID | null;
	name: string;
	description: string;
	ownerId: ID;
	createdAt: string;
	updatedAt: string;
}

export const TAG_COLORS = [
	'gray',
	'brown',
	'orange',
	'yellow',
	'green',
	'blue',
	'purple',
	'pink',
	'red'
] as const;

export type TagColor = (typeof TAG_COLORS)[number];

/** Etiquetas globales (se comparten entre proyectos), como las opciones de un multi-select de Notion. */
export interface Tag {
	id: ID;
	name: string;
	color: TagColor;
	createdAt: string;
}

export type TaskStatus = 'pending' | 'in_progress' | 'done';

export const TASK_STATUSES: readonly TaskStatus[] = ['pending', 'in_progress', 'done'];

export const STATUS_LABEL: Record<TaskStatus, string> = {
	pending: 'Pendiente',
	in_progress: 'En progreso',
	done: 'Completada'
};

/**
 * Tipo de elemento:
 *  - `task`: trabajo con estado; suma al avance del proyecto.
 *  - `event`: junta o evento externo; solo ocupa tiempo en el calendario
 *    (no tiene estado ni subtareas y no cuenta para el porcentaje).
 */
export type ItemKind = 'task' | 'event';

export const KIND_LABEL: Record<ItemKind, string> = { task: 'Tarea', event: 'Evento' };

/**
 * Tareas, subtareas y eventos viven en la misma tabla: una subtarea es una tarea con `parentId`.
 * En SQL: `Tasks(ParentId NULL FK -> Tasks.Id)`.
 *
 * `tagIds` es una lista aquí (índice multiEntry en IndexedDB); en SQL será la
 * tabla puente `TaskTags(TaskId, TagId)`.
 */
export interface Task {
	id: ID;
	/** `null` = personal: no pertenece a ningún proyecto (p. ej. una junta externa). */
	projectId: ID | null;
	parentId: ID | null;
	kind: ItemKind;
	title: string;
	description: string;
	/**
	 * Para una tarea SIN subtareas lo define el usuario.
	 * Para una tarea CON subtareas se calcula a partir de ellas y se guarda sincronizado.
	 */
	status: TaskStatus;
	tagIds: ID[];
	assigneeId: ID | null;
	/** Fecha de inicio `YYYY-MM-DD` (opcional; con `dueDate` forma un rango de varios días). */
	startDate: string | null;
	/** Fecha de fin / fecha límite `YYYY-MM-DD`. */
	dueDate: string | null;
	/** Hora de inicio `HH:MM` (en el día de inicio). `null` = todo el día. */
	startTime: string | null;
	/** Hora de fin `HH:MM` (en el día de fin). */
	endTime: string | null;
	sortOrder: number;
	createdById: ID;
	createdAt: string;
	updatedAt: string;
	/**
	 * Cuándo se cerró. Se pone sola al pasar a «Completada» y se borra al reabrir.
	 * En una tarea con subtareas es la de su última subtarea cerrada. Ver `domain/completion.ts`.
	 */
	completedAt: string | null;
	/** `true` si la fecha de cierre se corrigió a mano (solo tareas sin subtareas). */
	completedAtEdited: boolean;
}

/** Lo que puede tener notas (y sus imágenes): un área, un proyecto o una tarea/subtarea/evento. */
export type NoteOwnerType = 'area' | 'project' | 'task';

export interface NoteOwner {
	type: NoteOwnerType;
	id: ID;
}

/** Un nodo del documento: el mismo JSON que usa el editor (ProseMirror/TipTap). */
export interface NoteNode {
	type: string;
	attrs?: Record<string, unknown>;
	content?: NoteNode[];
	marks?: { type: string; attrs?: Record<string, unknown> }[];
	text?: string;
}

export interface NoteDoc extends NoteNode {
	type: 'doc';
}

/**
 * Notas estilo Notion de un área, proyecto o tarea: un documento de bloques (texto, títulos,
 * listas, checklist, destacados, citas, código, separadores e imágenes).
 *
 * `content` es el JSON del editor. Las imágenes van solo por id (`NoteImage`), no en el JSON.
 * `text` es el texto plano, para buscar; en las tareas también se copia a `Task.description`.
 * Se carga al abrir (no al iniciar). En SQL: `Notes(OwnerId PK, OwnerType, ContentJson NVARCHAR(MAX),
 * PlainText NVARCHAR(MAX), UpdatedById, UpdatedAt)`.
 */
export interface Note {
	ownerId: ID;
	ownerType: NoteOwnerType;
	content: NoteDoc;
	text: string;
	updatedById: ID;
	updatedAt: string;
}

/**
 * Imagen de las notas de un área, proyecto o tarea (se muestra como un bloque dentro de ellas).
 *
 * El contenido va en base64 SIN el prefijo `data:` (ver `domain/images.ts`), listo para JSON.
 * Vive en su propia tabla y no dentro de la nota ni de `Task`: estas se guardan en cada cambio y
 * no deben arrastrar megas de imagen. Al iniciar solo se cuentan.
 * En SQL: `NoteImages(Id, OwnerType, OwnerId, FileName, ContentType, SizeBytes, Width, Height,
 * DataBase64 NVARCHAR(MAX), CreatedById, CreatedAt)`, borradas en cascada con su dueño.
 */
export interface NoteImage {
	id: ID;
	ownerType: NoteOwnerType;
	ownerId: ID;
	name: string;
	/** `image/png`, `image/jpeg`, `image/webp` o `image/gif`. */
	mimeType: string;
	/** Bytes de la imagen (decodificada, no del texto base64). */
	size: number;
	width: number;
	height: number;
	/** Contenido en base64, sin `data:…;base64,`. */
	data: string;
	createdById: ID;
	createdAt: string;
}
